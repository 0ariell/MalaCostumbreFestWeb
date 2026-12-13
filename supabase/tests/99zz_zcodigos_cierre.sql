\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
create or replace function pg_temp.code(q text) returns text language plpgsql as $$
begin execute q; return null; exception when others then return sqlstate; end $$;
\echo 'Códigos estables: cierre de F2.6 (13/12)'
begin;
-- Ejemplos de cada área (docs/errores.md): pagos, compra y panel.
select pg_temp.check(pg_temp.code(format('select confirm_payment(%L, %L, true)', gen_random_uuid(), 'x')) = 'MC501', 'confirm_payment de una compra que no existe: MC501');
select pg_temp.check(pg_temp.code(format('select sales_link_preview(%L)', gen_random_uuid())) = 'MC104', 'link de venta inexistente o vencido: MC104');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select pg_temp.check(pg_temp.code($q$select owner_web_publish('marca')$q$) = 'MC402', 'publicar sin cambios: MC402');
select pg_temp.check(pg_temp.code($q$select owner_web_restore(-1)$q$) = '22023', 'versión que no existe: 22023');
reset role;
rollback;
-- Que no vuelva: ningún "raise exception" de public/private sale sin código (antes P0001, genérico).
select pg_temp.check(not exists (
  select 1 from pg_proc p, regexp_matches(replace(pg_get_functiondef(p.oid), chr(13), ''), 'raise exception\s+''((?:[^'']|'''')*)''([^;]*);', 'gi') m
   where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
     and m[2] !~* 'errcode'), 'todos los avisos de error llevan código');
\echo 'OK: todos los avisos de error de la base llevan código'
