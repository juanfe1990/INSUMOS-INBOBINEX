-- Paso 2 de 2 (aplicar DESPUÉS de publicar la web que usa admin_list_workers):
-- operarios y cores (y cualquier usuario) solo leen id, nombre, tipo y estado de los trabajadores.
-- Cédula, teléfono, banco, cuenta y notas quedan solo por admin_list_workers() (admin).
-- Insertar/editar no cambia (políticas workers_admin). Las apps (1.x) solo piden id y full_name.
REVOKE SELECT ON public.workers FROM authenticated, anon;
GRANT SELECT (id, full_name, work_type, is_active, created_at, updated_at) ON public.workers TO authenticated;
