\set ON_ERROR_STOP on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
create or replace function pg_temp.state(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlstate; end $$;
-- 02/12/2026 (F2.6): códigos de error estables (docs/errores.md).
begin;
-- El comportamiento (los tres casos de código de pública dan MC101) lo prueba 99s_rrpp_arreglos.sql (B6).
select pg_temp.check(position('''MC101''' in pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure)) > 0, 'create_order_for usa MC101');
select pg_temp.check(pg_get_functiondef('public.check_in(uuid,text,text,boolean,timestamp with time zone)'::regprocedure) like '%''Sin permiso'' using errcode = ''42501''%', 'check_in usa el código estándar de permiso');
rollback;
\echo 'OK: códigos de error estables (compra MC101, puerta 42501)'
