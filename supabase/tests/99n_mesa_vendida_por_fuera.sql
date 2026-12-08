\ir _viejas_abrir.sql
-- Mesas vendidas por fuera: se marcan, nadie las compra, se desmarcan; solo dueños.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set door '00000000-0000-0000-0000-000000000005'
\set c3 '00000000-0000-0000-0000-0000000000f3'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into event_roles (user_id, event_id, role, active) values (:'door', :'ev', 'puerta', true) on conflict (user_id, event_id, role) do update set active = true;
insert into auth.users (id, email) values (:'c3', 'mesa@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'c3', 'Caro Mesa', 'mesa@mail.com') on conflict (id) do nothing;
update events set status = 'en_venta', capacity = 100000, settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = :'ev';
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, vip, active, sellable)
  values (:'ev', 'MESA POR FUERA', 'mesa', '', 10, 0, 1, 'vip', true, true, true) returning id as mesa \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sort_order) values (:'mesa', 'Mesa', 200000, 0, 1, 1);
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable)
  values (:'ev', 'General por fuera', 'general', '', 1, 0, 10, 'comun', true, true) returning id as gen \gset

\echo '99n. Mesas vendidas por fuera'
set role authenticated;
select pg_temp.as_user(:'door');
select pg_temp.check(pg_temp.err(format('select set_sold_outside(%L, true)', :'mesa')) like 'Sin permiso%', 'solo el dueño la marca');
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select set_sold_outside(%L, true)', :'gen')) like 'Solo las mesas%', 'solo mesas');
select set_sold_outside(:'mesa', true, 'Se la vendimos a Juan por WhatsApp');
reset role;
select pg_temp.check((select sold_outside from ticket_types where id = :'mesa'), 'quedó marcada');
select pg_temp.check((select detail->>'nota' = 'Se la vendimos a Juan por WhatsApp' from audit_log where entity_id = :'mesa' and action = 'mesa.vendida_por_fuera'), 'la nota queda en la auditoría');
select pg_temp.check(pg_temp.err(format('select create_order_for(%L, %L, %L::jsonb, %L::jsonb)', :'c3', :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'mesa'), '{"name":"Caro Mesa","dni":"30111222","email":"mesa@mail.com"}')) like '%ya está vendida%', 'nadie la puede comprar');
select pg_temp.check((select sold + reserved = 0 from batches where ticket_type_id = :'mesa'), 'el cupo no se toca');

set role authenticated;
select pg_temp.as_user(:'owner');
select set_sold_outside(:'mesa', false);
reset role;
select create_order_for(:'c3', :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'mesa')::jsonb, '{"name":"Caro Mesa","dni":"30111222","email":"mesa@mail.com"}') as o \gset
select pg_temp.check(:'o' is not null, 'desmarcada, vuelve a la venta');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select set_sold_outside(%L, true)', :'mesa')) like '%ya tiene una compra en la web%', 'con una compra en la web no se marca');
reset role;
-- Vendida por fuera y regalada por Beneficios: el comprador recibe el QR de la mesa (con su consumo).
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, vip, active, sellable)
  values (:'ev', 'MESA REGALADA', 'mesa', '', 10, 180000, 1, 'vip', true, true, true) returning id as m2 \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sort_order) values (:'m2', 'Mesa', 200000, 0, 1, 1);
update profiles set dni = '30111222' where id = :'c3';
set role authenticated;
select pg_temp.as_user(:'owner');
select set_sold_outside(:'m2', true, 'Vendida en mano');
select (create_benefit(:'ev', 'Mesa vendida en mano', 'entrada', 1, :'m2', 1))[1] as tk \gset
select pg_temp.as_user(:'c3');
select claim_benefit(:'tk') as link \gset
select redeem_benefit(:'link') as r \gset
reset role;
select pg_temp.check((select status = 'pagada' and pay_method = 'beneficio' from orders where id = (:'r'::jsonb->>'order_id')::uuid), 'la mesa vendida por fuera se entrega por Beneficios');
select pg_temp.check((select count(*) = 10 from tickets where order_id = (:'r'::jsonb->>'order_id')::uuid), 'QR para las 10 personas de la mesa');
select pg_temp.check((select sold = 1 from batches where ticket_type_id = :'m2'), 'la mesa queda vendida');
select pg_temp.check((select max(w.balance) = 180000 from tickets k join wallets w on w.id = k.wallet_id where k.order_id = (:'r'::jsonb->>'order_id')::uuid), 'con el consumo de la mesa');
\echo 'OK: mesas vendidas por fuera'
rollback;
\ir _viejas_cerrar.sql
