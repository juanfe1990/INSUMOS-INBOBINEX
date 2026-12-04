-- =====================================================================
-- ENVÍO PARCIAL (pedido del dueño, 2026-12-03): el transporte no alcanza a llevar todo el pedido.
--  partial_shipment(p_order_id, p_items [{id,quantity}], p_products [{id,quantity}]) (admin y vendedor):
--   - Solo pedidos 'listo_despacho' (su inventario YA se descontó) y sin pagos.
--   - Lo digitado sale como pedido HIJO (parent_order_id, split_kind = 'envio') directo a 'enviado';
--     el original sigue 'listo_despacho' con lo restante. Totales de ambos recalculados.
--   - NO se descuenta inventario otra vez: los movimientos del Kardex (consumo_pedido / salida_venta) del
--     original se REPARTEN al hijo en proporción a lo que sale (película kg, cores, productos), para que el
--     costo y el margen de cada parte sean correctos.
--  orders.split_kind: 'produccion' (entrega parcial desde embobinado) | 'envio' (envío parcial).
--  order_partial_info ahora recorre toda la cadena (una parte puede volver a dividirse).
-- =====================================================================
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS split_kind text
  CHECK (split_kind IS NULL OR split_kind IN ('produccion', 'envio'));
UPDATE public.orders SET split_kind = 'produccion' WHERE parent_order_id IS NOT NULL AND split_kind IS NULL;

-- partial_dispatch marca sus partes como 'produccion'
DO $$
DECLARE d text; a text; b text;
BEGIN
  d := pg_get_functiondef('public.partial_dispatch(uuid, jsonb, jsonb)'::regprocedure);
  a := $x$COALESCE(v_o.started_at, now()), v_o.id)$x$;
  b := $x$COALESCE(v_o.started_at, now()), v_o.id, 'produccion')$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'partial_dispatch values'; END IF;
  d := replace(d, a, b);
  a := $x$started_at, parent_order_id)$x$;
  b := $x$started_at, parent_order_id, split_kind)$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'partial_dispatch columns'; END IF;
  EXECUTE replace(d, a, b);
END $$;

-- Pasa al pedido p_to una cantidad del Kardex de p_from (de un solo producto), partiendo filas si hace falta
CREATE OR REPLACE FUNCTION public.fn_move_order_kardex(
  p_from uuid, p_to uuid, p_amount numeric,
  p_raw uuid DEFAULT NULL, p_core uuid DEFAULT NULL, p_core_material uuid DEFAULT NULL, p_item uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE r public.inventory_transactions%ROWTYPE; v_left numeric := p_amount; v_x numeric;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RETURN; END IF;
  FOR r IN
    SELECT * FROM public.inventory_transactions
     WHERE order_id = p_from AND movement_type IN ('consumo_pedido', 'salida_venta')
       AND ((p_raw IS NOT NULL AND raw_material_id = p_raw)
         OR (p_core IS NOT NULL AND core_id = p_core)
         OR (p_core_material IS NOT NULL AND core_material_id = p_core_material)
         OR (p_item IS NOT NULL AND inventory_item_id = p_item))
     ORDER BY created_at, id
     FOR UPDATE
  LOOP
    EXIT WHEN v_left <= 0;
    CONTINUE WHEN r.quantity <= 0;
    v_x := LEAST(v_left, r.quantity);
    IF v_x >= r.quantity THEN
      UPDATE public.inventory_transactions
         SET order_id = p_to, notes = COALESCE(notes, '') || ' · pasa a envío parcial'
       WHERE id = r.id;
    ELSE
      UPDATE public.inventory_transactions
         SET quantity = r.quantity - v_x, total_cost = ROUND((r.quantity - v_x) * r.unit_cost, 2)
       WHERE id = r.id;
      INSERT INTO public.inventory_transactions
        (movement_type, raw_material_id, core_id, core_material_id, inventory_item_id, quantity, unit_cost, total_cost,
         order_id, notes, created_by, created_at)
      VALUES
        (r.movement_type, r.raw_material_id, r.core_id, r.core_material_id, r.inventory_item_id, v_x, r.unit_cost,
         ROUND(v_x * r.unit_cost, 2), p_to, COALESCE(r.notes, '') || ' · parte de un envío parcial', r.created_by, r.created_at);
    END IF;
    v_left := v_left - v_x;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_move_order_kardex(uuid, uuid, numeric, uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.partial_shipment(p_order_id uuid, p_items jsonb, p_products jsonb DEFAULT '[]'::jsonb)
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
  v_rolls integer := 0;
  v_moved boolean := false;
  v_left_rolls integer;
  v_left_products numeric;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('admin', 'vendedor') THEN
    RAISE EXCEPTION 'Solo la oficina (administrador o vendedor) registra envíos parciales';
  END IF;
  IF jsonb_typeof(COALESCE(p_items, '[]'::jsonb)) <> 'array' OR jsonb_typeof(COALESCE(p_products, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Formato inválido';
  END IF;

  SELECT * INTO v_o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido no encontrado'; END IF;
  IF v_o.status <> 'listo_despacho' THEN
    RAISE EXCEPTION 'El envío parcial solo se hace con el pedido "Listo para despacho" (el pedido #% está "%")', v_o.order_number, v_o.status;
  END IF;
  IF COALESCE(v_o.paid_amount, 0) > 0 OR EXISTS (SELECT 1 FROM public.customer_payments WHERE order_id = v_o.id) THEN
    RAISE EXCEPTION 'El pedido #% ya tiene pagos registrados: no se puede dividir', v_o.order_number;
  END IF;

  -- Parte que sale ahora: se crea ya "listo para despacho" (un INSERT no vuelve a descontar inventario)
  INSERT INTO public.orders
    (client_id, created_by, assigned_operator_id, status, priority, delivery_date, delivery_address, notes,
     subtotal, apply_vat, vat_rate, tax_amount, total_amount, payment_terms_days, due_date, document_type,
     started_at, completed_at, parent_order_id, split_kind)
  VALUES
    (v_o.client_id, COALESCE(auth.uid(), v_o.created_by), v_o.assigned_operator_id, 'listo_despacho', v_o.priority,
     v_o.delivery_date, v_o.delivery_address,
     'Envío parcial del pedido #' || v_o.order_number || COALESCE(' · ' || NULLIF(trim(v_o.notes), ''), ''),
     0, v_o.apply_vat, v_o.vat_rate, 0, 0, v_o.payment_terms_days, v_o.due_date, v_o.document_type,
     v_o.started_at, COALESCE(v_o.completed_at, now()), v_o.id, 'envio')
  RETURNING * INTO v_new;

  -- Rollos
  FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) LOOP
    v_q := (v_line->>'quantity')::numeric;
    CONTINUE WHEN v_q IS NULL OR v_q = 0;
    SELECT * INTO v_it FROM public.order_items WHERE id = (v_line->>'id')::uuid AND order_id = v_o.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Línea de rollos no pertenece al pedido'; END IF;
    IF v_q < 0 OR v_q <> trunc(v_q) THEN RAISE EXCEPTION 'Los rollos a enviar deben ser un número entero'; END IF;
    IF v_q > v_it.quantity THEN
      RAISE EXCEPTION 'Rollos de % cm: el pedido tiene % y se quieren enviar %', trim_scale(v_it.custom_length_cm), v_it.quantity, v_q;
    END IF;
    IF v_q = v_it.quantity THEN
      UPDATE public.order_items SET order_id = v_new.id WHERE id = v_it.id;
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
    -- Costo ya descontado que corresponde a lo que sale
    IF v_it.raw_material_id IS NOT NULL THEN
      PERFORM public.fn_move_order_kardex(v_o.id, v_new.id,
        GREATEST(v_it.weight_grams - v_it.core_weight_grams, 0) * v_q / 1000.0, p_raw => v_it.raw_material_id);
    END IF;
    IF v_it.core_id IS NOT NULL THEN
      PERFORM public.fn_move_order_kardex(v_o.id, v_new.id, v_q, p_core => v_it.core_id);
    END IF;
    v_rolls := v_rolls + v_q::integer;
    v_moved := true;
  END LOOP;

  -- Productos de bodega
  FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(p_products, '[]'::jsonb)) LOOP
    v_q := (v_line->>'quantity')::numeric;
    CONTINUE WHEN v_q IS NULL OR v_q = 0;
    SELECT * INTO v_pr FROM public.order_products WHERE id = (v_line->>'id')::uuid AND order_id = v_o.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no pertenece al pedido'; END IF;
    IF v_q < 0 OR v_q > v_pr.quantity THEN
      RAISE EXCEPTION '"%": el pedido tiene % % y se quieren enviar %', v_pr.description, v_pr.quantity, v_pr.unit, v_q;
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
    PERFORM public.fn_move_order_kardex(v_o.id, v_new.id, v_q,
      p_raw => CASE WHEN v_pr.kind = 'bobina' THEN v_pr.raw_material_id END,
      p_core => CASE WHEN v_pr.kind = 'core' THEN v_pr.core_id END,
      p_core_material => CASE WHEN v_pr.kind = 'material_core' THEN v_pr.core_material_id END,
      p_item => CASE WHEN v_pr.kind = 'insumo' THEN v_pr.inventory_item_id END);
    v_moved := true;
  END LOOP;

  IF NOT v_moved THEN RAISE EXCEPTION 'Indica cuántos rollos o productos salen en este envío'; END IF;

  SELECT COALESCE(SUM(quantity), 0) INTO v_left_rolls FROM public.order_items WHERE order_id = v_o.id;
  SELECT COALESCE(SUM(quantity), 0) INTO v_left_products FROM public.order_products WHERE order_id = v_o.id;
  IF v_left_rolls = 0 AND v_left_products = 0 THEN
    RAISE EXCEPTION 'Estás enviando todo el pedido: usa "Marcar Salida / Enviado" en lugar de envío parcial';
  END IF;

  PERFORM public.fn_recalc_order_totals(v_o.id);
  PERFORM public.fn_recalc_order_totals(v_new.id);

  -- La parte que sale queda enviada (no toca inventario: ya estaba descontado)
  UPDATE public.orders SET status = 'enviado', shipped_at = now(), updated_at = now() WHERE id = v_new.id;

  RETURN jsonb_build_object(
    'new_order_id', v_new.id,
    'new_order_number', v_new.order_number,
    'shipped_rolls', v_rolls,
    'remaining_rolls', v_left_rolls,
    'parent_order_number', v_o.order_number
  );
END;
$$;
REVOKE ALL ON FUNCTION public.partial_shipment(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partial_shipment(uuid, jsonb, jsonb) TO authenticated;

-- Resumen de partes: recorre toda la cadena (pedido original → partes → partes de partes)
CREATE OR REPLACE FUNCTION public.order_partial_info(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
SET "TimeZone" TO 'America/Bogota'
AS $$
DECLARE
  v_role public.user_role := public.current_user_role();
  v_money boolean;
  v_root uuid;
  v_out jsonb;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('admin', 'vendedor', 'operario') THEN
    RAISE EXCEPTION 'Sin permiso para ver las entregas parciales';
  END IF;
  v_money := v_role IN ('admin', 'vendedor');

  WITH RECURSIVE up AS (
    SELECT id, parent_order_id, 0 AS lvl FROM public.orders WHERE id = p_order_id
    UNION ALL
    SELECT o.id, o.parent_order_id, up.lvl + 1 FROM public.orders o JOIN up ON o.id = up.parent_order_id WHERE up.lvl < 20
  )
  SELECT id INTO v_root FROM up WHERE parent_order_id IS NULL LIMIT 1;
  IF v_root IS NULL THEN RAISE EXCEPTION 'Pedido no encontrado'; END IF;

  WITH RECURSIVE tree AS (
    SELECT id, 0 AS lvl FROM public.orders WHERE id = v_root
    UNION ALL
    SELECT o.id, tree.lvl + 1 FROM public.orders o JOIN tree ON o.parent_order_id = tree.id WHERE tree.lvl < 20
  ),
  parts AS (
    SELECT o.id, o.order_number, o.status, o.created_at, o.completed_at, o.shipped_at, o.delivered_at,
           o.invoice_number, o.id = v_root AS is_original, o.split_kind, o.parent_order_id,
           p.full_name AS registered_by,
           CASE WHEN v_money THEN o.total_amount END AS total_amount,
           COALESCE((SELECT jsonb_agg(jsonb_build_object('length_cm', i.custom_length_cm, 'quantity', i.quantity,
                                                         'weight_grams', i.weight_grams, 'color', r.color)
                                      ORDER BY i.custom_length_cm, i.weight_grams)
                       FROM public.order_items i LEFT JOIN public.raw_materials r ON r.id = i.raw_material_id
                      WHERE i.order_id = o.id), '[]'::jsonb) AS items,
           COALESCE((SELECT jsonb_agg(jsonb_build_object('description', pr.description, 'quantity', pr.quantity, 'unit', pr.unit))
                       FROM public.order_products pr WHERE pr.order_id = o.id), '[]'::jsonb) AS products,
           COALESCE((SELECT SUM(i.quantity) FROM public.order_items i WHERE i.order_id = o.id), 0) AS rolls
      FROM tree JOIN public.orders o ON o.id = tree.id
      LEFT JOIN public.profiles p ON p.id = o.created_by
  )
  SELECT jsonb_build_object(
           'root_id', v_root,
           'is_partial', p_order_id <> v_root,
           'original', (SELECT to_jsonb(x) FROM parts x WHERE x.is_original),
           'partials', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at) FROM parts x WHERE NOT x.is_original), '[]'::jsonb),
           'remaining_rolls', (SELECT rolls FROM parts WHERE is_original),
           'dispatched_rolls', COALESCE((SELECT SUM(rolls) FROM parts WHERE NOT is_original), 0),
           'total_rolls', (SELECT SUM(rolls) FROM parts))
    INTO v_out;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.order_partial_info(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_partial_info(uuid) TO authenticated;
