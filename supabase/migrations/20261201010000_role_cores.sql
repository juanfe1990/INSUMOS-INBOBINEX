-- Nuevo rol "cores" (pedido del dueño, 2026-12-01): personas que solo arman cores en la app.
-- No ven pedidos. Va en su propia migración: un valor nuevo de enum no se puede usar en la misma transacción.
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'cores';
