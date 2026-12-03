\set ON_ERROR_STOP on
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
-- 03/12/2026 (F2.6): códigos estables en la barra.
select pg_temp.check(pg_get_functiondef(p.oid) like '%en la carta'' using errcode = ''MC301''%', p.oid::regprocedure || ' usa MC301')
  from pg_proc p where p.proname in ('bar_charge', 'bar_charge_v2') and p.pronamespace = 'public'::regnamespace
   and pg_get_functiondef(p.oid) like '%no está en la carta%';
select pg_temp.check((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
   and pg_get_functiondef(p.oid) like '%en la carta'' using errcode = ''MC301''%') = 2, 'las dos funciones que cobran usan MC301');
select pg_temp.check(not exists (
  select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'bar\_%' or p.proname in ('set_bar_lead', 'set_bar_stock_tracking'))
     and replace(pg_get_functiondef(p.oid), chr(13), '') like '%raise exception ''Sin permiso'';%'), 'ninguna función de barra dice Sin permiso sin código');
\echo 'OK: códigos de error estables en la barra (MC301, 42501)'
