\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set bar '00000000-0000-0000-0000-000000000006'
\ir _viejas_abrir.sql
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'NO ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '75. Station cash periods and delayed offline upload'
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra 1', 0, gen_random_uuid()) on conflict do nothing; -- cada barman cobra desde su caja abierta
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  'efectivo', 'Barra periodos', 'a0000000-0000-0000-0000-000000000051') as first_sale \gset
select bar_close(:'ev', 'Barra periodos', 10000) as first_close \gset
select pg_temp.check((:'first_close'::jsonb->>'system_cash')::int = 10000
  and (:'first_close'::jsonb->>'difference')::int = 0, 'first close only includes first cash sale');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":2}]',
  'efectivo', 'Barra periodos', 'a0000000-0000-0000-0000-000000000052') as second_sale \gset
-- This sale happened before the first close, but was uploaded afterwards.
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  'efectivo', 'Barra periodos', 'a0000000-0000-0000-0000-000000000053', null, now() - interval '1 hour') as late_sale \gset
select bar_close(:'ev', 'Barra periodos', 30000) as second_close \gset
select pg_temp.check((:'second_close'::jsonb->>'system_cash')::int = 30000
  and (:'second_close'::jsonb->>'difference')::int = 0, 'second close includes new and late uploaded cash only');
select pg_temp.check((:'second_close'::jsonb->>'period_start')::timestamptz = (:'first_close'::jsonb->>'period_end')::timestamptz,
  'cash periods are adjacent');
select pg_temp.check((select at < (:'first_close'::jsonb->>'period_end')::timestamptz
  and accepted_at >= (:'first_close'::jsonb->>'period_end')::timestamptz
  from bar_sales where client_ref = 'a0000000-0000-0000-0000-000000000053'),
  'late upload keeps sale time but receives current period acceptance time');
select pg_temp.check((select system_cash = 10000 and counted_cash = 10000
  from bar_closings where event_id = :'ev' and station = 'Barra periodos'
  order by period_end limit 1), 'prior closing snapshot stays unchanged');
select pg_temp.as_user(:'owner');
select bar_summary(:'ev') as summary \gset
select pg_temp.check((select (x->>'open_cash')::int = 0 and (x->'last_close'->>'system_cash')::int = 30000
  and (x->'last_close'->>'counted_cash')::int = 30000 and (x->>'cash')::int = 40000
  from jsonb_array_elements(:'summary'::jsonb->'stations') x where x->>'station' = 'Barra periodos'),
  'summary distinguishes all cash, latest period, and open cash');
reset role;
select pg_temp.check(pg_temp.err(format('update bar_closings set system_cash = 0 where event_id = %L and station = %L',
  :'ev', 'Barra periodos')) like 'Los cierres de caja%', 'closing snapshots cannot be changed');
\echo 'OK: station cash periods'
\ir _viejas_cerrar.sql
