\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
\set tt '70000000-0000-0000-0000-000000000001'
\set bt 'b0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlstate; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Resumen de Inicio calculado en la base (05/12, F5.3)'

begin;
-- Comisión fija para comparar contra un número conocido.
update events set settings = settings || '{"mp_fee_pct": 10}' where id = :'ev';
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select public.owner_dashboard(:'ev') as d0 \gset
reset role;

-- Compras conocidas: MP pagada (con pública), transferencia con saldo en efectivo, gratis, pendiente (no cuenta).
insert into orders (id, event_id, status, subtotal, total, buyer_name, buyer_dni, buyer_email, pay_method, paid_at, buyer_id, created_by, channel, promoter_id, balance_paid, balance_pay_method) values
  ('ad000000-0000-4000-8000-000000000001', :'ev', 'pagada', 5000, 5000, 'MP', '30900001', 'a@example.test', 'mp', now(), :'owner', :'owner', 'online', :'org', 0, null),
  ('ad000000-0000-4000-8000-000000000002', :'ev', 'pagada', 3000, 3000, 'Transf', '30900002', 'b@example.test', 'transferencia', now(), :'owner', :'owner', 'online', null, 2000, 'efectivo'),
  ('ad000000-0000-4000-8000-000000000003', :'ev', 'pagada', 0, 0, 'Gratis', '30900003', 'c@example.test', 'gratis', now(), :'owner', :'owner', 'online', null, 0, null),
  ('ad000000-0000-4000-8000-000000000005', :'ev', 'pagada', 1000, 1000, 'MPSaldo', '30900005', 'e@example.test', 'mp', now(), :'owner', :'owner', 'online', null, 700, 'transferencia'),
  ('ad000000-0000-4000-8000-000000000006', :'ev', 'pagada', 0, 0, 'CeroMP', '30900006', 'f@example.test', 'mp', now(), :'owner', :'owner', 'online', null, 0, null),
  ('ad000000-0000-4000-8000-000000000004', :'ev', 'pendiente', 9999, 9999, 'Pend', '30900004', 'd@example.test', 'mp', null, :'owner', :'owner', 'online', null, 0, null);
insert into wallets (id, event_id, label, initial, balance) values
  ('ad100000-0000-4000-8000-000000000001', :'ev', 'viva', 4000, 1500),
  ('ad100000-0000-4000-8000-000000000002', :'ev', 'de anulada', 7000, 7000);
insert into tickets (order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, holder_email, status, promoter_id, wallet_id) values
  ('ad000000-0000-4000-8000-000000000001', :'ev', :'tt', :'bt', :'owner', 'Uno', '30900011', 'u1@example.test', 'usada', :'org', 'ad100000-0000-4000-8000-000000000001'),
  ('ad000000-0000-4000-8000-000000000001', :'ev', :'tt', :'bt', :'owner', 'Dos', '30900012', 'u2@example.test', 'valida', :'org', null),
  ('ad000000-0000-4000-8000-000000000002', :'ev', :'tt', :'bt', :'owner', 'Tres', '30900013', 'u3@example.test', 'anulada', null, 'ad100000-0000-4000-8000-000000000002');
-- Una venta por fuera por tipo de entrada: dos tipos que todavía no tengan.
select (array_agg(id order by sort_order, id))[1] as t1, (array_agg(id order by sort_order, id))[2] as t2, (array_agg(id order by sort_order, id))[3] as t3
  from ticket_types where event_id = :'ev' and id not in (select ticket_type_id from outside_sales) \gset
insert into outside_sales (event_id, ticket_type_id, amount, pay_method, recorded_by) values
  (:'ev', :'t1', 1000, 'transferencia', :'owner'),
  (:'ev', :'t2', 500, 'otro', :'owner'),
  (:'ev', :'t3', 300, 'efectivo', :'owner');

set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select public.owner_dashboard(:'ev') as d1 \gset
reset role;

create temp table d as select :'d0'::jsonb as a, :'d1'::jsonb as b;
create or replace function pg_temp.delta(k text) returns numeric language sql as $$ select (b->>k)::numeric - (a->>k)::numeric from d $$;
select pg_temp.check(pg_temp.delta('gross') = 5000 + 3000 + 2000 + 0 + 1000 + 700 + 0 + 1800, 'recaudado: pagadas + saldo + por fuera (sin pendiente)');
select pg_temp.check(pg_temp.delta('mp') = 5000 + 1000, 'MP: las pagadas por MP con cobro (no la de total 0)');
select pg_temp.check(pg_temp.delta('transfer') = 3000 + 700 + 1000, 'transferencia: compra + saldo por transferencia + por fuera');
select pg_temp.check(pg_temp.delta('cash') = 2000 + 300, 'efectivo: saldo en efectivo + por fuera');
select pg_temp.check(pg_temp.delta('other') = 500, 'otro: por fuera');
select pg_temp.check(pg_temp.delta('outsideGross') = 1800, 'por fuera');
select pg_temp.check(pg_temp.delta('people') = 2, 'vendidas: sin la anulada');
select pg_temp.check(pg_temp.delta('inside') = 1, 'adentro: solo la usada');
select pg_temp.check(pg_temp.delta('barCreditSold') = 4000, 'saldo de barra: sin la billetera de la anulada');
select pg_temp.check(pg_temp.delta('barCreditUsed') = 2500, 'saldo consumido');
select pg_temp.check((select (b->>'mpFees')::numeric = round((b->>'mp')::numeric / 10) and (b->>'mp')::numeric >= 6000 from d), 'comisión: 10 % de lo cobrado por MP');
create or replace function pg_temp.prom(j jsonb, k text) returns numeric language sql as $$
  select coalesce((select (r->>k)::numeric from jsonb_array_elements(j->'byPromoter') r where r->>'userId' = '00000000-0000-0000-0000-000000000002'), 0) $$;
select pg_temp.check((select pg_temp.prom(b, 'people') - pg_temp.prom(a, 'people') = 2 and pg_temp.prom(b, 'checkedIn') - pg_temp.prom(a, 'checkedIn') = 1
  and pg_temp.prom(b, 'revenue') - pg_temp.prom(a, 'revenue') = 5000 from d), 'por pública: +2 entradas, +1 adentro, +$5000');
select pg_temp.check((select coalesce(sum((h->>'people')::int), 0) from d, jsonb_array_elements(b->'hourly') h)
  - (select coalesce(sum((h->>'people')::int), 0) from d, jsonb_array_elements(a->'hourly') h) = 2, 'ritmo por hora: las 2 entradas pagadas recién');

-- Permisos: no dueño (organizador) y anónimo, no.
set role authenticated;
select set_config('request.jwt.claim.sub', :'org', true);
select pg_temp.check(pg_temp.err(format('select public.owner_dashboard(%L)', :'ev')) = '42501', 'un organizador no ve el resumen');
reset role;
-- Dueño de OTRA fecha: tampoco.
select id as other from events where id <> :'ev' order by id limit 1 \gset
insert into event_roles (event_id, user_id, role, active) values (:'other', :'org', 'owner', true) on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub', :'org', true);
select pg_temp.check(pg_temp.err(format('select public.owner_dashboard(%L)', :'ev')) = '42501', 'dueño de otra fecha no ve esta');
select pg_temp.check(pg_temp.err(format('select public.owner_dashboard(%L)', :'other')) = 'SIN ERROR', 'pero sí la suya');
reset role;
set role anon;
select pg_temp.check(pg_temp.err(format('select public.owner_dashboard(%L)', :'ev')) = '42501', 'anónimo no puede llamarla');
reset role;
rollback;
