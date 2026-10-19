\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
\set bar '00000000-0000-0000-0000-000000000006'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '76. Consumo vigente exige liquidación ajustada'
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra 1', 0, gen_random_uuid()) on conflict do nothing; -- cada barman cobra desde su caja abierta
update events set status = 'en_venta', capacity = 3000 where id = :'ev';
update batches set quota = quota + 20 where id = 'b1000000-0000-0000-0000-000000000002';
select create_order_for(:'c1', :'ev',
  '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as consumed \gset
select pg_temp.check(confirm_mp_payment(:'consumed', '995201', 'approved',
  (select total from orders where id = :'consumed'), 'ARS') = 'aprobado', 'pago con saldo aprobado');
select wallet_id as wallet from tickets where order_id = :'consumed' limit 1 \gset
select pg_temp.check(:'wallet'::uuid is not null, 'la entrada tiene saldo');
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_charge_v2(:'ev', :'wallet',
  '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  'efectivo', 'Barra devolución', 'a0000000-0000-0000-0000-000000000062');
reset role;
select pg_temp.check(pg_temp.err(format('select refund_info(%L, %L)', :'consumed', :'owner'))
  like '%liquidación ajustada o manual%', 'bloquea devolver saldo consumido');
select pg_temp.check(pg_temp.err(format('select mark_order_refunded(%L, %L, %L)', :'consumed', :'owner', '995201'))
  like '%liquidación ajustada o manual%', 'bloquea marcado directo tras devolución');
select pg_temp.check(confirm_mp_payment(:'consumed', '995201', 'charged_back', 0, 'ARS') = 'requiere_ajuste_manual',
  'contracargo externo se registra para ajuste');
select pg_temp.check((select status = 'pagada' from orders where id = :'consumed')
  and (select status = 'valida' from tickets where order_id = :'consumed' limit 1)
  and (select status = 'charged_back' from payment_attempts where provider_payment_id = '995201'),
  'no anula la compra, pero registra el contracargo');
select pg_temp.check(confirm_mp_payment(:'consumed', '995203', 'approved',
  (select total from orders where id = :'consumed'), 'ARS') = 'pago_duplicado',
  'un segundo cobro queda separado');
select pg_temp.check(refund_info(:'consumed', :'owner', '995203')->>'payment_id' = '995203',
  'el cobro duplicado conserva la devolución total');
select pg_temp.check(confirm_mp_payment(:'consumed', '995203', 'refunded', 0, 'ARS') = 'devuelto',
  'devolver el cobro duplicado no afecta las entradas');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select void_order(%L, true)', :'consumed'))
  like '%liquidación ajustada o manual%', 'bloquea anulación como ya reembolsada');
select pg_temp.check(pg_temp.err(format('select void_order(%L, false)', :'consumed'))
  like '%liquidación ajustada o manual%', 'bloquea anulación sin reembolso');
select bar_void_v2('a0000000-0000-0000-0000-000000000062', 'prueba');
reset role;
select pg_temp.check(not private.order_has_consumed_value(:'consumed'), 'deshacer venta retira el bloqueo');
select pg_temp.check(mark_order_refunded(:'consumed', :'owner', '995201') = 'devuelto',
  'después de deshacer la venta permite cerrar la devolución');
select pg_temp.check((select status = 'reembolsada' from orders where id = :'consumed'),
  'compra sin consumo vigente queda reembolsada');

\echo '77. Beneficio usado ligado a la compra'
select create_order_for(:'c1', :'ev',
  '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}') as perk_order \gset
select pg_temp.check(confirm_mp_payment(:'perk_order', '995202', 'approved',
  (select total from orders where id = :'perk_order'), 'ARS') = 'aprobado', 'segunda compra aprobada');
insert into benefits (id, event_id, title, kind, product_id)
values ('f1000000-0000-0000-0000-000000000052', :'ev', 'Producto ligado', 'producto',
        'f0000000-0000-0000-0000-000000000001');
insert into benefit_links (id, benefit_id, event_id, order_id, claimed_by, redeemed_at)
values ('f2000000-0000-0000-0000-000000000052', 'f1000000-0000-0000-0000-000000000052',
        :'ev', :'perk_order', :'c1', now());
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_charge_v2(:'ev', null,
  '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  'efectivo', 'Barra devolución', 'a0000000-0000-0000-0000-000000000063',
  'f2000000-0000-0000-0000-000000000052');
reset role;
select pg_temp.check(pg_temp.err(format('select refund_info(%L, %L)', :'perk_order', :'owner'))
  like '%liquidación ajustada o manual%', 'bloquea beneficio ya usado');
select pg_temp.check(confirm_mp_payment(:'perk_order', '995202', 'refunded', 0, 'ARS') = 'requiere_ajuste_manual',
  'aviso externo no anula beneficio usado');
set role authenticated;
select pg_temp.as_user(:'owner');
select bar_void_v2('a0000000-0000-0000-0000-000000000063', 'prueba');
reset role;
select pg_temp.check(mark_order_refunded(:'perk_order', :'owner', '995202') = 'devuelto',
  'beneficio de venta deshecha permite reconciliar la devolución');
set role authenticated;
select pg_temp.as_user(:'owner');
reset role;

\echo 'OK: devoluciones con consumo'
