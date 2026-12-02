\set ON_ERROR_STOP on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean,m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALLÓ: %',m; end if; end $$;
-- 02/12/2026 (F2.1b): resumen diario de la analítica y borrado del detalle viejo solo con su resumen.
begin;
insert into page_events (event_id, at, visitor, session, kind, path, device, source) values
  (:'ev', now() - interval '100 days', 'visitante-viejo-1', 'sesion-vieja-1', 'vista', '/', 'celular', 'instagram'),
  (:'ev', now() - interval '100 days', 'visitante-viejo-1', 'sesion-vieja-1', 'clic', '/', 'celular', null),
  (:'ev', now() - interval '100 days', 'visitante-viejo-2', 'sesion-vieja-2', 'vista', '/checkout', 'compu', null),
  (:'ev', now() - interval '3 days', 'visitante-nuevo-1', 'sesion-nueva-1', 'vista', '/', 'celular', null),
  (:'ev', now(), 'visitante-hoy-1', 'sesion-hoy-1', 'vista', '/', 'celular', null);
select private.rollup_page_events() as r \gset
select pg_temp.check((select count(*) from page_stats where event_id=:'ev')>=2,'resume los días completos con datos');
select pg_temp.check(not exists(select 1 from page_stats where event_id=:'ev' and day=(now() at time zone 'America/Argentina/Buenos_Aires')::date),'el día de hoy no se resume (está incompleto)');
select pg_temp.check((select visitantes=2 and vistas=2 and clics=1 and jsonb_array_length(clics_top)=1 from page_stats where event_id=:'ev' and day=((now() - interval '100 days') at time zone 'America/Argentina/Buenos_Aires')::date),'el resumen viejo cuenta visitantes, vistas y clics');
select pg_temp.check(not exists(select 1 from page_events where visitor like 'visitante-viejo%'),'borra el detalle de más de 90 días ya resumido');
select pg_temp.check(exists(select 1 from page_events where visitor='visitante-nuevo-1') and exists(select 1 from page_events where visitor='visitante-hoy-1'),'no borra el detalle reciente');
select private.rollup_page_events() as r2 \gset
select pg_temp.check((:'r2'::jsonb->>'dias_resumidos')::int=0,'correrlo dos veces no duplica');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f9',true);
select pg_temp.check(not exists(select 1 from page_stats),'alguien que no es dueño no lee el resumen');
select set_config('request.jwt.claim.sub',:'owner',true);
select pg_temp.check(exists(select 1 from page_stats),'el dueño lee el resumen');
reset role;
rollback;
\echo 'OK: resumen diario de la analítica y borrado del detalle viejo'
