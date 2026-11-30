-- =====================================================================
-- El número de factura de Siigo se digita al pasar de ENVIADO → ENTREGADO (pedido del dueño, 2026-11-30;
-- reemplaza el momento "al marcar enviado" de 20261127010000).
--  - tr_orders_require_invoice: ninguna FACTURA (no histórica) pasa a 'entregado' sin número.
--    Pasar a 'enviado' ya no lo exige.
--  - RPC deliver_order(p_order_id, p_invoice_number): enviado → entregado + número (factura obligatorio,
--    remisión opcional); en un pedido ya entregado solo corrige el número.
--  - ship_order sigue existiendo (la app 1.4 lo usa al marcar enviado): el número pasa a ser OPCIONAL.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.fn_orders_require_invoice()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status = 'entregado' AND OLD.status IS DISTINCT FROM 'entregado'
     AND NEW.document_type = 'factura' AND NOT NEW.is_historical
     AND NULLIF(trim(COALESCE(NEW.invoice_number, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Para marcar el pedido #% como entregado digita el número de factura (Siigo)', NEW.order_number;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orders_require_invoice() FROM PUBLIC, anon, authenticated;

-- Valida y normaliza el número; avisa si ya está en otro pedido
CREATE OR REPLACE FUNCTION public.fn_check_invoice_number(p_order public.orders, p_invoice_number text, p_required boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_num text; v_other record;
BEGIN
  v_num := public.fn_normalize_invoice_number(p_invoice_number, p_order.document_type);
  IF v_num IS NULL AND p_required AND p_order.document_type = 'factura' THEN
    RAISE EXCEPTION 'Digita el número de factura de Siigo';
  END IF;
  IF v_num IS NOT NULL AND length(v_num) > 40 THEN RAISE EXCEPTION 'Número de factura demasiado largo'; END IF;
  IF v_num IS NOT NULL THEN
    SELECT o.order_number, c.business_name INTO v_other
      FROM public.orders o JOIN public.clients c ON c.id = o.client_id
     WHERE o.invoice_number = v_num AND o.id <> p_order.id;
    IF FOUND THEN
      RAISE EXCEPTION 'El número % ya está registrado en el pedido #% (%)', v_num, v_other.order_number, v_other.business_name;
    END IF;
  END IF;
  RETURN v_num;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_check_invoice_number(public.orders, text, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.deliver_order(p_order_id uuid, p_invoice_number text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
SET "TimeZone" TO 'America/Bogota'
AS $$
DECLARE
  v_o public.orders%ROWTYPE;
  v_num text;
  v_delivered boolean := false;
BEGIN
  IF public.current_user_role() NOT IN ('admin', 'vendedor') THEN
    RAISE EXCEPTION 'Solo la oficina (administrador o vendedor) marca pedidos como entregados';
  END IF;
  SELECT * INTO v_o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido no encontrado'; END IF;
  IF v_o.status NOT IN ('enviado', 'entregado') THEN
    RAISE EXCEPTION 'El pedido #% está "%": solo se marca entregado cuando ya fue enviado', v_o.order_number, v_o.status;
  END IF;

  v_num := public.fn_check_invoice_number(v_o, p_invoice_number, true);

  IF v_o.status = 'enviado' THEN
    UPDATE public.orders SET invoice_number = v_num, status = 'entregado', updated_at = now() WHERE id = v_o.id;
    v_delivered := true;
  ELSE
    UPDATE public.orders SET invoice_number = v_num, updated_at = now() WHERE id = v_o.id;
  END IF;
  RETURN jsonb_build_object('order_number', v_o.order_number, 'invoice_number', v_num, 'delivered', v_delivered);
END;
$$;
REVOKE ALL ON FUNCTION public.deliver_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deliver_order(uuid, text) TO authenticated;

-- ship_order: el número ahora es opcional (la factura se exige al entregar)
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

  v_num := COALESCE(public.fn_check_invoice_number(v_o, p_invoice_number, false), v_o.invoice_number);

  IF v_o.status = 'listo_despacho' THEN
    UPDATE public.orders SET invoice_number = v_num, status = 'enviado', shipped_at = now(), updated_at = now()
     WHERE id = v_o.id;
    v_shipped := true;
  ELSE
    UPDATE public.orders SET invoice_number = v_num, updated_at = now() WHERE id = v_o.id;
  END IF;
  RETURN jsonb_build_object('order_number', v_o.order_number, 'invoice_number', v_num, 'shipped', v_shipped);
END;
$$;
