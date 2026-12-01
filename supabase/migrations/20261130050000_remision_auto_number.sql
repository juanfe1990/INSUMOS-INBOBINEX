-- =====================================================================
-- REMISIONES CON CONSECUTIVO AUTOMÁTICO + BÚSQUEDA POR N.º DE FACTURA CON MARGEN (pedido del dueño, 2026-11-30)
--  1) Renumeración (decisiones del dueño): "REM 10NN" → "REM NN" (se quita el "10" y los ceros a la izquierda:
--     REM 1001 → REM 1, REM 1087 → REM 87). Formato "REM N" (como "FE N").
--     - REM 1020-2 (13-ago, Juan Carlos Serna) → REM 29 (era la 1029 que falta en el Excel).
--     - Excel "REGISTRO CENTRAL INSUMOS INBOBINEX 30 NOV": 1088 = pedido #410 (venía digitado REM 1090) y
--       1089 = pedido #411 (sin número). Ninguna remisión del Excel faltaba en la base.
--     - Las 4 sin número (Esteban 17-sep, 22-sep, 24-sep, 2-oct) → REM 90, 91, 92, 93 (consecutivas, por fecha).
--  2) Desde ahora toda remisión recibe su número al crearse: siguiente al mayor "REM N" de la base.
--  3) RPC invoice_lookup: busca por número (FE / REM / solo dígitos), cliente o # de pedido y devuelve el margen.
-- =====================================================================

-- ---------- Normalización: sin ceros a la izquierda ("REM 0088" → "REM 88") ----------
CREATE OR REPLACE FUNCTION public.fn_normalize_invoice_number(p_value text, p_document_type text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT CASE
    WHEN v = '' THEN NULL
    WHEN v ~ '^[0-9]+$' THEN (CASE WHEN p_document_type = 'remision' THEN 'REM ' ELSE 'FE ' END) || COALESCE(NULLIF(ltrim(v, '0'), ''), '0')
    WHEN v ~ '^[A-Z]+[ .-]*[0-9]+$' THEN
      regexp_replace(v, '^([A-Z]+)[ .-]*([0-9]+)$', '\1') || ' ' ||
      COALESCE(NULLIF(ltrim(regexp_replace(v, '^([A-Z]+)[ .-]*([0-9]+)$', '\2'), '0'), ''), '0')
    ELSE v
  END
  FROM (SELECT upper(regexp_replace(trim(COALESCE(p_value, '')), '\s+', ' ', 'g')) AS v) x;
$function$;

-- ---------- 1) Renumeración ----------
DO $$
DECLARE v_n integer; r record;
BEGIN
  -- REM 1020-2 → REM 29 (antes de la regla general, que no lo toca por el sufijo)
  UPDATE public.orders SET invoice_number = 'REM 29' WHERE invoice_number = 'REM 1020-2';
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró REM 1020-2'; END IF;

  -- REM 10NN → REM NN
  UPDATE public.orders
     SET invoice_number = 'REM ' || (substring(invoice_number FROM '^REM 10([0-9]{2})$'))::integer
   WHERE invoice_number ~ '^REM 10[0-9]{2}$' AND is_historical;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 86 THEN RAISE EXCEPTION 'Se esperaban 86 (1001–1087 sin la 1029) remisiones históricas REM 10NN y hay %', v_n; END IF;

  -- Excel registro central: 1088 = #410, 1089 = #411
  UPDATE public.orders SET invoice_number = 'REM 88'
   WHERE order_number = 410 AND document_type = 'remision' AND invoice_number = 'REM 1090';
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido #410 no coincide'; END IF;
  UPDATE public.orders SET invoice_number = 'REM 89'
   WHERE order_number = 411 AND document_type = 'remision' AND invoice_number IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido #411 no coincide'; END IF;

  -- Las que no tienen número: consecutivas después del mayor, en orden de fecha
  SELECT COALESCE(MAX((substring(invoice_number FROM '^REM ([0-9]+)$'))::integer), 0) INTO v_n
    FROM public.orders WHERE invoice_number ~ '^REM [0-9]+$';
  FOR r IN SELECT id FROM public.orders WHERE document_type = 'remision' AND invoice_number IS NULL ORDER BY created_at, order_number LOOP
    v_n := v_n + 1;
    UPDATE public.orders SET invoice_number = 'REM ' || v_n WHERE id = r.id;
  END LOOP;
END $$;

-- ---------- 2) Consecutivo automático ----------
CREATE OR REPLACE FUNCTION public.fn_next_remision_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('orders_remision_number'));
  SELECT COALESCE(MAX((substring(invoice_number FROM '^REM ([0-9]+)$'))::integer), 0) + 1 INTO v_n
    FROM public.orders WHERE invoice_number ~ '^REM [0-9]+$';
  RETURN 'REM ' || v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_next_remision_number() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_orders_remision_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.document_type = 'remision' AND NULLIF(trim(COALESCE(NEW.invoice_number, '')), '') IS NULL THEN
    NEW.invoice_number := public.fn_next_remision_number();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS tr_orders_remision_number ON public.orders;
CREATE TRIGGER tr_orders_remision_number
  BEFORE INSERT OR UPDATE OF document_type, invoice_number ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.fn_orders_remision_number();

-- Al entregar una remisión sin digitar número se conserva el que ya tiene
DO $$
DECLARE d text; a text; b text;
BEGIN
  d := pg_get_functiondef('public.deliver_order'::regproc);
  a := $x$v_num := public.fn_check_invoice_number(v_o, p_invoice_number, true);$x$;
  b := $x$v_num := COALESCE(public.fn_check_invoice_number(v_o, p_invoice_number, true), v_o.invoice_number);$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'deliver_order: patrón'; END IF;
  EXECUTE replace(d, a, b);
END $$;

-- ---------- 3) Búsqueda por número de factura / remisión con margen ----------
CREATE OR REPLACE FUNCTION public.invoice_lookup(
  p_query text DEFAULT NULL,
  p_documents text DEFAULT 'todos',
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_limit integer DEFAULT 200
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
SET "TimeZone" TO 'America/Bogota'
AS $$
DECLARE
  v_q text := upper(regexp_replace(trim(COALESCE(p_query, '')), '[\s.\-#]+', '', 'g'));
  v_prefix text;
  v_num text;
  v_rows jsonb;
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Solo un administrador puede consultar márgenes';
  END IF;
  IF v_q ~ '^(FE|REM)?[0-9]+$' THEN
    v_prefix := substring(v_q FROM '^(FE|REM)');
    v_num := COALESCE(NULLIF(ltrim(substring(v_q FROM '([0-9]+)$'), '0'), ''), '0');
  END IF;

  WITH base AS (
    SELECT o.id, o.order_number, o.invoice_number, o.document_type, o.status, o.is_historical,
           (o.created_at AT TIME ZONE 'America/Bogota')::date AS doc_date,
           o.subtotal, o.tax_amount, o.total_amount, o.paid_amount, o.due_date,
           c.business_name AS client_name, c.nit_rut,
           CASE WHEN o.is_historical THEN COALESCE(o.historical_cost, 0)
                ELSE COALESCE((SELECT SUM(t.total_cost) FROM public.inventory_transactions t
                                WHERE t.order_id = o.id AND t.movement_type IN ('consumo_pedido', 'salida_venta')), 0)
           END AS cost,
           (NOT o.is_historical AND o.status IN ('pendiente', 'en_cola', 'en_embobinado')) AS cost_pending
      FROM public.orders o
      JOIN public.clients c ON c.id = o.client_id
     WHERE o.status <> 'cancelado'
       AND (COALESCE(p_documents, 'todos') = 'todos' OR o.document_type = p_documents)
       AND (p_from IS NULL OR (o.created_at AT TIME ZONE 'America/Bogota')::date >= p_from)
       AND (p_to IS NULL OR (o.created_at AT TIME ZONE 'America/Bogota')::date <= p_to)
       AND (
         v_q = ''
         OR (v_num IS NOT NULL AND (
               substring(o.invoice_number FROM '([0-9]+)') = v_num
               AND (v_prefix IS NULL OR o.invoice_number LIKE v_prefix || ' %')
             ))
         OR (v_num IS NOT NULL AND v_prefix IS NULL AND o.order_number::text = v_num)
         OR (v_num IS NULL AND (
               upper(regexp_replace(COALESCE(o.invoice_number, ''), '[\s.\-]+', '', 'g')) LIKE '%' || v_q || '%'
               OR c.business_name ILIKE '%' || trim(p_query) || '%'
               OR COALESCE(c.nit_rut, '') ILIKE '%' || trim(p_query) || '%'
             ))
       )
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.doc_date DESC, x.order_number DESC), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT b.*, b.subtotal - b.cost AS margin,
             CASE WHEN b.subtotal > 0 THEN ROUND((b.subtotal - b.cost) / b.subtotal * 100, 1) END AS margin_pct
        FROM base b
       ORDER BY b.doc_date DESC, b.order_number DESC
       LIMIT GREATEST(LEAST(COALESCE(p_limit, 200), 1000), 1)
    ) x;
  RETURN v_rows;
END;
$$;
REVOKE ALL ON FUNCTION public.invoice_lookup(text, text, date, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invoice_lookup(text, text, date, date, integer) TO authenticated;
