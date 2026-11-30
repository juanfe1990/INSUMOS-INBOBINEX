-- =====================================================================
-- ENTREGA PARCIAL (pedido del dueño, 2026-11-30)
--  Un pedido "en_embobinado" de 100 rollos → se despachan 30 ahora:
--   - Se crea un pedido NUEVO (hijo, parent_order_id = original) con los 30 rollos (y los productos de bodega
--     que se indiquen), mismo cliente / IVA / plazo / documento, y pasa a 'listo_despacho' (descuenta SU inventario).
--   - El original sigue 'en_embobinado' con los 70 restantes; sus totales se recalculan.
--   - Cada parte se factura (número de Siigo al entregar), se cobra y aparece en reportes por separado.
--  Reglas: solo 'en_embobinado'; debe quedar al menos 1 rollo en producción; no se divide si tiene pagos.
--  Roles: admin, vendedor y operario (la app de planta).
-- =====================================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS parent_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_parent_order_id_idx ON public.orders (parent_order_id) WHERE parent_order_id IS NOT NULL;

-- Recalcula subtotal / IVA / total / vencimiento desde las líneas
CREATE OR REPLACE FUNCTION public.fn_recalc_order_totals(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_sub numeric; v_o public.orders%ROWTYPE;
BEGIN
  SELECT * INTO v_o FROM public.orders WHERE id = p_order_id;
  SELECT ROUND(COALESCE((SELECT SUM(subtotal) FROM public.order_items WHERE order_id = p_order_id), 0)
             + COALESCE((SELECT SUM(subtotal) FROM public.order_products WHERE order_id = p_order_id), 0))
    INTO v_sub;
  UPDATE public.orders
     SET subtotal = v_sub,
         tax_amount = CASE WHEN apply_vat THEN ROUND(v_sub * COALESCE(vat_rate, 0.19)) ELSE 0 END,
         total_amount = v_sub + CASE WHEN apply_vat THEN ROUND(v_sub * COALESCE(vat_rate, 0.19)) ELSE 0 END,
         updated_at = now()
   WHERE id = p_order_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_recalc_order_totals(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.partial_dispatch(p_order_id uuid, p_items jsonb, p_products jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
SET "TimeZone" TO 'America/Bogota'
AS $$
DECLARE
  v_role public.user_role := public.current_user_role();
  v_o public.orders%ROWTYPE;
  v_new public.orders%ROWTYPE;
  v_line jsonb;
  v_it public.order_items%ROWTYPE;
  v_pr public.order_products%ROWTYPE;
  v_q numeric;
  v_moved_rolls integer := 0;
  v_moved_any boolean := false;
  v_left_rolls integer;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('admin', 'vendedor', 'operario') THEN
    RAISE EXCEPTION 'Sin permiso para hacer entregas parciales';
  END IF;
  IF jsonb_typeof(COALESCE(p_items, '[]'::jsonb)) <> 'array' OR jsonb_typeof(COALESCE(p_products, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Formato inválido';
  END IF;

  SELECT * INTO v_o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido no encontrado'; END IF;
  IF v_o.status <> 'en_embobinado' THEN
    RAISE EXCEPTION 'La entrega parcial solo se hace con el pedido "En embobinado" (el pedido #% está "%")', v_o.order_number, v_o.status;
  END IF;
  IF COALESCE(v_o.paid_amount, 0) > 0 OR EXISTS (SELECT 1 FROM public.customer_payments WHERE order_id = v_o.id) THEN
    RAISE EXCEPTION 'El pedido #% ya tiene pagos registrados: no se puede dividir', v_o.order_number;
  END IF;

  -- Pedido hijo (la parte que sale ahora)
  INSERT INTO public.orders
    (client_id, created_by, assigned_operator_id, status, priority, delivery_date, delivery_address, notes,
     subtotal, apply_vat, vat_rate, tax_amount, total_amount, payment_terms_days, due_date, document_type,
     started_at, parent_order_id)
  VALUES
    (v_o.client_id, COALESCE(auth.uid(), v_o.created_by), v_o.assigned_operator_id, 'en_embobinado', v_o.priority,
     v_o.delivery_date, v_o.delivery_address,
     'Entrega parcial del pedido #' || v_o.order_number || COALESCE(' · ' || NULLIF(trim(v_o.notes), ''), ''),
     0, v_o.apply_vat, v_o.vat_rate, 0, 0, v_o.payment_terms_days, v_o.due_date, v_o.document_type,
     COALESCE(v_o.started_at, now()), v_o.id)
  RETURNING * INTO v_new;

  -- Rollos de stretch
  FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) LOOP
    v_q := (v_line->>'quantity')::numeric;
    CONTINUE WHEN v_q IS NULL OR v_q = 0;
    SELECT * INTO v_it FROM public.order_items WHERE id = (v_line->>'id')::uuid AND order_id = v_o.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Línea de rollos no pertenece al pedido'; END IF;
    IF v_q < 0 OR v_q <> trunc(v_q) THEN RAISE EXCEPTION 'Los rollos a despachar deben ser un número entero'; END IF;
    IF v_q > v_it.quantity THEN
      RAISE EXCEPTION 'Rollos de % cm: el pedido tiene % y se quieren despachar %', trim_scale(v_it.custom_length_cm), v_it.quantity, v_q;
    END IF;
    IF v_q = v_it.quantity THEN
      UPDATE public.order_items SET order_id = v_new.id WHERE id = v_it.id;   -- la medida completa sale ahora
    ELSE
      UPDATE public.order_items SET quantity = quantity - v_q::integer, subtotal = (quantity - v_q::integer) * unit_price
       WHERE id = v_it.id;
      INSERT INTO public.order_items
        (order_id, product_id, quantity, raw_material_id, core_id, custom_length_cm, custom_caliber_microns,
         bobina_width_cm, rolls_per_pass, weight_grams, core_weight_grams, unit_price, subtotal, notes)
      VALUES
        (v_new.id, v_it.product_id, v_q::integer, v_it.raw_material_id, v_it.core_id, v_it.custom_length_cm,
         v_it.custom_caliber_microns, v_it.bobina_width_cm, v_it.rolls_per_pass, v_it.weight_grams,
         v_it.core_weight_grams, v_it.unit_price, v_q * v_it.unit_price, v_it.notes);
    END IF;
    v_moved_rolls := v_moved_rolls + v_q::integer;
    v_moved_any := true;
  END LOOP;

  -- Productos de bodega que salen con esta entrega
  FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(p_products, '[]'::jsonb)) LOOP
    v_q := (v_line->>'quantity')::numeric;
    CONTINUE WHEN v_q IS NULL OR v_q = 0;
    SELECT * INTO v_pr FROM public.order_products WHERE id = (v_line->>'id')::uuid AND order_id = v_o.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no pertenece al pedido'; END IF;
    IF v_q < 0 OR v_q > v_pr.quantity THEN
      RAISE EXCEPTION '"%": el pedido tiene % % y se quieren despachar %', v_pr.description, v_pr.quantity, v_pr.unit, v_q;
    END IF;
    IF v_q = v_pr.quantity THEN
      UPDATE public.order_products SET order_id = v_new.id WHERE id = v_pr.id;
    ELSE
      UPDATE public.order_products SET quantity = quantity - v_q WHERE id = v_pr.id;
      INSERT INTO public.order_products
        (order_id, kind, inventory_item_id, raw_material_id, core_id, core_material_id, description, unit, quantity, unit_price)
      VALUES
        (v_new.id, v_pr.kind, v_pr.inventory_item_id, v_pr.raw_material_id, v_pr.core_id, v_pr.core_material_id,
         v_pr.description, v_pr.unit, v_q, v_pr.unit_price);
    END IF;
    v_moved_any := true;
  END LOOP;

  IF NOT v_moved_any THEN RAISE EXCEPTION 'Indica cuántos rollos (o productos) salen en esta entrega'; END IF;
  IF v_moved_rolls = 0 THEN RAISE EXCEPTION 'La entrega parcial debe llevar al menos un rollo de stretch'; END IF;

  SELECT COALESCE(SUM(quantity), 0) INTO v_left_rolls FROM public.order_items WHERE order_id = v_o.id;
  IF v_left_rolls = 0 THEN
    RAISE EXCEPTION 'Estás despachando todos los rollos: usa "Marcar listo para despacho" en lugar de entrega parcial';
  END IF;

  PERFORM public.fn_recalc_order_totals(v_o.id);
  PERFORM public.fn_recalc_order_totals(v_new.id);

  -- La parte que sale pasa a listo para despacho (aquí se descuenta SU inventario)
  UPDATE public.orders SET status = 'listo_despacho', completed_at = now(), updated_at = now() WHERE id = v_new.id;

  RETURN jsonb_build_object(
    'new_order_id', v_new.id,
    'new_order_number', v_new.order_number,
    'dispatched_rolls', v_moved_rolls,
    'remaining_rolls', v_left_rolls,
    'parent_order_number', v_o.order_number
  );
END;
$$;
REVOKE ALL ON FUNCTION public.partial_dispatch(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partial_dispatch(uuid, jsonb, jsonb) TO authenticated;
