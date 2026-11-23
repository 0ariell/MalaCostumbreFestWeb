\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'El equipo ve sus fechas en borrador; el público no'
-- Pruebas anteriores pueden dejar a todas las públicas sin acceso: se toma una y se la activa dentro de la transacción.
begin;
select r.user_id as staff, r.event_id as ev from event_roles r where r.role::text = 'rrpp' and not exists (select 1 from event_roles o where o.user_id = r.user_id and o.role::text = 'owner') order by r.active desc limit 1 \gset
update event_roles set active = true where user_id = :'staff' and event_id = :'ev' and role::text = 'rrpp';
update events set status = 'borrador' where id = :'ev';
set role authenticated;
select set_config('request.jwt.claim.sub', :'staff', false);
select pg_temp.check(exists (select 1 from events where id = :'ev'), 'la pública ve la fecha en borrador');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', false);
select pg_temp.check(not exists (select 1 from events where id = :'ev'), 'un cliente no la ve');
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check(not exists (select 1 from events where id = :'ev'), 'la web no la ve');
reset role;
rollback;
\echo 'OK: equipo ve borradores'
