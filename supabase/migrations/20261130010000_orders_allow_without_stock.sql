-- =====================================================================
-- Pedidos SIN stock de bobinas / cores (pedido del dueño, 2026-11-30)
--  - create_order ya NO bloquea si falta película (kg de la bobina madre) o cores armados para el
--    stretch a fabricar: crea el pedido y devuelve 'warnings' (texto) para que la web / app lo avisen.
--  - Los PRODUCTOS DE BODEGA (salen de inventario, no se fabrican) siguen bloqueando por su propia
--    cantidad, porque al despachar (fn_descontar_inventario_despacho) se exige el stock.
--  - Al pasar a 'listo_despacho' el stretch se descuenta sin bloquear (como ya era: mínimo 0).
-- =====================================================================
DO $mig$
DECLARE d text; a text; b text;
  pairs text[][];
  i int;
BEGIN
  d := pg_get_functiondef('public.create_order(jsonb,jsonb,jsonb)'::regprocedure);
  pairs := ARRAY[
    -- variable de avisos
    ARRAY[E'  v_n integer := 0;\n', E'  v_n integer := 0;\n  v_warnings text[] := ''{}'';\n  v_prod_used numeric;\n'],
    -- productos: el bloqueo es solo por la cantidad de los productos (sin sumar el stretch a fabricar)
    ARRAY[E'      v_used := v_used + COALESCE((v_film->>v_ref::text)::numeric, 0);\n', E''],
    ARRAY[E'      v_used := v_used + COALESCE((v_coreq->>v_ref::text)::numeric, 0);\n', E''],
    -- película insuficiente → aviso (incluye lo que se vende de la misma bobina como producto)
    ARRAY[E'    IF v_need > v_raw.current_stock_kg THEN\n      RAISE EXCEPTION ''Película insuficiente en "%": las medidas del pedido requieren % kg y hay % kg'',\n        v_raw.name, ROUND(v_need, 2), ROUND(v_raw.current_stock_kg, 2);\n    END IF;\n',
          E'    SELECT COALESCE(SUM((l->>''quantity'')::numeric), 0) INTO v_prod_used FROM jsonb_array_elements(v_products) l\n     WHERE l->>''kind'' = ''bobina'' AND l->>''ref_id'' = v_key;\n    IF v_need + v_prod_used > v_raw.current_stock_kg THEN\n      v_warnings := v_warnings || format(''Película insuficiente en "%s": el pedido requiere %s kg y hay %s kg'',\n        v_raw.name, ROUND(v_need + v_prod_used, 2), ROUND(v_raw.current_stock_kg, 2));\n    END IF;\n'],
    -- cores insuficientes → aviso
    ARRAY[E'    IF v_need > v_core.current_stock_units THEN\n      RAISE EXCEPTION ''No hay suficientes cores de % cm (%): disponibles %, solicitados %'',\n        trim_scale(v_core.length_cm), v_core.name, v_core.current_stock_units, v_need;\n    END IF;\n',
          E'    SELECT COALESCE(SUM((l->>''quantity'')::numeric), 0) INTO v_prod_used FROM jsonb_array_elements(v_products) l\n     WHERE l->>''kind'' = ''core'' AND l->>''ref_id'' = v_key;\n    IF v_need + v_prod_used > v_core.current_stock_units THEN\n      v_warnings := v_warnings || format(''Cores insuficientes de %s cm (%s): hay %s y el pedido requiere %s'',\n        trim_scale(v_core.length_cm), v_core.name, v_core.current_stock_units, v_need + v_prod_used);\n    END IF;\n'],
    -- respuesta con los avisos
    ARRAY[E'    ''stretch_lines'', jsonb_array_length(v_lines)\n',
          E'    ''stretch_lines'', jsonb_array_length(v_lines),\n    ''warnings'', to_jsonb(v_warnings)\n']
  ];
  FOR i IN 1 .. array_length(pairs, 1) LOOP
    IF (length(d) - length(replace(d, pairs[i][1], ''))) / length(pairs[i][1]) <> 1 THEN
      RAISE EXCEPTION 'create_order: el texto % no aparece exactamente una vez', i;
    END IF;
    d := replace(d, pairs[i][1], pairs[i][2]);
  END LOOP;
  EXECUTE d;
END $mig$;
