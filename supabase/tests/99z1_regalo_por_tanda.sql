-- Regalar una tanda puntual (sin consumo, aunque no esté a la venta).
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;

\echo 'Regalo por tanda'
update profiles set dni = '30100100' where id = :'c1';
-- Con la fiesta terminada no se regala nada (decisión 024): la fecha de la base de pruebas ya pasó.
select status as antes, starts_at as antes_dia, coalesce(ends_at::text, '') as antes_fin from events where id = :'ev' \gset
update events set starts_at = now() + interval '30 days', ends_at = null, status = 'en_venta' where id = :'ev';
select ticket_type_id as tt from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = :'ev' and t.archived_at is null order by t.sort_order limit 1 \gset
-- Tanda "PASS" cerrada todavía (abre mañana), sin consumo.
insert into batches (ticket_type_id, name, sort_order, price, service_fee, quota, sold, reserved, bar_credit, opens_at)
values (:'tt', 'PASS prueba', 999, 10000, 0, 5, 0, 0, 0, now() + interval '1 day') returning id as bt \gset
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select create_benefit_v2(%L, %L, %L, 1, p_ticket_type => %L, p_batch => %L)', :'ev', 'Mal', 'entrada', '71000000-0000-0000-0000-000000000003', :'bt')) like 'Esa tanda no es%', 'la tanda tiene que ser de esa entrada');
select (create_benefit_v2(:'ev', 'Premio sin consumo', 'entrada', 1, p_ticket_type => :'tt', p_quantity => 1, p_batch => :'bt'))[1] as tk \gset
select pg_temp.as_user(:'c1');
select claim_benefit(:'tk') as link \gset
select redeem_benefit(:'link') as r \gset
reset role;
select pg_temp.check((select batch_id = :'bt' from order_items where order_id = (:'r'::jsonb->>'order_id')::uuid), 'usa la tanda elegida aunque no esté a la venta');
select pg_temp.check((select sold = 1 and reserved = 0 from batches where id = :'bt'), 'descuenta el lugar de esa tanda');
select pg_temp.check(not exists (select 1 from tickets t join wallets w on w.id = t.wallet_id where t.order_id = (:'r'::jsonb->>'order_id')::uuid and w.balance > 0), 'sin consumo');
update events set status = :'antes', starts_at = :'antes_dia', ends_at = nullif(:'antes_fin', '')::timestamptz where id = :'ev';
\echo 'OK: regalo por tanda'
