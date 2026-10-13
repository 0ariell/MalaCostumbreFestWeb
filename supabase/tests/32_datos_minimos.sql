-- Pruebas de datos_minimos.sql
\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
grant all on all tables in schema pg_temp to authenticated;
\echo '45. El dueño ve solo los perfiles de su equipo'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check(exists (select 1 from profiles where id = '00000000-0000-0000-0000-000000000005'), 've a la puerta de su evento');
select pg_temp.check(not exists (select 1 from profiles where id = '00000000-0000-0000-0000-0000000000b1'), 'no ve a un comprador cualquiera');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from profiles) = 1, 'un comprador ve solo su perfil');
reset role;
\echo 'OK: datos personales mínimos'
