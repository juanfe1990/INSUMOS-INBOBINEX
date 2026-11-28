-- =====================================================================
-- Al marcar un pedido como ENVIADO se digita el número de factura (viene de Siigo).
--  - RPC ship_order(p_order_id, p_invoice_number): admin y vendedor (oficina).
--      * listo_despacho → enviado + shipped_at + invoice_number.
--      * enviado / entregado → solo corrige el número.
--      * Normaliza: "fe-310" / "FE310" / "fe 310" → "FE 310"; solo dígitos → "FE 310" (factura) o "REM 310" (remisión).
--      * Factura: número obligatorio. Remisión: opcional.
--      * Mensaje claro si el número ya está en otro pedido (índice único orders_invoice_number_key).
--  - Trigger tr_orders_require_invoice: nadie pasa una FACTURA a 'enviado' sin número
--    (también protege las versiones viejas de la app / web que actualizaban el estado directo).
-- =====================================================================
CREATE OR REPLACE FUNCTION public.fn_normalize_invoice_number(p_value text, p_document_type text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN v = '' THEN NULL
    WHEN v ~ '^[0-9]+$' THEN (CASE WHEN p_document_type = 'remision' THEN 'REM ' ELSE 'FE ' END) || v
    WHEN v ~ '^[A-Z]+[ -]*[0-9]+$' THEN regexp_replace(v, '^([A-Z]+)[ -]*([0-9]+)$', '\1 \2')
    ELSE v
  END
  FROM (SELECT upper(regexp_replace(trim(COALESCE(p_value, '')), '\s+', ' ', 'g')) AS v) x;
$$;

CREATE OR REPLACE FUNCTION public.fn_orders_require_invoice()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status = 'enviado' AND OLD.status IS DISTINCT FROM 'enviado'
     AND NEW.document_type = 'factura' AND NOT NEW.is_historical
     AND NULLIF(trim(COALESCE(NEW.invoice_number, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Para marcar el pedido #% como enviado digita el número de factura (Siigo)', NEW.order_number;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orders_require_invoice() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_orders_require_invoice ON public.orders;
CREATE TRIGGER tr_orders_require_invoice
  BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.fn_orders_require_invoice();

CREATE OR REPLACE FUNCTION public.ship_order(p_order_id uuid, p_invoice_number text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
SET "TimeZone" TO 'America/Bogota'
AS $$
DECLARE
  v_o public.orders%ROWTYPE;
  v_num text;
  v_other record;
  v_shipped boolean := false;
BEGIN
  IF public.current_user_role() NOT IN ('admin', 'vendedor') THEN
    RAISE EXCEPTION 'Solo la oficina (administrador o vendedor) marca pedidos como enviados';
  END IF;
  SELECT * INTO v_o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido no encontrado'; END IF;
  IF v_o.status NOT IN ('listo_despacho', 'enviado', 'entregado') THEN
    RAISE EXCEPTION 'El pedido #% está "%": solo se envía cuando está listo para despacho', v_o.order_number, v_o.status;
  END IF;

  v_num := public.fn_normalize_invoice_number(p_invoice_number, v_o.document_type);
  IF v_num IS NULL AND v_o.document_type = 'factura' THEN
    RAISE EXCEPTION 'Digita el número de factura de Siigo';
  END IF;
  IF v_num IS NOT NULL AND length(v_num) > 40 THEN RAISE EXCEPTION 'Número de factura demasiado largo'; END IF;

  IF v_num IS NOT NULL THEN
    SELECT o.order_number, c.business_name INTO v_other
      FROM public.orders o JOIN public.clients c ON c.id = o.client_id
     WHERE o.invoice_number = v_num AND o.id <> v_o.id;
    IF FOUND THEN
      RAISE EXCEPTION 'El número % ya está registrado en el pedido #% (%)', v_num, v_other.order_number, v_other.business_name;
    END IF;
  END IF;

  IF v_o.status = 'listo_despacho' THEN
    UPDATE public.orders
       SET invoice_number = v_num, status = 'enviado', shipped_at = now(), updated_at = now()
     WHERE id = v_o.id;
    v_shipped := true;
  ELSE
    UPDATE public.orders SET invoice_number = v_num, updated_at = now() WHERE id = v_o.id;
  END IF;

  RETURN jsonb_build_object('order_number', v_o.order_number, 'invoice_number', v_num, 'shipped', v_shipped);
END;
$$;
REVOKE ALL ON FUNCTION public.ship_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ship_order(uuid, text) TO authenticated;
