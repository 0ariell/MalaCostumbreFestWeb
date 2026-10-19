-- "Máximo por persona": un solo número por entrada, por compra y sumando compras del mismo DNI.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
begin;
update events set status = 'en_venta', capacity = 100000, starts_at = now() + interval '30 days', settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = :'ev';
insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
  values (:'ev','Test max persona','general','',1,0,3,'comun',true,true) returning id as t \gset
insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values (:'t','Test',10000,0,50,1);
select create_order_for('00000000-0000-0000-0000-0000000000b1', :'ev', format('[{"ticket_type_id":"%s","quantity":2}]', :'t')::jsonb, '{"name":"Max Uno","dni":"40777001","email":"max1@mail.com"}') as o1 \gset
select confirm_payment(:'o1', 'MAX-1', true);
select pg_temp.check(pg_temp.err(format($q$select create_order_for('00000000-0000-0000-0000-0000000000b1', %L, %L::jsonb, '{"name":"Max Uno","dni":"40777001","email":"max1@mail.com"}')$q$, :'ev', format('[{"ticket_type_id":"%s","quantity":2}]', :'t'))) like 'El máximo por persona%', 'la segunda compra del mismo DNI pasa el máximo');
select create_order_for('00000000-0000-0000-0000-0000000000b1', :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'t')::jsonb, '{"name":"Max Uno","dni":"40777001","email":"max1@mail.com"}') as o2 \gset
select confirm_payment(:'o2', 'MAX-2', true);
select pg_temp.check(pg_temp.err(format($q$select create_order_for('00000000-0000-0000-0000-0000000000b1', %L, %L::jsonb, '{"name":"Max Uno","dni":"40777001","email":"max1@mail.com"}')$q$, :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'t'))) like 'El máximo por persona%', 'con 3 ya no puede comprar más');
select pg_temp.check(pg_temp.err(format($q$select create_order_for('00000000-0000-0000-0000-0000000000e2', %L, %L::jsonb, '{"name":"Max Dos","dni":"40777002","email":"max2@mail.com"}')$q$, :'ev', format('[{"ticket_type_id":"%s","quantity":4}]', :'t'))) like 'Podés comprar hasta 3%', 'por compra también vale el máximo: ' || pg_temp.err(format($q$select create_order_for('00000000-0000-0000-0000-0000000000e2', %L, %L::jsonb, '{"name":"Max Dos","dni":"40777002","email":"max2@mail.com"}')$q$, :'ev', format('[{"ticket_type_id":"%s","quantity":4}]', :'t'))));
select create_order_for('00000000-0000-0000-0000-0000000000e2', :'ev', format('[{"ticket_type_id":"%s","quantity":3}]', :'t')::jsonb, '{"name":"Max Dos","dni":"40777002","email":"max2@mail.com"}');
rollback;
\echo 'OK: máximo por persona unificado'
