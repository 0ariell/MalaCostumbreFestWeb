-- Pruebas de arranque_rapido.sql (usa los datos de 10, 27 y 28)
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
grant all on all tables in schema pg_temp to authenticated;

\echo '38. Todo lo mío en un pedido'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select my_bootstrap(:'ev') as b \gset
select pg_temp.check((:'b'::jsonb->'event'->>'id') = :'ev', 'trae el evento');
select pg_temp.check(jsonb_array_length(:'b'::jsonb->'ticket_types') > 0, 'trae el catálogo');
select pg_temp.check(not exists (select 1 from jsonb_array_elements(:'b'::jsonb->'orders') o where o->>'buyer_id' <> '00000000-0000-0000-0000-0000000000b1'), 'solo mis compras');
select pg_temp.check(jsonb_array_length(:'b'::jsonb->'orders') > 0 and jsonb_typeof(:'b'::jsonb->'orders'->0->'items') = 'array', 'compras con sus ítems');
select pg_temp.check(not exists (select 1 from jsonb_array_elements(:'b'::jsonb->'tickets') t where t->>'owner_id' <> '00000000-0000-0000-0000-0000000000b1'), 'solo mis entradas');
select pg_temp.check((select count(*) from jsonb_object_keys(:'b'::jsonb->'secrets')) = (select count(*) from jsonb_array_elements(:'b'::jsonb->'tickets') t where t->>'status' = 'valida'), 'una clave por entrada válida');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check((my_bootstrap(:'ev')->'roles') ? 'owner', 'trae mis roles');
reset role;
set role anon;
select pg_temp.check((select count(*) from information_schema.routine_privileges where routine_name = 'my_bootstrap' and grantee = 'anon') = 0, 'anónimos no la usan');
reset role;
\echo 'OK: arranque rápido'
