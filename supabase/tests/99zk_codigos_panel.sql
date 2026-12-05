\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
-- El código (sqlstate) del error que tira una consulta, o null si no falla.
create or replace function pg_temp.code(q text) returns text language plpgsql as $$
begin execute q; return null; exception when others then return sqlstate; end $$;
\echo 'Códigos estables en panel y caja (05/12, F2.6 parte 3)'
begin;
-- Sin permiso de caja (un usuario sin rol en la fecha): 42501.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
select pg_temp.check(pg_temp.code(format('select receive_cash(%L, %L, 1000)', :'ev', '00000000-0000-0000-0000-000000000003')) = '42501', 'receive_cash sin permiso: 42501');
select pg_temp.check(pg_temp.code(format('select reconcile_cash(%L)', gen_random_uuid())) in ('42501'), 'reconcile_cash sin permiso: 42501');
select pg_temp.check(pg_temp.code($q$select owner_web_save('marca', '{"a":1}')$q$) = '42501', 'editor web sin ser dueño: 42501');
reset role;
-- Último dueño: MC401 (antes 23514, el mismo que los límites de cupo).
create temp table own as select user_id from event_roles where event_id = :'ev' and role = 'owner' and active;
update event_roles set active = false where event_id = :'ev' and role = 'owner' and active and user_id <> (select min(user_id::text)::uuid from own);
select pg_temp.check(pg_temp.code(format('update event_roles set active = false where event_id = %L and role = %L', :'ev', 'owner')) = 'MC401', 'apagar al último dueño: MC401');
select pg_temp.check(pg_temp.code(format('delete from event_roles where event_id = %L and role = %L', :'ev', 'owner')) = 'MC401', 'borrar al último dueño: MC401');
rollback;
-- Que no vuelva: ninguna función avisa "sin permiso" o "solo un dueño" sin código.
select pg_temp.check(not exists (
  select 1 from pg_proc p, regexp_matches(replace(pg_get_functiondef(p.oid), chr(13), ''), 'raise exception\s+''([^'']*)''([^;]*);', 'gi') m
   where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
     and m[1] ~* '(permiso|^solo (un|el|los) due)' and m[2] !~* 'errcode'), 'todos los "sin permiso" llevan código');
\echo 'OK: códigos estables en panel y caja (42501, MC401)'
