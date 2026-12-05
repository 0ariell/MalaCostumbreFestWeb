-- Pruebas de *_equipo_invitaciones.sql (usa los datos de 10)
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
\echo '29. Invitaciones: cuenta existente (acceso inmediato) y cuenta nueva (al registrarse)'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
-- "otro@t" ya tiene cuenta y ningún rol
insert into event_invitations (event_id, email, name, role) values (:ev, 'otro@t', 'Otro', 'puerta');
-- "juana@t" todavía no se registró
insert into event_invitations (event_id, email, name, role, parent_id) values (:ev, 'juana@t', 'Juana Pérez', 'rrpp', '00000000-0000-0000-0000-000000000002');
reset role;
select pg_temp.check(exists (select 1 from event_roles where user_id = '00000000-0000-0000-0000-000000000008' and role = 'puerta' and active), 'acceso inmediato si ya tenía cuenta');
select pg_temp.check((select accepted_at is null from event_invitations where email = 'juana@t'), 'la invitación de Juana queda pendiente');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a9', 'juana@t');
select pg_temp.check(exists (select 1 from event_roles where user_id = '00000000-0000-0000-0000-0000000000a9' and role = 'rrpp' and parent_id = '00000000-0000-0000-0000-000000000002'), 'Juana es pública al registrarse, con su organizador');
select pg_temp.check((select code from promoters where user_id = '00000000-0000-0000-0000-0000000000a9') = 'JUANA', 'Juana tiene código JUANA');

\echo '30. Solo el dueño invita y gestiona; siempre queda un dueño'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  insert into event_invitations (event_id, email, role) values ('e0000000-0000-0000-0000-000000000001', 'hack@t', 'owner');
  raise exception 'FALLÓ: un organizador invitó a un dueño';
exception when insufficient_privilege then null; end $$;
update event_roles set active = false where user_id = '00000000-0000-0000-0000-000000000005';
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
update promoters set guest_quota = 7, cash_limit = 90000 where user_id = '00000000-0000-0000-0000-0000000000a9';
update event_roles set active = false where user_id = '00000000-0000-0000-0000-000000000008' and role = 'puerta';
do $$ begin
  update event_roles set active = false where user_id = '00000000-0000-0000-0000-000000000001' and role = 'owner';
  raise exception 'FALLÓ: se quedó el evento sin dueño';
exception when sqlstate 'MC401' then null; end $$;
reset role;
select pg_temp.check((select active from event_roles where user_id = '00000000-0000-0000-0000-000000000005' and role = 'puerta'), 'un organizador no quita accesos');
select pg_temp.check((select guest_quota = 7 and cash_limit = 90000 from promoters where user_id = '00000000-0000-0000-0000-0000000000a9'), 'el dueño ajusta los límites de una pública');
select pg_temp.check(not (select active from event_roles where user_id = '00000000-0000-0000-0000-000000000008' and role = 'puerta'), 'el dueño quita un acceso');
\echo 'OK: el dueño arma el equipo y nunca se queda sin dueño'
