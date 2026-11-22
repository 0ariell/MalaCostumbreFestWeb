\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Fechas: cifras y opciones sin abrirlas'
set role authenticated;
select set_config('request.jwt.claim.sub', :'c1', false);
select pg_temp.check(pg_temp.err(format('select owner_event_options(%L, false, null)', :'ev')) like 'Solo un dueño%', 'solo dueños');
select set_config('request.jwt.claim.sub', :'owner', false);
select pg_temp.check((select x ? 'revenue' and x ? 'inside' and (x->>'revenue')::numeric >= 0 from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'my_events trae recaudado e ingresaron');
select owner_event_options(:'ev', false, true);
select pg_temp.check((select (x->>'web')::boolean = false and (x->>'show_remaining')::boolean from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'oculta y mostrando cuántas quedan');
select owner_event_options(:'ev', null, false);
select pg_temp.check((select (x->>'web')::boolean = false and not (x->>'show_remaining')::boolean from jsonb_array_elements(my_events()) x where x->>'id' = :'ev'), 'lo que no se manda no cambia');
select owner_event_options(:'ev', true, null);
reset role;
select pg_temp.check((select not (settings ? 'web_hidden') from events where id = :'ev'), 'visible de nuevo');
\echo 'OK: fechas cifras y opciones'
