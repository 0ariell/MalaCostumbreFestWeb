-- Barra y puerta por fecha: crear una fecha sin barra no copia la carta y queda marcada; my_events lo informa.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '99y. Barra y puerta por fecha'
begin;
update events set status = 'en_venta', starts_at = now() + interval '2 days' where id = :'ev';
insert into bar_products (event_id, name, category, price, active) values (:'ev', 'Fernet prueba', 'Tragos', 5000, true);
set role authenticated;
select pg_temp.as_user(:'owner');
select owner_create_event(:'ev', '{"starts_at":"2030-11-27T02:00:00Z","bar_enabled":false,"door_enabled":true}') as sinbarra \gset
select owner_create_event(:'ev', '{"starts_at":"2030-12-04T02:00:00Z"}') as conbarra \gset
select my_events() as mine \gset
reset role;
select pg_temp.check((select settings->>'bar_enabled' = 'false' and settings->>'door_enabled' = 'true' from events where id = :'sinbarra'), 'queda marcada sin barra y con puerta');
select pg_temp.check(not exists (select 1 from bar_products where event_id = :'sinbarra'), 'sin barra no se copia la carta');
select pg_temp.check((select settings->>'bar_enabled' = 'true' from events where id = :'conbarra'), 'sin decir nada, con barra');
select pg_temp.check(exists (select 1 from bar_products where event_id = :'conbarra'), 'con barra se copia la carta');
select pg_temp.check((select (x->>'bar')::boolean = false and (x->>'door')::boolean from jsonb_array_elements(:'mine'::jsonb) x where x->>'id' = :'sinbarra'), 'my_events dice que no hay barra');
select pg_temp.check((select (x->>'bar')::boolean from jsonb_array_elements(:'mine'::jsonb) x where x->>'id' = :'ev'), 'una fecha vieja sin dato tiene barra');
rollback;
\echo '   OK'
