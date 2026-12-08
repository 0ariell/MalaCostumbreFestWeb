\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
\set bar '00000000-0000-0000-0000-000000000006'
\ir _viejas_abrir.sql
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '79. Reserva previa bloquea el consumo de saldo hasta rechazo confirmado'
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra 1', 0, gen_random_uuid()) on conflict do nothing; -- cada barman cobra desde su caja abierta
select pg_temp.check((select provolatile = 'v' from pg_proc
  where oid = 'public.refund_info(uuid,uuid,text)'::regprocedure),
  'la validación vuelve a leer tras esperar el bloqueo de la compra');
update events set status = 'en_venta', capacity = 3500 where id = :'ev';
update batches set quota = quota + 20 where id = 'b1000000-0000-0000-0000-000000000002';
select create_order_for(:'c1', :'ev',
  '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as o \gset
select pg_temp.check(confirm_mp_payment(:'o', '995301', 'approved',
  (select total from orders where id = :'o'), 'ARS') = 'aprobado', 'compra pagada');
select wallet_id as wallet from tickets where order_id = :'o' limit 1 \gset
select balance as before from wallets where id = :'wallet' \gset
select (reserve_order_refund(:'o', :'owner')->>'reservation_token') as token \gset
select pg_temp.check(:'token'::uuid is not null, 'se creó la reserva antes de MP');
select pg_temp.check(pg_temp.err(format('select reserve_order_refund(%L, %L)', :'o', :'owner'))
  like '%devolución en curso%', 'no hay dos devoluciones concurrentes');
select pg_temp.check(confirm_mp_payment(:'o', '995399', 'approved',
  (select total from orders where id = :'o'), 'ARS') = 'pago_duplicado',
  'cobro duplicado queda identificado');
select pg_temp.check((reserve_order_refund(:'o', :'owner', '995399')->>'reservation_token') is null,
  'el cobro duplicado no bloquea el valor de la compra');
select pg_temp.check(mark_order_refunded(:'o', :'owner', '995399') = 'devuelto'
  and exists (select 1 from order_refund_reservations where order_id = :'o'),
  'devolver el duplicado no libera la reserva principal');
set role authenticated;
select pg_temp.as_user(:'bar');
select pg_temp.check(pg_temp.err(format('select bar_charge_v2(%L, %L, %L, %L, %L, %L)',
  :'ev', :'wallet', '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  'efectivo', 'Barra reserva', 'a0000000-0000-0000-0000-000000000073'))
  like '%devolución en curso%', 'barra v2 no consume saldo reservado');
select pg_temp.check(pg_temp.err(format('select bar_charge(%L, %L, %L, %L, %L, %L)',
  :'ev', :'wallet', '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  'efectivo', 'Barra reserva', 'a0000000-0000-0000-0000-000000000074'))
  like '%devolución en curso%', 'barra anterior tampoco consume saldo');
reset role;
select pg_temp.check((select balance from wallets where id = :'wallet') = :'before'::int
  and not exists (select 1 from bar_sales where client_ref in
    ('a0000000-0000-0000-0000-000000000073', 'a0000000-0000-0000-0000-000000000074')),
  'los cobros rechazados revierten el débito provisional');
select pg_temp.check(not release_order_refund(:'o', '995301', gen_random_uuid()), 'otro token no libera');
select pg_temp.check(release_order_refund(:'o', '995301', :'token'), 'rechazo confirmado libera');
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_charge_v2(:'ev', :'wallet',
  '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  'efectivo', 'Barra reserva', 'a0000000-0000-0000-0000-000000000075');
reset role;
select pg_temp.check(pg_temp.err(format('select reserve_order_refund(%L, %L)', :'o', :'owner'))
  like '%liquidación ajustada o manual%', 'tras liberar se revalida el consumo');
set role authenticated;
select pg_temp.as_user(:'owner');
select bar_void_v2('a0000000-0000-0000-0000-000000000075', 'prueba');
reset role;
select (reserve_order_refund(:'o', :'owner')->>'reservation_token') as token2 \gset
select pg_temp.check(pg_temp.err(format('select void_order(%L, true)', :'o'))
  like '%devolución en curso%', 'anulación manual respeta reserva');
select pg_temp.check(mark_order_refunded(:'o', :'owner', '995301') = 'devuelto',
  'devolución completada finaliza la compra');
select pg_temp.check(not exists (select 1 from order_refund_reservations where order_id = :'o'),
  'marcado completo libera la reserva');

\echo '80. Reserva protege beneficios y webhook reconcilia la devolución'
select create_order_for(:'c1', :'ev',
  '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as perk_order \gset
select pg_temp.check(confirm_mp_payment(:'perk_order', '995302', 'approved',
  (select total from orders where id = :'perk_order'), 'ARS') = 'aprobado', 'compra con beneficio pagada');
insert into benefits (id, event_id, title, kind, product_id)
values ('f1000000-0000-0000-0000-000000000053', :'ev', 'Producto reservado', 'producto',
        'f0000000-0000-0000-0000-000000000001');
insert into benefit_links (id, benefit_id, event_id, order_id, claimed_by, redeemed_at)
values ('f2000000-0000-0000-0000-000000000053', 'f1000000-0000-0000-0000-000000000053',
        :'ev', :'perk_order', :'c1', now());
select (reserve_order_refund(:'perk_order', :'owner')->>'reservation_token') as perk_token \gset
set role authenticated;
select pg_temp.as_user(:'bar');
select pg_temp.check(pg_temp.err(format('select bar_charge_v2(%L, null, %L, %L, %L, %L, %L)',
  :'ev', '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  'efectivo', 'Barra reserva', 'a0000000-0000-0000-0000-000000000076',
  'f2000000-0000-0000-0000-000000000053'))
  like '%devolución en curso%', 'no usa el beneficio reservado');
reset role;
select pg_temp.check((select used_at is null from benefit_links where id = 'f2000000-0000-0000-0000-000000000053'),
  'beneficio rechazado sigue disponible');
select pg_temp.check(confirm_mp_payment(:'perk_order', '995302', 'refunded', 0, 'ARS') = 'devuelto',
  'webhook completa la devolución reservada');
select pg_temp.check(not exists (select 1 from order_refund_reservations where order_id = :'perk_order'),
  'webhook libera la reserva');
select pg_temp.check(not release_order_refund(:'perk_order', '995302', :'perk_token'),
  'rechazo tardío no revierte una devolución completada');

\echo '81. Cobro sin entradas emitidas conserva su devolución'
select create_order_for(:'c1', :'ev',
  '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as late \gset
update orders set reserved_until = now() - interval '1 minute' where id = :'late';
select expire_reservations();
update batches set quota = sold + reserved where id in
  (select batch_id from order_items where order_id = :'late');
select pg_temp.check(confirm_mp_payment(:'late', '995303', 'approved',
  (select total from orders where id = :'late'), 'ARS') = 'sin_cupo',
  'pago tardío queda sin entradas');
select pg_temp.check((reserve_order_refund(:'late', :'owner')->>'reservation_token') is null,
  'sin entradas no necesita bloquear barra');
select pg_temp.check(mark_order_refunded(:'late', :'owner', '995303') = 'devuelto',
  'pago sin entradas se devuelve');
\echo 'OK: reserva de devoluciones'
\ir _viejas_cerrar.sql
