-- Ficha completa de trabajadores (cédula, teléfono, banco, cuenta, notas) SOLO para administradores.
-- Paso 1 de 2: la web pasa a leer por aquí. El paso 2 (20261203030000) quita esas columnas del SELECT directo.
CREATE OR REPLACE FUNCTION public.admin_list_workers()
RETURNS SETOF public.workers
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Solo administradores ven los datos personales y bancarios de los trabajadores';
  END IF;
  RETURN QUERY SELECT * FROM public.workers ORDER BY full_name;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_list_workers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_workers() TO authenticated;
