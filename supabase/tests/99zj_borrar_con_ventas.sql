\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Borrar una fecha con ventas (05/12, decisión 013): se oculta para el equipo, los registros quedan y se puede restaurar'

begin;
-- Otra fecha abierta (con equipo copiado): no tiene que cambiar nada en ella.
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_create_event(:'ev', jsonb_build_object('name', 'Otra Fecha', 'starts_at', now() + interval '40 days'), '{"equipo": true}') as evd \gset
reset role;
insert into event_roles (user_id, event_id, role, active) values (:'org', :'ev', 'organizador', true), (:'org', :'evd', 'organizador', true)
  on conflict (user_id, event_id, role) do update set active = true;
select count(*) filter (where active) as otra_activos from event_roles where event_id = :'evd' \gset

-- Todavía no terminó: no se puede.
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('select owner_retire_event(%L, %L, true)', :'evd', 'Otra Fecha')) like 'Todavía no terminó%', 'una fecha que no pasó no se borra con ventas');
reset role;

-- La fecha con ventas ya pasó.
-- Empezó hace 10 h y terminó hace 1 h: sigue entre las "fechas abiertas" que comparten equipo (share_role).
update events set starts_at = now() - interval '10 hours', ends_at = now() - interval '1 hour', status = 'en_venta' where id = :'ev';
-- Lo que queda en el aire la frena, con el motivo.
update orders set reserved_until = now() + interval '1 hour' where id = (select id from orders where event_id = :'ev' and status = 'pendiente' limit 1);
insert into orders (event_id, status, subtotal, total, reserved_until, buyer_name, buyer_dni, buyer_email)
  select :'ev', 'pendiente', 1000, 1000, now() + interval '1 hour', 'Pendiente', '30000009', 'p@example.test'
   where not exists (select 1 from orders where event_id = :'ev' and status = 'pendiente' and reserved_until > now());
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('select owner_retire_event(%L, %L, true)', :'ev', 'Mala Costumbre')) like 'Tiene % sin resolver (Ventas)%', 'compra pendiente: se niega');
reset role;
update orders set reserved_until = now() - interval '1 hour', transfer_reported_at = null where event_id = :'ev' and status = 'pendiente';
update bar_shifts set closed_at = now() where event_id = :'ev' and closed_at is null;
update regret_requests set status = 'resuelto' where event_id = :'ev' and status = 'pendiente';
update recon_items set status = 'manual' where event_id = :'ev' and status = 'error';

-- Un invitado con permisos prendidos: reactivarlo se los vacía (guest_reset_scopes); restaurar tiene que reponerlos.
insert into auth.users (id, email) values ('a7000000-0000-4000-8000-0000000000bb', 'invitado-zj@example.test');
insert into event_roles (user_id, event_id, role, active) values ('a7000000-0000-4000-8000-0000000000bb', :'ev', 'invitado', true);
insert into guest_access (event_id, user_id, scopes, details) values (:'ev', 'a7000000-0000-4000-8000-0000000000bb', '{ventas}', '{ventas_plata}')
  on conflict (event_id, user_id) do update set scopes = excluded.scopes, details = excluded.details;
insert into event_invitations (id, event_id, email, name, role, created_by)
  values ('a7000000-0000-4000-8000-0000000000aa', :'ev', 'pendiente-org@example.test', 'Pendiente', 'organizador', :'owner');
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check((select x->>'retire_block' is null and x->>'delete_block' is not null from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'my_events: con ventas no se borra normal, pero sí con ventas');
-- Solo un dueño, con el nombre y confirmando las devoluciones.
select set_config('request.jwt.claim.sub', :'org', true);
select pg_temp.check(pg_temp.err(format('select owner_retire_event(%L, %L, true)', :'ev', 'Mala Costumbre')) like 'Solo un dueño%', 'un organizador no puede');
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(pg_temp.err(format('select owner_retire_event(%L, %L, true)', :'ev', 'Otra cosa')) like 'El nombre no coincide%', 'nombre mal escrito');
select pg_temp.check(pg_temp.err(format('select owner_retire_event(%L, %L, false)', :'ev', 'Mala Costumbre')) like 'Confirmá que ya devolviste%', 'sin confirmar devoluciones');
reset role;
select pg_temp.check(:'ev' in (select private.open_events()), 'la prueba usa una fecha todavía "abierta" (si no, no prueba share_role)');
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_retire_event(:'ev', ' mala  costumbre ', true) as res \gset
reset role;

-- Los registros quedan; el equipo queda sin acceso solo en esa fecha; la otra no cambia.
select pg_temp.check(exists (select 1 from events where id = :'ev'), 'la fecha sigue en la base');
select pg_temp.check((select count(*) from orders where event_id = :'ev') > 0 and (select count(*) from tickets where event_id = :'ev') > 0, 'compras y entradas intactas');
select pg_temp.check(not exists (select 1 from event_roles where event_id = :'ev' and active and role <> 'cliente'), 'equipo sin acceso a esa fecha');
select pg_temp.check((select count(*) filter (where active) from event_roles where event_id = :'evd') = :otra_activos, 'la otra fecha conserva su equipo');
select pg_temp.check((select settings->>'web_hidden' = 'true' and status = 'finalizado' from events where id = :'ev'), 'oculta en la web y terminada');
select pg_temp.check((select revoked_at is not null from event_invitations where id = 'a7000000-0000-4000-8000-0000000000aa'), 'la invitación pendiente queda revocada');
select pg_temp.check(:'ev' not in (select private.open_events()), 'ya no cuenta como fecha abierta');
-- Un cambio de equipo en otra fecha abierta no le devuelve acceso a la borrada (share_role).
update event_roles set active = false where event_id = :'evd' and user_id = :'org' and role = 'organizador';
update event_roles set active = true where event_id = :'evd' and user_id = :'org' and role = 'organizador';
insert into event_roles (user_id, event_id, role, active) values ('00000000-0000-0000-0000-000000000005', :'evd', 'puerta', true)
  on conflict (user_id, event_id, role) do update set active = false;
update event_roles set active = true where event_id = :'evd' and user_id = '00000000-0000-0000-0000-000000000005' and role = 'puerta';
select pg_temp.check(not exists (select 1 from event_roles where event_id = :'ev' and active and role <> 'cliente'), 'cambiar el equipo de otra fecha no reactiva la borrada');
select pg_temp.check(exists (select 1 from audit_log where action = 'evento.borrar_con_ventas' and entity_id = :'ev'), 'queda auditado');
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(not exists (select 1 from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'ya no aparece en el panel');
select pg_temp.check(not private.is_owner(:'ev'), 'el dueño ya no la abre');
select pg_temp.check((select x->>'id' = :'ev' and (x->'summary'->>'compras_pagadas')::int >= 0 from jsonb_array_elements(owner_retired_events()) x limit 1), 'figura en fechas borradas');
select pg_temp.check(pg_get_functiondef('private.event_delete_block(uuid)'::regprocedure) like '%not private.is_retired(id)%', 'la borrada no cuenta como otra fecha');
select set_config('request.jwt.claim.sub', :'org', true);
select pg_temp.check(jsonb_array_length(owner_retired_events()) = 0, 'un organizador no ve fechas borradas');
select pg_temp.check(pg_temp.err(format('select owner_restore_event(%L)', :'ev')) like 'Solo un dueño%', 'un organizador no restaura');
-- Restaurar: vuelve todo como estaba.
select set_config('request.jwt.claim.sub', :'owner', true);
select owner_restore_event(:'ev');
select pg_temp.check(exists (select 1 from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'restaurada: vuelve al panel');
select pg_temp.check(private.is_owner(:'ev'), 'restaurada: el dueño la abre');
reset role;
select pg_temp.check(exists (select 1 from event_roles where event_id = :'ev' and user_id = :'org' and role = 'organizador' and active), 'restaurada: el equipo vuelve');
select pg_temp.check(exists (select 1 from audit_log where action = 'evento.restaurar' and entity_id = :'ev'), 'restaurar queda auditado');
select pg_temp.check((select status = 'en_venta' and settings->>'web_hidden' = 'false' from events where id = :'ev'), 'restaurada: estado y web como antes');
select pg_temp.check((select revoked_at is null from event_invitations where id = 'a7000000-0000-4000-8000-0000000000aa'), 'restaurada: la invitación vuelve a estar pendiente');
select pg_temp.check((select active from event_roles where event_id = :'ev' and user_id = 'a7000000-0000-4000-8000-0000000000bb' and role = 'invitado'), 'restaurada: el invitado vuelve');
select pg_temp.check((select scopes = '{ventas}' and details = '{ventas_plata}' from guest_access where event_id = :'ev' and user_id = 'a7000000-0000-4000-8000-0000000000bb'), 'restaurada: el invitado recupera sus permisos');
-- Nadie entra a la tabla de fechas borradas ni a las funciones privadas.
set role authenticated;
select pg_temp.check(pg_temp.err('select * from private.retired_events') like '%permission denied%', 'tabla privada cerrada');
reset role;
set role anon;
select pg_temp.check(pg_temp.err(format('select owner_retire_event(%L, %L, true)', :'ev', 'x')) like '%permission denied%', 'anon sin acceso');
reset role;
rollback;
\echo 'OK: borrar una fecha con ventas'
