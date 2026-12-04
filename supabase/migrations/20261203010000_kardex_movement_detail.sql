-- =====================================================================
-- DETALLE DE UN MOVIMIENTO DEL KARDEX (pedido del dueño, 2026-12-03)
--  RPC kardex_movement_detail(p_id) (admin y vendedor) → todo lo que explica la operación:
--   - movement: el movimiento (producto, unidad, cantidad, costo unitario/total, usuario, notas).
--   - siblings: los demás movimientos de la MISMA operación (misma transacción = mismo created_at y usuario):
--     p. ej. un despacho descuenta película + cores + productos; un armado resta material y suma cores.
--   - order: pedido (cliente, número, factura/remisión, estado) y la(s) línea(s) del pedido que usaron este producto.
--   - invoice: factura de compra (proveedor, NIT, fechas, total, pagado, estado) y sus líneas.
--   - waste: documento de desperdicio (causa, cantidad, notas, anulación).
--   - assembly: armado de cores (core_assembly_labor de la misma transacción) con quién armó / cortó y sus valores.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.kardex_movement_detail(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
SET "TimeZone" TO 'America/Bogota'
AS $$
DECLARE
  t public.inventory_transactions%ROWTYPE;
  v_movement jsonb; v_siblings jsonb; v_order jsonb; v_invoice jsonb; v_waste jsonb; v_assembly jsonb;
BEGIN
  IF public.current_user_role() IS NULL OR public.current_user_role() NOT IN ('admin', 'vendedor') THEN
    RAISE EXCEPTION 'Sin permiso para ver el detalle del Kardex';
  END IF;
  SELECT * INTO t FROM public.inventory_transactions WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Movimiento no encontrado (pudo ser eliminado)'; END IF;

  -- Descripción común de un movimiento
  WITH m AS (
    SELECT x.*,
           COALESCE(r.name, c.name, cm.name || ' (material de cores)', ii.name, 'Producto eliminado') AS item_name,
           CASE WHEN x.core_id IS NOT NULL THEN 'cores' WHEN x.inventory_item_id IS NOT NULL THEN ii.unit ELSE 'kg' END AS unit,
           p.full_name AS user_name
      FROM public.inventory_transactions x
      LEFT JOIN public.raw_materials r ON r.id = x.raw_material_id
      LEFT JOIN public.core_specifications c ON c.id = x.core_id
      LEFT JOIN public.core_materials cm ON cm.id = x.core_material_id
      LEFT JOIN public.inventory_items ii ON ii.id = x.inventory_item_id
      LEFT JOIN public.profiles p ON p.id = x.created_by
     WHERE x.id = t.id
        OR (x.created_at = t.created_at AND x.created_by IS NOT DISTINCT FROM t.created_by)
  )
  SELECT (SELECT to_jsonb(m) FROM m WHERE m.id = t.id),
         COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.movement_type, m.item_name) FROM m WHERE m.id <> t.id), '[]'::jsonb)
    INTO v_movement, v_siblings;

  IF t.order_id IS NOT NULL THEN
    SELECT jsonb_build_object(
             'id', o.id, 'order_number', o.order_number, 'invoice_number', o.invoice_number,
             'document_type', o.document_type, 'status', o.status, 'priority', o.priority,
             'client_name', cl.business_name, 'delivery_date', o.delivery_date,
             'subtotal', o.subtotal, 'total_amount', o.total_amount, 'is_historical', o.is_historical,
             'lines', COALESCE((
               SELECT jsonb_agg(jsonb_build_object('kind', 'stretch', 'quantity', i.quantity, 'length_cm', i.custom_length_cm,
                                                   'weight_grams', i.weight_grams, 'core_weight_grams', i.core_weight_grams,
                                                   'unit_price', i.unit_price, 'subtotal', i.subtotal))
                 FROM public.order_items i
                WHERE i.order_id = o.id
                  AND ((t.raw_material_id IS NOT NULL AND i.raw_material_id = t.raw_material_id)
                    OR (t.core_id IS NOT NULL AND i.core_id = t.core_id))), '[]'::jsonb)
             || COALESCE((
               SELECT jsonb_agg(jsonb_build_object('kind', p.kind, 'description', p.description, 'quantity', p.quantity,
                                                   'unit', p.unit, 'unit_price', p.unit_price, 'subtotal', p.subtotal))
                 FROM public.order_products p
                WHERE p.order_id = o.id
                  AND ((t.raw_material_id IS NOT NULL AND p.raw_material_id = t.raw_material_id)
                    OR (t.core_id IS NOT NULL AND p.core_id = t.core_id)
                    OR (t.core_material_id IS NOT NULL AND p.core_material_id = t.core_material_id)
                    OR (t.inventory_item_id IS NOT NULL AND p.inventory_item_id = t.inventory_item_id))), '[]'::jsonb))
      INTO v_order
      FROM public.orders o JOIN public.clients cl ON cl.id = o.client_id
     WHERE o.id = t.order_id;
  END IF;

  IF t.purchase_invoice_id IS NOT NULL THEN
    SELECT jsonb_build_object(
             'id', pi.id, 'invoice_number', pi.invoice_number, 'supplier_name', s.business_name,
             'supplier_nit', s.nit || COALESCE('-' || s.verification_digit, ''),
             'issue_date', pi.issue_date, 'due_date', pi.due_date, 'subtotal', pi.subtotal, 'tax_amount', pi.tax_amount,
             'withholding_amount', pi.withholding_amount, 'total', pi.total, 'paid_amount', pi.paid_amount,
             'status', pi.status, 'annulled_reason', pi.annulled_reason,
             'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                   'description', it.description, 'item_type', it.item_type, 'quantity', it.quantity,
                                   'unit', it.unit, 'unit_cost', it.unit_cost, 'subtotal', it.subtotal,
                                   'is_this', (t.raw_material_id IS NOT NULL AND it.raw_material_id = t.raw_material_id)
                                           OR (t.core_material_id IS NOT NULL AND it.core_material_id = t.core_material_id)
                                           OR (t.inventory_item_id IS NOT NULL AND it.inventory_item_id = t.inventory_item_id)
                                           OR (t.core_id IS NOT NULL AND it.core_id = t.core_id))
                                   ORDER BY it.created_at)
                                  FROM public.purchase_invoice_items it WHERE it.invoice_id = pi.id), '[]'::jsonb))
      INTO v_invoice
      FROM public.purchase_invoices pi JOIN public.suppliers s ON s.id = pi.supplier_id
     WHERE pi.id = t.purchase_invoice_id;
  END IF;

  IF t.waste_record_id IS NOT NULL THEN
    SELECT jsonb_build_object('id', w.id, 'waste_date', w.waste_date, 'reason', w.reason, 'item_name', w.item_name,
                              'quantity', w.quantity, 'unit', w.unit, 'unit_cost', w.unit_cost, 'total_cost', w.total_cost,
                              'notes', w.notes, 'status', w.status, 'annul_reason', w.annul_reason, 'annulled_at', w.annulled_at)
      INTO v_waste FROM public.waste_records w WHERE w.id = t.waste_record_id;
  END IF;

  IF t.movement_type IN ('produccion_core', 'consumo_armado_core') THEN
    SELECT jsonb_build_object(
             'assembly_date', l.assembly_date, 'core_name', l.core_name, 'length_cm', l.length_cm, 'units', l.units,
             'kg_used', l.kg_used, 'material_cost', l.material_cost, 'assembly_total', l.assembly_total,
             'cardboard_cut_total', l.cardboard_cut_total, 'notes', l.notes,
             'workers', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', COALESCE(w.full_name, 'Sin asignar'), 'kind', e.kind,
                                                                     'amount', e.amount, 'paid', e.payment_id IS NOT NULL)
                                                   ORDER BY e.kind, w.full_name)
                                    FROM public.worker_earnings e LEFT JOIN public.workers w ON w.id = e.worker_id
                                   WHERE e.assembly_labor_id = l.id), '[]'::jsonb))
      INTO v_assembly
      FROM public.core_assembly_labor l
     WHERE l.created_at = t.created_at AND l.created_by IS NOT DISTINCT FROM t.created_by
     LIMIT 1;
  END IF;

  RETURN jsonb_build_object('movement', v_movement, 'siblings', v_siblings, 'order', v_order,
                            'invoice', v_invoice, 'waste', v_waste, 'assembly', v_assembly);
END;
$$;
REVOKE ALL ON FUNCTION public.kardex_movement_detail(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kardex_movement_detail(uuid) TO authenticated;
