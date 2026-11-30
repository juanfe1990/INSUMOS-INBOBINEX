-- =====================================================================
-- CUENTA POR COBRAR AL ENTREGAR (pedido del dueño, 2026-11-30)
--  Antes la cartera nacía al crear el pedido. Ahora un pedido solo es cuenta por cobrar
--  cuando pasa a 'entregado' (Enviado → Entregado, con la factura de Siigo):
--   - orders.delivered_at = momento de la entrega.
--   - Vencimiento = fecha de entrega + plazo de pago (antes: fecha de envío + plazo).
--   - Cartera (Cuentas por Cobrar, financial_dashboard, clients_dashboard) = solo pedidos 'entregado'.
--  Los pagos anticipados (antes de entregar) se siguen permitiendo.
-- =====================================================================
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

-- Históricos: fecha del documento. Reales ya entregados: última actualización (aprox.). Sin tocar vencimientos.
UPDATE public.orders SET delivered_at = CASE WHEN is_historical THEN created_at ELSE COALESCE(updated_at, shipped_at, created_at) END
 WHERE status = 'entregado' AND delivered_at IS NULL;

CREATE OR REPLACE FUNCTION public.fn_orders_receivable_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
SET "TimeZone" TO 'America/Bogota'
AS $function$
BEGIN
  IF NEW.status = 'entregado' AND OLD.status IS DISTINCT FROM 'entregado' THEN
    -- Nace la cuenta por cobrar: vence = fecha de entrega + plazo
    NEW.delivered_at := COALESCE(NEW.delivered_at, now());
    NEW.due_date := NEW.delivered_at::date + NEW.payment_terms_days;
  ELSIF NEW.payment_terms_days IS DISTINCT FROM OLD.payment_terms_days THEN
    NEW.due_date := COALESCE(NEW.delivered_at::date, NEW.shipped_at::date, NEW.delivery_date) + NEW.payment_terms_days;
  END IF;

  IF NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
    NEW.payment_status := CASE
                            WHEN NEW.paid_amount >= NEW.total_amount AND NEW.total_amount > 0 THEN 'pagado'::public.receivable_status
                            WHEN NEW.paid_amount > 0 THEN 'parcial'::public.receivable_status
                            ELSE 'pendiente'::public.receivable_status
                          END;
  END IF;
  RETURN NEW;
END;
$function$;

-- Reportes: la cartera solo cuenta pedidos entregados
DO $$
DECLARE d text; a text; b text;
BEGIN
  -- financial_dashboard
  d := pg_get_functiondef('public.financial_dashboard'::regproc);
  a := $x$WHERE o.status <> 'cancelado' AND o.created_at::date <= v_to$x$;
  b := $x$WHERE o.status = 'entregado' AND COALESCE(o.delivered_at, o.created_at)::date <= v_to$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'financial_dashboard: patrón no encontrado una vez'; END IF;
  EXECUTE replace(d, a, b);

  -- clients_dashboard
  d := pg_get_functiondef('public.clients_dashboard'::regproc);
  a := $x$WHERE status <> 'cancelado' AND total_amount - paid_amount > 0$x$;
  b := $x$WHERE status = 'entregado' AND total_amount - paid_amount > 0$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'clients_dashboard receivable_open: patrón'; END IF;
  d := replace(d, a, b);
  a := $x$ob.status <> 'cancelado'$x$;
  b := $x$ob.status = 'entregado'$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 2 THEN RAISE EXCEPTION 'clients_dashboard balance/overdue: patrón'; END IF;
  EXECUTE replace(d, a, b);
END $$;
