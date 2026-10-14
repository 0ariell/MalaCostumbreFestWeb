-- Un segundo pago no queda invisible y su devolución no anula la compra original.
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
\set owner 00000000-0000-0000-0000-000000000001
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
grant all on all tables in schema pg_temp to authenticated;

\echo '62. Cada cobro conserva su identidad'
update events set status = 'en_venta', capacity = 400 where id = :ev;
select create_order_for(:'owner', :ev,
  '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]',
  '{"name":"Pago Doble","dni":"40111999","email":"doble@mail.com"}') as doble \gset
select total as doble_total from orders where id = :'doble' \gset
select pg_temp.check(confirm_mp_payment(:'doble', '990001', 'approved', :doble_total, 'ARS') = 'aprobado', 'el primer pago emite');
select pg_temp.check(confirm_mp_payment(:'doble', '990002', 'approved', :doble_total, 'ARS') = 'pago_duplicado', 'el segundo pago se identifica como duplicado');
select pg_temp.check((select count(*) from payment_attempts where order_id = :'doble' and status = 'approved') = 2, 'los dos cobros quedan registrados');
select pg_temp.check((select count(*) from tickets where order_id = :'doble' and status = 'valida') > 0, 'las entradas del primer pago siguen válidas');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check((select count(*) from refunds_pending(:ev) where order_id = :'doble' and payment_id = '990002') = 1, 'el segundo cobro aparece para devolver');
reset role;

select pg_temp.check(confirm_mp_payment(:'doble', '990002', 'refunded', 0, 'ARS') = 'devuelto', 'se registra la devolución del duplicado');
select pg_temp.check((select status from orders where id = :'doble') = 'pagada', 'devolver el duplicado no cambia la compra');
select pg_temp.check((select count(*) from tickets where order_id = :'doble' and status = 'valida') > 0, 'devolver el duplicado no anula entradas');
select pg_temp.check((select status from payment_attempts where provider_payment_id = '990002') = 'refunded', 'solo el duplicado queda devuelto');

select pg_temp.check(confirm_mp_payment(:'doble', '990001', 'refunded', 0, 'ARS') = 'devuelto', 'se registra la devolución principal');
select pg_temp.check((select status from orders where id = :'doble') = 'reembolsada', 'solo devolver el pago principal cambia la compra');
select pg_temp.check(not exists (select 1 from tickets where order_id = :'doble' and status = 'valida'), 'la devolución principal anula las entradas');
\echo 'OK: identidad e idempotencia de pagos'
