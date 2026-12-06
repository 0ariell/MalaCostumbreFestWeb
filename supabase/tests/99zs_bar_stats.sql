\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set cli '00000000-0000-0000-0000-000000000007'
\set tt '70000000-0000-0000-0000-000000000001'
\set bt 'b0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlstate; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Barra: crédito y vendidos en la base (06/12, F5.4)'

begin;
create or replace function pg_temp.st(who uuid) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claim.sub', who::text, true);
  set local role authenticated;
  select public.bar_stats('e0000000-0000-0000-0000-000000000001') into v;
  reset role;
  return v;
end $$;

select pg_temp.st(:'owner') as s0 \gset
insert into orders (id, event_id, status, subtotal, total, buyer_name, buyer_dni, buyer_email, pay_method, paid_at, buyer_id, created_by, channel, balance_paid) values
  ('ad000000-0000-4000-8000-000000000001', :'ev', 'pagada', 1000, 1000, 'Bsx Uno', '30940001', 'bsx@example.test', 'mp', now(), :'cli', :'cli', 'online', 0);
insert into wallets (id, event_id, label, initial, balance) values
  ('ad100000-0000-4000-8000-000000000001', :'ev', 'viva', 5000, 3200),
  ('ad100000-0000-4000-8000-000000000002', :'ev', 'anulada', 4000, 0);
insert into tickets (id, order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, status, wallet_id) values
  ('ad200000-0000-4000-8000-000000000001', 'ad000000-0000-4000-8000-000000000001', :'ev', :'tt', :'bt', :'cli', 'Bsx Viva', '30940011', 'valida', 'ad100000-0000-4000-8000-000000000001'),
  ('ad200000-0000-4000-8000-000000000002', 'ad000000-0000-4000-8000-000000000001', :'ev', :'tt', :'bt', :'cli', 'Bsx Anulada', '30940012', 'anulada', 'ad100000-0000-4000-8000-000000000002');
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'owner', 'bsx', 0, gen_random_uuid()) on conflict do nothing;
insert into bar_sales (event_id, station, items, total, by, voided_at) values
  (:'ev', 'bsx', '[{"product_id":"ad300000-0000-4000-8000-000000000001","quantity":2,"unit_price":900}]', 1800, :'owner', null),
  (:'ev', 'bsx', '[{"product_id":"ad300000-0000-4000-8000-000000000001","quantity":1,"unit_price":900},{"product_id":"ad300000-0000-4000-8000-000000000002","quantity":3,"unit_price":100}]', 1200, :'owner', null),
  (:'ev', 'bsx', '[{"product_id":"ad300000-0000-4000-8000-000000000001","quantity":5,"unit_price":900}]', 4500, :'owner', now());
select pg_temp.st(:'owner') as s1 \gset
select pg_temp.check((:'s1'::jsonb->>'wallets')::int - (:'s0'::jsonb->>'wallets')::int = 1, 'billeteras: solo la vigente');
select pg_temp.check((:'s1'::jsonb->>'sold')::bigint - (:'s0'::jsonb->>'sold')::bigint = 5000, 'vendido: crédito inicial de las vigentes');
select pg_temp.check((:'s1'::jsonb->>'used')::bigint - (:'s0'::jsonb->>'used')::bigint = 1800, 'consumido: inicial menos saldo');
select pg_temp.check((:'s1'::jsonb #>> '{units,ad300000-0000-4000-8000-000000000001}')::int = 3, 'unidades: sin las ventas anuladas');
select pg_temp.check((:'s1'::jsonb #>> '{units,ad300000-0000-4000-8000-000000000002}')::int = 3, 'unidades: varios productos por venta');
-- El cliente no ve las ventas de barra ajenas (RLS).
select pg_temp.check(pg_temp.st(:'cli') #> '{units,ad300000-0000-4000-8000-000000000001}' is null, 'cliente: sin ventas ajenas');
set role anon;
select pg_temp.check(pg_temp.err(format('select public.bar_stats(%L)', :'ev')) = '42501', 'anónimo: no');
reset role;
rollback;
