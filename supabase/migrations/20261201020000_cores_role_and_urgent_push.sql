-- =====================================================================
-- ROL "cores" + NOTIFICACIÓN DE PEDIDOS URGENTES (pedido del dueño, 2026-12-01)
--  A) Rol cores: en la app solo arma cores, ve stock de cores/material, registra desperdicio de cores o
--     material de cores y ve el historial de armados. NO ve pedidos (las políticas de orders no lo incluyen).
--  B) Cuando un pedido URGENTE queda "en_embobinado" se envía una notificación push (Expo) con sonido
--     propio (canal Android "urgentes", archivo urgente.wav) a los usuarios admin y operario. Nunca a cores.
-- =====================================================================

-- ---------- A) Permisos del rol cores ----------
DO $$
DECLARE d text; a text; b text;
BEGIN
  d := pg_get_functiondef('public.register_core_assembly'::regproc);
  a := $x$IF v_role IS NULL OR v_role NOT IN ('admin', 'operario') THEN
    RAISE EXCEPTION 'Solo administradores u operarios pueden registrar armado de cores';$x$;
  b := $x$IF v_role IS NULL OR v_role NOT IN ('admin', 'operario', 'cores') THEN
    RAISE EXCEPTION 'Solo administradores, operarios o personal de cores pueden registrar armado de cores';$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'register_core_assembly: patrón'; END IF;
  EXECUTE replace(d, a, b);

  d := pg_get_functiondef('public.register_waste'::regproc);
  a := $x$IF v_role IS NULL THEN RAISE EXCEPTION 'Sesión requerida'; END IF;$x$;
  b := $x$IF v_role IS NULL THEN RAISE EXCEPTION 'Sesión requerida'; END IF;
  IF v_role = 'cores' AND p_kind NOT IN ('core', 'material_core') THEN
    RAISE EXCEPTION 'El personal de cores solo registra desperdicio de cores o de material de cores';
  END IF;
  IF v_role = 'cores' AND p_order_id IS NOT NULL THEN
    RAISE EXCEPTION 'El personal de cores no asocia desperdicio a pedidos';
  END IF;$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'register_waste: patrón'; END IF;
  EXECUTE replace(d, a, b);

  d := pg_get_functiondef('public.handle_new_user'::regproc);
  a := $x$IF user_role_input IN ('admin', 'vendedor', 'operario') THEN$x$;
  b := $x$IF user_role_input IN ('admin', 'vendedor', 'operario', 'cores') THEN$x$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'handle_new_user: patrón'; END IF;
  EXECUTE replace(d, a, b);
END $$;

-- La app de cores lista a las personas que trabajaron
DROP POLICY IF EXISTS workers_select ON public.workers;
CREATE POLICY workers_select ON public.workers FOR SELECT
  USING (public.current_user_role() = ANY (ARRAY['admin', 'operario', 'cores']::public.user_role[]));

-- Historial de armados SIN valores en pesos (app: admin, operario y cores)
CREATE OR REPLACE FUNCTION public.core_assembly_history(p_days integer DEFAULT 14)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
SET "TimeZone" TO 'America/Bogota'
AS $$
DECLARE v_rows jsonb;
BEGIN
  IF public.current_user_role() IS NULL OR public.current_user_role() NOT IN ('admin', 'operario', 'cores') THEN
    RAISE EXCEPTION 'Sin permiso para ver el historial de armados';
  END IF;
  SELECT COALESCE(jsonb_agg(x ORDER BY x.assembly_date DESC, x.created_at DESC), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT l.id, l.assembly_date, l.created_at, l.core_name, l.length_cm, l.units, l.has_cardboard_part,
             m.name AS material_name,
             (SELECT string_agg(DISTINCT w.full_name, ', ') FROM public.worker_earnings e JOIN public.workers w ON w.id = e.worker_id
               WHERE e.assembly_labor_id = l.id AND e.kind = 'armado') AS assembled_by,
             (SELECT string_agg(DISTINCT w.full_name, ', ') FROM public.worker_earnings e JOIN public.workers w ON w.id = e.worker_id
               WHERE e.assembly_labor_id = l.id AND e.kind = 'corte_carton') AS cut_by,
             p.full_name AS registered_by
        FROM public.core_assembly_labor l
        LEFT JOIN public.core_specifications c ON c.id = l.core_id
        LEFT JOIN public.core_materials m ON m.id = c.core_material_id
        LEFT JOIN public.profiles p ON p.id = l.created_by
       WHERE l.assembly_date >= current_date - GREATEST(LEAST(COALESCE(p_days, 14), 120), 1)
    ) x;
  RETURN v_rows;
END;
$$;
REVOKE ALL ON FUNCTION public.core_assembly_history(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.core_assembly_history(integer) TO authenticated;

-- ---------- B) Tokens de notificación (Expo push) ----------
CREATE TABLE IF NOT EXISTS public.push_tokens (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  platform text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_tokens_user_idx ON public.push_tokens (user_id);
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_tokens_own_select ON public.push_tokens;
CREATE POLICY push_tokens_own_select ON public.push_tokens FOR SELECT USING (user_id = auth.uid());
-- Escritura solo por RPC

CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sesión requerida'; END IF;
  IF p_token IS NULL OR p_token !~ '^Expo(nent)?PushToken\[.+\]$' THEN RAISE EXCEPTION 'Token de notificación inválido'; END IF;
  -- El mismo celular puede cambiar de usuario: el token queda con el último que inició sesión
  INSERT INTO public.push_tokens (token, user_id, platform, updated_at)
  VALUES (p_token, auth.uid(), p_platform, now())
  ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.unregister_push_token(p_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM public.push_tokens WHERE token = p_token AND user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.unregister_push_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unregister_push_token(text) TO authenticated;

-- ---------- B) Envío al quedar un pedido URGENTE en embobinado ----------
-- (pg_net se crea al final del archivo, en el esquema extensions)

CREATE OR REPLACE FUNCTION public.fn_notify_urgent_winding()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_client text;
  v_rolls text;
  v_body text;
  v_messages jsonb;
BEGIN
  IF NEW.status <> 'en_embobinado' OR NEW.priority <> 'urgente'
     OR (OLD.status = NEW.status AND OLD.priority = NEW.priority) THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT business_name INTO v_client FROM public.clients WHERE id = NEW.client_id;
    SELECT string_agg(quantity || ' rollos de ' || trim_scale(custom_length_cm) || ' cm', ' · ' ORDER BY custom_length_cm)
      INTO v_rolls FROM public.order_items WHERE order_id = NEW.id;
    v_body := COALESCE(v_client, 'Cliente') || COALESCE(' · ' || v_rolls, '');

    SELECT jsonb_agg(jsonb_build_object(
             'to', t.token,
             'title', 'PEDIDO URGENTE en embobinado',
             'body', v_body,
             'sound', 'urgente.wav',
             'channelId', 'urgentes',
             'priority', 'high',
             'data', jsonb_build_object('type', 'urgent_winding', 'order_id', NEW.id)))
      INTO v_messages
      FROM public.push_tokens t
      JOIN public.profiles p ON p.id = t.user_id
     WHERE p.is_active AND p.role IN ('admin', 'operario');

    IF v_messages IS NOT NULL THEN
      PERFORM net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_messages,
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Una falla de la notificación nunca debe impedir el cambio de estado del pedido
    RAISE WARNING 'No se pudo enviar la notificación de pedido urgente: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_notify_urgent_winding ON public.orders;
CREATE TRIGGER tr_notify_urgent_winding
  AFTER UPDATE OF status, priority ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.fn_notify_urgent_winding();

-- Endurecimiento (avisos del linter de Supabase): las funciones de trigger no se exponen por la API
-- y pg_net va en el esquema extensions (sus funciones siguen en el esquema net).
REVOKE ALL ON FUNCTION public.fn_notify_urgent_winding() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_orders_remision_number() FROM PUBLIC, anon, authenticated;
DROP EXTENSION IF EXISTS pg_net;
CREATE EXTENSION pg_net WITH SCHEMA extensions;
