-- Tiempo real: cada cambio de la fiesta avisa una sola vez por tabla y transacción, y solo el equipo escucha.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set client '00000000-0000-0000-0000-000000000007'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err_text(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '99t. Tiempo real'
-- Sin Realtime (como en esta base local) los cambios igual se guardan.
begin;
update bar_products set price = price where event_id = :'ev';
rollback;

-- Con Realtime: un "send" de prueba anota cada aviso.
create schema if not exists realtime;
create table if not exists public.avisos_prueba (payload jsonb, event text, topic text);
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
language sql as $$ insert into public.avisos_prueba values (payload, event, topic) $$;

begin;
update bar_products set price = price where event_id = :'ev';
update bar_products set name = name where event_id = :'ev';
insert into blacklist (event_id, dni, name, reason, by) values (:'ev', '39999111', 'Prueba Aviso', 'prueba', :'owner');
commit;
select pg_temp.check((select count(*) from avisos_prueba where payload->>'t' = 'bar_products') = 1, 'un solo aviso por tabla en la transacción');
select pg_temp.check((select count(*) from avisos_prueba where payload->>'t' = 'blacklist') = 1, 'avisa otra tabla');
select pg_temp.check((select bool_and(topic = 'cambios:' || :'ev' and event = 'cambio' and private) from avisos_prueba, lateral (select true as private) x), 'canal de la fiesta');
select pg_temp.check(not exists (select 1 from avisos_prueba where payload ? 'name' or payload ? 'dni'), 'el aviso no lleva datos');

-- Tandas: la fiesta sale del tipo de entrada.
truncate avisos_prueba;
update batches set sort_order = sort_order where ticket_type_id in (select id from ticket_types where event_id = :'ev');
select pg_temp.check((select topic from avisos_prueba where payload->>'t' = 'batches') = 'cambios:' || :'ev', 'tandas avisan a su fiesta');

-- Si el aviso falla, el cambio igual se guarda.
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
language plpgsql as $$ begin raise exception 'Realtime caído'; end $$;
update bar_products set price = price where event_id = :'ev';

-- Quién escucha: el equipo sí, un cliente no.
select pg_temp.check(private.changes_ok('cambios:' || :'ev') = false, 'sin sesión no escucha');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(private.changes_ok('cambios:' || :'ev'), 'el dueño escucha');
select pg_temp.as_user(:'client');
select pg_temp.check(not private.changes_ok('cambios:' || :'ev'), 'un cliente no escucha');
select pg_temp.check(not private.changes_ok('bar:' || :'ev'), 'solo canales de cambios');
reset role;

drop function realtime.send(jsonb, text, text, boolean);
drop table public.avisos_prueba;
\echo '   OK'

\echo '99t. Stock en vivo'
begin;
insert into bar_products (event_id, name, category, price, active, track_stock) values (:'ev', 'Botella Viva', 'botellas', 100000, true, true) returning id as pv \gset
insert into bar_products (event_id, name, category, price, active, track_stock) values (:'ev', 'Botella Sin Abrir', 'botellas', 100000, true, true);
insert into bar_stock_counts (event_id, product_id, kind, qty, by, at) values
  (:'ev', :'pv', 'apertura', 10, :'owner', now() - interval '2 hours'),
  (:'ev', :'pv', 'reposicion', 6, :'owner', now() - interval '1 hour'),
  (:'ev', :'pv', 'merma', 1, :'owner', now() - interval '30 minutes');
\set bar '00000000-0000-0000-0000-000000000006'
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra V', 0, gen_random_uuid()) on conflict do nothing;
insert into bar_sales (event_id, station, items, total, from_wallet, paid_extra, extra_method, at, by, client_ref, discount)
values (:'ev', 'Barra V', jsonb_build_array(jsonb_build_object('product_id', :'pv', 'quantity', 4, 'unit_price', 100000)), 400000, 0, 400000, 'efectivo', now(), :'bar', gen_random_uuid(), 0);
update event_roles set active = true where user_id = :'bar' and event_id = :'ev';
set role authenticated;
select pg_temp.as_user(:'client');
select pg_temp.check(pg_temp.err_text(format('select bar_stock_left(%L)', :'ev')) like 'Sin permiso%', 'un cliente no ve el stock');
select pg_temp.as_user(:'bar');
select bar_stock_left(:'ev') as s \gset
select pg_temp.check((select (x->>'quedan')::int = 11 and (x->>'base')::int = 16 from jsonb_array_elements(:'s'::jsonb) x where x->>'id' = :'pv'), 'quedan 10 + 6 − 1 − 4 = 11');
select pg_temp.check(jsonb_array_length(:'s'::jsonb) = 1, 'sin conteo de apertura no figura');
reset role;
rollback;
\echo '   OK'
