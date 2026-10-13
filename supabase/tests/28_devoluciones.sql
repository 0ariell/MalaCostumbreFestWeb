-- Pruebas de devoluciones.sql (usa los datos de 10 y 27)
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
\set owner 00000000-0000-0000-0000-000000000001
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated;

\echo '36. Devolver una compra pagada'
select id as paid from orders where mp_payment_id = 'MP-901' \gset
select pg_temp.check(pg_temp.err(format('select refund_info(%L, %L)', :'paid', '00000000-0000-0000-0000-000000000008')) like 'Solo un dueño%', 'solo un dueño devuelve');
set role authenticated;
select pg_temp.as_user(:'owner');

select pg_temp.check(pg_temp.err(format('select refund_info(%L, %L)', :'paid', :'owner')) like '%permission denied%', 'el navegador no puede llamarla');
select pg_temp.check(pg_temp.err(format('select mark_order_refunded(%L, %L, %L)', :'paid', :'owner', 'MP-901')) like '%permission denied%', 'ni anular por su cuenta');
reset role;
select pg_temp.check(refund_info(:'paid', :'owner')->>'payment_id' = 'MP-901', 'devuelve el pago de la compra');
update tickets set status = 'usada' where id = (select id from tickets where order_id = :'paid' limit 1);
select pg_temp.check(pg_temp.err(format('select refund_info(%L, %L)', :'paid', :'owner')) like 'Una de las entradas ya ingresó%', 'no se devuelve si alguien ya entró');
update tickets set status = 'valida' where order_id = :'paid';
select sum(quantity) as qty, min(batch_id::text) as batch from order_items where order_id = :'paid' \gset
select sold as sold_before from batches where id = :'batch' \gset
select pg_temp.check(mark_order_refunded(:'paid', :'owner', 'MP-901') = 'devuelto', 'marca devuelta');
select pg_temp.check((select status from orders where id = :'paid') = 'reembolsada', 'compra reembolsada');
select pg_temp.check(not exists (select 1 from tickets where order_id = :'paid' and status <> 'anulada'), 'entradas anuladas');
select pg_temp.check((select sold from batches where id = :'batch') = :sold_before - :qty, 'cupo liberado');
select pg_temp.check((select actor_id from audit_log where action = 'pago.devuelto' and entity_id = :'paid') = :'owner', 'queda quién la devolvió');
select pg_temp.check(pg_temp.err(format('select refund_info(%L, %L)', :'paid', :'owner')) like 'Este pago ya fue devuelto%', 'no se devuelve dos veces');

\echo '37. Pago que entró sin entrada: aparece para devolver hasta que se devuelve'
select create_order_for('00000000-0000-0000-0000-0000000000b1', :ev, '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Tardío Pérez","dni":"40111333","email":"tardio@mail.com"}') as late \gset
update orders set reserved_until = now() - interval '1 minute' where id = :'late';
select expire_reservations();
update batches set quota = sold + reserved where ticket_type_id = '70000000-0000-0000-0000-000000000002';
select pg_temp.check(confirm_mp_payment(:'late', 'MP-950', 'approved', (select total from orders where id = :'late'), 'ARS') = 'sin_cupo', 'pago tardío sin cupo');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check((select count(*) from refunds_pending(:ev) where payment_id = 'MP-950') = 1, 'el dueño lo ve en pagos para devolver');
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check((select count(*) from refunds_pending(:ev)) = 0, 'otro usuario no ve nada');
reset role;
select pg_temp.check(refund_info(:'late', :'owner')->>'payment_id' = 'MP-950', 'se puede devolver');
select pg_temp.check(mark_order_refunded(:'late', :'owner', 'MP-950') = 'devuelto', 'devuelto');
select pg_temp.check((select status from orders where id = :'late') = 'anulada', 'la compra sigue anulada (no tenía entradas)');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check((select count(*) from refunds_pending(:ev) where payment_id = 'MP-950') = 0, 'ya no figura para devolver');
reset role;
\echo 'OK: devoluciones'
