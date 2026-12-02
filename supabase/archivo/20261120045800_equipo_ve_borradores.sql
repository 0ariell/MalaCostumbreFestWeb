-- APLICADA en Supabase (versión 20261120045800).
-- El equipo (públicas, puerta, barra, organizadores) abre en el panel las fechas en borrador donde tiene acceso.
-- Antes solo los dueños: con la fecha 27/11 escondida (borrador), el panel de una pública que la tenía elegida
-- quedaba vacío ("Falta tu código de venta"). La web pública sigue sin mostrar borradores (anon no tiene accesos).
create or replace function private.my_staff_events() returns setof uuid
language sql stable security definer set search_path = public as $$
  select event_id from event_roles where user_id = (select auth.uid()) and active
$$;
revoke all on function private.my_staff_events() from public;
grant execute on function private.my_staff_events() to authenticated, anon;

alter policy "eventos visibles" on events using (
  status <> 'borrador' or id in (select private.my_owned_events()) or id in (select private.my_staff_events()));
