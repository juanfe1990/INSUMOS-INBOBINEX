-- =====================================================================
-- Estadísticas de la APP (admin) solo con pedidos ENTREGADOS (pedido del dueño, 2026-12-01)
--  clients_dashboard(p_from, p_to, p_documents, p_delivered_only DEFAULT false):
--   - false (web, como antes): pedidos no cancelados por fecha de creación.
--   - true (app): solo pedidos 'entregado', por fecha de ENTREGA (delivered_at; históricos = fecha del documento).
--     Aplica al resumen, periodo anterior, serie diaria, clientes, medidas, película, productos y estados.
--     Cobrado y cartera ya eran de entregados / por fecha de pago.
-- =====================================================================
DO $$
DECLARE d text; a text; b text;
  n integer;
BEGIN
  d := pg_get_functiondef('public.clients_dashboard(date, date, text)'::regprocedure);

  a := $x$p_documents text DEFAULT 'todos'::text)$x$;
  b := $x$p_documents text DEFAULT 'todos'::text, p_delivered_only boolean DEFAULT false)$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'cabecera'; END IF;
  d := replace(d, a, b);

  a := $x$WHERE o.status <> 'cancelado' AND o.created_at::date BETWEEN p_from AND p_to$x$;
  b := $x$WHERE (CASE WHEN p_delivered_only
                THEN o.status = 'entregado' AND COALESCE(o.delivered_at, o.created_at)::date BETWEEN p_from AND p_to
                ELSE o.status <> 'cancelado' AND o.created_at::date BETWEEN p_from AND p_to END)$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'periodo'; END IF;
  d := replace(d, a, b);

  a := $x$WHERE status <> 'cancelado' AND created_at::date BETWEEN v_prev_from AND v_prev_to$x$;
  b := $x$WHERE (CASE WHEN p_delivered_only
                THEN status = 'entregado' AND COALESCE(delivered_at, created_at)::date BETWEEN v_prev_from AND v_prev_to
                ELSE status <> 'cancelado' AND created_at::date BETWEEN v_prev_from AND v_prev_to END)$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'periodo anterior'; END IF;
  d := replace(d, a, b);

  a := $x$SELECT created_at::date AS day, SUM(subtotal)$x$;
  b := $x$SELECT (CASE WHEN p_delivered_only THEN COALESCE(delivered_at, created_at) ELSE created_at END)::date AS day, SUM(subtotal)$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'serie'; END IF;
  d := replace(d, a, b);

  -- Una sola versión de la función (dos sobrecargas confundirían a la API)
  DROP FUNCTION public.clients_dashboard(date, date, text);
  EXECUTE d;
END $$;

REVOKE ALL ON FUNCTION public.clients_dashboard(date, date, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clients_dashboard(date, date, text, boolean) TO authenticated, service_role;
