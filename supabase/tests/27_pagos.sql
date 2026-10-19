-- Pruebas de *_pagos_mercadopago.sql (usa los datos de 10 y siguientes)
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
\echo '32. Compra online: todo lo que el navegador NO puede trucar'
-- Solo laboratorio: se habilita create_order a "authenticated" para probar sus reglas con cada usuario.
-- En producción la llama únicamente la función crear-pago (service_role), con p_user verificado.
grant execute on function create_order(uuid, jsonb, jsonb, text, text) to authenticated;
update events set status = 'en_venta', capacity = 400 where id = :ev;
-- Comprador nuevo, sin compras previas
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b1', 'comprador@mail.com');
grant all on all tables in schema pg_temp to authenticated;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":-2}]', '{"name":"Ana Pérez","dni":"40111222","email":"ana@mail.com"}')$q$) like 'Cantidad inválida%', 'cantidad negativa');
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1.5}]', '{"name":"Ana Pérez","dni":"40111222","email":"ana@mail.com"}')$q$) like 'Cantidad inválida%', 'cantidad con decimales');
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[]', '{"name":"Ana Pérez","dni":"40111222","email":"ana@mail.com"}')$q$) like 'Elegí al menos%', 'sin entradas');
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Ana Pérez","dni":"12","email":"ana@mail.com"}')$q$) like 'Revisá el DNI%', 'DNI inválido');
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":6},{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":6}]', '{"name":"Ana Pérez","dni":"40111222","email":"ana@mail.com"}')$q$) like 'Podés comprar hasta%', 'repetir el tipo para saltear el máximo');
select create_order(:ev, '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":2}]', '{"name":"Ana Pérez","dni":"40.111.222","email":"Ana@Mail.com"}', 'rrppa') as o1 \gset
reset role;
select pg_temp.check((select buyer_dni = '40111222' and buyer_email = 'ana@mail.com' and status = 'pendiente' and promoter_id = '00000000-0000-0000-0000-000000000003' from orders where id = :'o1'), 'orden válida, datos normalizados y atribuida a la pública');
select pg_temp.check((select total from orders where id = :'o1') = (select 2 * (price + service_fee) from batches b join order_items i on i.batch_id = b.id where i.order_id = :'o1'), 'el total sale de los precios de la base');

\echo '33. Aforo y acaparamiento'
update events set capacity = (select coalesce(sum((b.sold + b.reserved) * t.people_per_unit), 0) + 1 from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :ev) where id = :ev;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":2}]', '{"name":"Ana Pérez","dni":"40111222","email":"ana@mail.com"}')$q$) like 'No quedan lugares%', 'no se pasa del aforo');
reset role;
update events set capacity = 400 where id = :ev;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select create_order(:ev, '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Ana Pérez","dni":"40111222","email":"ana@mail.com"}') as o2 \gset
select create_order(:ev, '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Ana Pérez","dni":"40111222","email":"ana@mail.com"}') as o3 \gset
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Ana Pérez","dni":"40111222","email":"ana@mail.com"}')$q$) like 'Ya tenés compras sin terminar%', 'máximo 3 compras pendientes');
reset role;

\echo '34. Borrador: solo el equipo compra (compra de prueba)'
update events set status = 'borrador' where id = :ev;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Otro Cliente","dni":"40000008","email":"otro@mail.com"}')$q$) like 'La venta no está abierta%', 'el público no compra en borrador');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Owner Prueba","dni":"40000001","email":"owner@mail.com"}')$q$) as owner_err \gset
select pg_temp.check(:'owner_err' = 'SIN ERROR', 'el dueño puede hacer la compra de prueba');
reset role;
update events set status = 'en_venta' where id = :ev;

\echo '35. Aviso de Mercado Pago: monto, idempotencia, devolución y pago tardío'
set role authenticated;
select pg_temp.check(pg_temp.err($q$select confirm_mp_payment(gen_random_uuid(), '1', 'approved', 1, 'ARS')$q$) like '%permission denied%', 'el navegador no puede confirmar pagos');
reset role;
select pg_temp.check(confirm_mp_payment(:'o1', 'MP-900', 'approved', 1, 'ARS') = 'monto_distinto', 'monto distinto: no emite');
select pg_temp.check((select status from orders where id = :'o1') = 'pendiente', 'sigue pendiente');
select pg_temp.check(confirm_mp_payment(:'o1', 'MP-900', 'approved', (select total from orders where id = :'o1'), 'ARS') = 'aprobado', 'monto correcto: aprueba');
select pg_temp.check(confirm_mp_payment(:'o1', 'MP-900', 'approved', (select total from orders where id = :'o1'), 'ARS') = 'repetido', 'aviso repetido: no duplica');
select pg_temp.check((select count(*) from tickets where order_id = :'o1') = 2, 'emitió 2 entradas (no 4)');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from my_ticket_secrets()) = 2, 'el comprador obtiene la clave de sus 2 entradas');
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(not exists (select 1 from my_ticket_secrets() s join tickets t on t.id = s.ticket_id where t.order_id = :'o1'), 'otro usuario no obtiene claves ajenas');
reset role;
select sold as sold_before from batches where id = (select batch_id from order_items where order_id = :'o1') \gset
select pg_temp.check(confirm_mp_payment(:'o1', 'MP-900', 'refunded', 0, 'ARS') = 'devuelto', 'devolución');
select pg_temp.check((select count(*) from tickets where order_id = :'o1' and status = 'anulada') = 2, 'la devolución anula las entradas');
select pg_temp.check((select sold from batches where id = (select batch_id from order_items where order_id = :'o1')) = :sold_before - 2, 'y libera el cupo');
-- Pago tardío: la reserva venció pero hay cupo → se emite igual
update orders set reserved_until = now() - interval '1 minute' where id = :'o2';
select expire_reservations();
select pg_temp.check((select status from orders where id = :'o2') = 'expirada', 'la reserva vencida se libera');
select pg_temp.check(confirm_mp_payment(:'o2', 'MP-901', 'approved', (select total from orders where id = :'o2'), 'ARS') = 'aprobado', 'pago tardío con cupo: se emite');
-- Un rechazo es un intento: la reserva sigue hasta vencer
select pg_temp.check(confirm_mp_payment(:'o3', 'MP-902', 'rejected', 0, 'ARS') = 'rechazado', 'rechazado');
select pg_temp.check((select status from orders where id = :'o3') = 'pendiente', 'el rechazo no libera la reserva');
revoke execute on function create_order(uuid, jsonb, jsonb, text, text) from authenticated;
set role authenticated;
select pg_temp.check(pg_temp.err($q$select create_order('e0000000-0000-0000-0000-000000000001', '[]', '{}')$q$) like '%permission denied%', 'el navegador no puede crear órdenes directamente');
select pg_temp.check(pg_temp.err($q$select create_order_for(gen_random_uuid(), 'e0000000-0000-0000-0000-000000000001', '[]', '{}')$q$) like '%permission denied%', 'ni con la función del servidor');
reset role;
\echo 'OK: compra online blindada y confirmación de Mercado Pago'
