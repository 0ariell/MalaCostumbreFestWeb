\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
\set c2 '00000000-0000-0000-0000-0000000000e2'
\set owner '00000000-0000-0000-0000-000000000001'
\set tt '71000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean,msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALLÓ: %',msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub',p::text,false) $$;

\echo 'Anular ventas: pagada con y sin devolución, pendiente, ya ingresada y permisos'
update events set starts_at=now()+interval '30 days',capacity=2000,status='en_venta' where id=:'ev';
update batches set quota=quota+20 where ticket_type_id=:'tt' and not free;

-- Pagada, sin devolución
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":2}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as o1 \gset
select confirm_payment(:'o1','VOID-1',true);
select sum(sold) as before from batches where ticket_type_id=:'tt' \gset
set role authenticated;
select pg_temp.as_user(:'c2');
select pg_temp.check(pg_temp.err(format('select void_order(%L)',:'o1')) like 'Solo un dueño%','solo un dueño anula');
select pg_temp.as_user(:'owner');
select pg_temp.check(void_order(:'o1', false, 'prueba')='anulada','pagada sin devolución queda anulada');
reset role;
select pg_temp.check((select bool_and(status='anulada') from tickets where order_id=:'o1'),'las entradas dejan de valer');
select pg_temp.check((select sum(sold) from batches where ticket_type_id=:'tt')=:'before'::int-2,'se libera el cupo');
select pg_temp.check(exists(select 1 from audit_log where action='venta.anulada' and entity_id=:'o1' and detail->>'nota'='prueba'),'queda en el historial');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select void_order(%L)',:'o1')) like 'Esta compra ya está anulada%','no se anula dos veces');

-- Pagada, con devolución a mano
reset role;
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as o2 \gset
select confirm_payment(:'o2','VOID-2',true);
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(void_order(:'o2', true)='reembolsada','con devolución queda reembolsada');

-- Pendiente: se cancela y libera la reserva
reset role;
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as o3 \gset
select sum(reserved) as res from batches where ticket_type_id=:'tt' \gset
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(void_order(:'o3')='anulada','pendiente queda anulada');
reset role;
select pg_temp.check((select sum(reserved) from batches where ticket_type_id=:'tt')=:'res'::int-1,'se libera la reserva');

-- Si alguien ya entró, no se anula
select create_order_for(:'c1',:'ev','[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]','{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as o4 \gset
select confirm_payment(:'o4','VOID-4',true);
update tickets set status='usada' where order_id=:'o4';
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select void_order(%L)',:'o4')) like 'Alguien ya entró%','con ingreso no se anula');
reset role;
\echo 'OK: anular ventas'
