-- APLICADA en Supabase (versión 20261123183813). Rol "invitado" (pedido del dueño, 23/11/2026). Parte 1 de 2.
-- Un valor nuevo de un enum no se puede usar en la misma transacción en la que se agrega:
-- por eso va solo en este archivo y lo usa el siguiente (20261123150100_invitado.sql).
-- Solo suma un valor: no cambia datos ni permisos de nadie.
alter type public.app_role add value if not exists 'invitado';
