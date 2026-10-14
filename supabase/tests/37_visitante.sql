-- Un visitante sin sesión puede leer el catálogo público sin errores (regresión del 14/10:
-- una política usaba una función sin permiso para anon y el catálogo respondía 401).
\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
grant execute on all functions in schema pg_temp to anon;
\echo '55. Visitante sin sesión: catálogo y tablas públicas sin error'
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check(pg_temp.err('select count(*) from events') = 'SIN ERROR', 'events');
select pg_temp.check(pg_temp.err('select count(*) from ticket_types') = 'SIN ERROR', 'ticket_types');
select pg_temp.check(pg_temp.err('select count(*) from batches') = 'SIN ERROR', 'batches');
select pg_temp.check(pg_temp.err('select count(*) from promoters') = 'SIN ERROR', 'promoters');
reset role;
\echo 'OK: visitante sin sesión'
