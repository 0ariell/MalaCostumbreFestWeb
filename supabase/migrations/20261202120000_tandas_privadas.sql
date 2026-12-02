-- Plan de escalado F1.1 (resto del PR #171): las cantidades vendidas y reservadas de cada tanda dejan de ser públicas.
-- Antes, cualquiera sin cuenta podía leer batches.sold/reserved/quota por REST (política "tandas visibles" con
-- catalog_visible). La web pública ya no lee la tabla: usa ticket_catalog / catalog_batches (sin contadores).
-- Ahora la tabla la lee solo el equipo de la fecha (dueños, organizadores, públicas, puerta, barra): no clientes,
-- ni invitados, ni visitantes sin cuenta.
-- Volver atrás:
--   alter policy "tandas visibles" on public.batches using (exists (select 1 from public.ticket_types t
--     where t.id = batches.ticket_type_id and (select private.catalog_visible(t.event_id))));
--   drop function private.my_team_events();

create or replace function private.my_team_events() returns setof uuid
language sql stable security definer set search_path = public as $$
  select event_id from event_roles
   -- Lista de roles permitidos (no de excluidos): un rol nuevo no gana acceso sin querer.
   where user_id = (select auth.uid()) and active and role::text in ('owner', 'organizador', 'rrpp', 'puerta', 'barra')
$$;
revoke all on function private.my_team_events() from public;
grant execute on function private.my_team_events() to authenticated, anon;

alter policy "tandas visibles" on public.batches using (exists (
  select 1 from public.ticket_types t
   where t.id = batches.ticket_type_id and t.event_id in (select private.my_team_events())
));
