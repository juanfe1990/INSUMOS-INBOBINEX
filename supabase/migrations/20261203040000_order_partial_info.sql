-- =====================================================================
-- RESUMEN DE ENTREGAS PARCIALES DE UN PEDIDO (app; pedido del dueño, 2026-12-03)
--  order_partial_info(p_order_id) (admin, vendedor, operario): toma el pedido ORIGINAL (el mismo o su padre)
--  y devuelve sus rollos actuales (lo que queda) y cada entrega parcial que salió de él: fecha, quién la
--  registró, estado y rollos por medida + productos. Así se sabe cuánto despachó el operario.
--  Los valores en $ solo van para admin y vendedor. El operario no ve los pedidos ya entregados por RLS;
--  por eso es SECURITY DEFINER.
-- =====================================================================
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

  SELECT COALESCE(parent_order_id, id) INTO v_root FROM public.orders WHERE id = p_order_id;
  IF v_root IS NULL THEN RAISE EXCEPTION 'Pedido no encontrado'; END IF;

  WITH parts AS (
    SELECT o.id, o.order_number, o.status, o.created_at, o.completed_at, o.shipped_at, o.delivered_at,
           o.invoice_number, o.parent_order_id IS NULL AS is_original,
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
      FROM public.orders o
      LEFT JOIN public.profiles p ON p.id = o.created_by
     WHERE o.id = v_root OR o.parent_order_id = v_root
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
