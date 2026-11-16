-- Pruebas de *_catalogo_oculto_en_borrador.sql (usa los datos de 10_rls_and_rpc.sql)
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
\echo '23. En borrador, el público no ve precios; el equipo sí'
update events set status = 'borrador' where id = :ev;
set role anon;
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from ticket_types) = 0, 'anon no ve tipos en borrador');
select pg_temp.check((select count(*) from batches) = 0, 'anon no ve tandas en borrador');
select pg_temp.check((select count(*) from bar_products) = 0, 'anon no ve la carta en borrador');
reset role;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');   -- usuario sin rol
select pg_temp.check((select count(*) from ticket_types) = 0, 'cliente sin rol no ve tipos en borrador');
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- pública
select pg_temp.check((select count(*) from ticket_types) > 0, 'la pública ve tipos en borrador');
select pg_temp.check(jsonb_array_length(catalog_batches(:ev)) > 0, 'la pública ve el catálogo sin contadores en borrador');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- owner
select pg_temp.check((select count(*) from ticket_types) > 0, 'el owner ve tipos en borrador');
reset role;
update events set status = 'en_venta' where id = :ev;
set role anon;
select pg_temp.check((select count(*) from ticket_types) > 0, 'con la venta abierta el público ve tipos');
select pg_temp.check(jsonb_array_length(catalog_batches(:ev)) > 0, 'con la venta abierta el público ve el catálogo sin contadores');
reset role;
\echo 'OK: los precios quedan ocultos hasta publicar'
