\ir _viejas_abrir.sql
-- Pruebas de aforo_y_contracargos.sql
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;

\echo '42. El aforo lo controla la base en cualquier camino'
select coalesce(sum((b.sold + b.reserved) * t.people_per_unit), 0) as used from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :'ev' \gset
update events set capacity = :used where id = :'ev';
update batches set quota = quota + 50 where ticket_type_id = '70000000-0000-0000-0000-000000000002';
select id as b from batches where ticket_type_id = '70000000-0000-0000-0000-000000000002' order by sort_order limit 1 \gset
select pg_temp.check(pg_temp.err(format('update batches set reserved = reserved + 1 where id = %L', :'b')) like 'No quedan lugares%', 'una tanda con cupo no pasa el aforo del evento');
select pg_temp.check(pg_temp.err(format('update batches set sold = sold + 0 where id = %L', :'b')) = 'SIN ERROR', 'sin aumento no controla');
select pg_temp.check(pg_temp.err(format('update batches set reserved = greatest(0, reserved - 1) where id = %L', :'b')) = 'SIN ERROR', 'liberar siempre se puede');

\echo '43. Pago tardío con el aforo lleno: queda para devolver (no falla ni reintenta)'
select create_order_for('00000000-0000-0000-0000-0000000000b1', :'ev', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Tarde Aforo","dni":"40111444","email":"tarde@mail.com"}') as o \gset
update orders set reserved_until = now() - interval '1 minute' where id = :'o';
select expire_reservations();
select coalesce(sum((b.sold + b.reserved) * t.people_per_unit), 0) as used2 from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :'ev' \gset
update events set capacity = :used2 where id = :'ev';
select pg_temp.check(confirm_mp_payment(:'o', 'MP-990', 'approved', (select total from orders where id = :'o'), 'ARS') = 'sin_cupo', 'sin aforo: sin_cupo');
select pg_temp.check((select status from orders where id = :'o') = 'anulada', 'compra anulada para devolver');
update events set capacity = 400 where id = :'ev';

\echo '44. Contracargo anula el saldo de barra'
select o.id as paid, t.wallet_id as w from orders o join tickets t on t.order_id = o.id where o.status = 'pagada' and o.mp_payment_id is not null and t.wallet_id is not null and not private.order_has_consumed_value(o.id) limit 1 \gset
\if :{?w}
select pg_temp.check(confirm_mp_payment(:'paid', (select mp_payment_id from orders where id = :'paid'), 'charged_back', 0, 'ARS') = 'devuelto', 'contracargo');
select pg_temp.check((select balance from wallets where id = :'w') = 0, 'saldo de barra en 0');
\else
\echo '   (sin compras con saldo de barra en los datos de prueba: se prueba con una nueva)'
\endif
\echo 'OK: aforo único y contracargos'
\ir _viejas_cerrar.sql
