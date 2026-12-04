-- =====================================================================
-- AVISO "LISTO PARA DESPACHO" a administradores (pedido del dueño, 2026-12-03)
--  Cuando un pedido pasa a 'listo_despacho' (planta termina, o una entrega parcial) se envía un push de Expo
--  a los ADMINISTRADORES activos (canal Android "despachos", sonido de éxito listo.wav). No se envía a quien
--  hizo el cambio (ya oye la confirmación dentro de la app). Una falla del envío nunca bloquea el cambio.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.fn_notify_ready_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_client text;
  v_rolls text;
  v_messages jsonb;
  v_actor uuid := auth.uid();
BEGIN
  IF NEW.status <> 'listo_despacho' OR OLD.status = 'listo_despacho' OR NEW.is_historical THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT business_name INTO v_client FROM public.clients WHERE id = NEW.client_id;
    SELECT string_agg(quantity || ' rollos de ' || trim_scale(custom_length_cm) || ' cm', ' · ' ORDER BY custom_length_cm)
      INTO v_rolls FROM public.order_items WHERE order_id = NEW.id;

    SELECT jsonb_agg(jsonb_build_object(
             'to', t.token,
             'title', CASE WHEN NEW.parent_order_id IS NOT NULL THEN 'Entrega parcial lista para despacho'
                           ELSE 'Pedido listo para despacho' END,
             'body', '#' || NEW.order_number || ' · ' || COALESCE(v_client, 'Cliente') || COALESCE(' · ' || v_rolls, ''),
             'sound', 'listo.wav',
             'channelId', 'despachos',
             'priority', 'high',
             'data', jsonb_build_object('type', 'ready_dispatch', 'order_id', NEW.id)))
      INTO v_messages
      FROM public.push_tokens t
      JOIN public.profiles p ON p.id = t.user_id
     WHERE p.is_active AND p.role = 'admin'
       AND (v_actor IS NULL OR t.user_id <> v_actor);

    IF v_messages IS NOT NULL THEN
      PERFORM net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_messages,
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'No se pudo enviar el aviso de listo para despacho: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_notify_ready_dispatch() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_notify_ready_dispatch ON public.orders;
CREATE TRIGGER tr_notify_ready_dispatch
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.fn_notify_ready_dispatch();
