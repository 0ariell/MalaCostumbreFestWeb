\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
\set cli '00000000-0000-0000-0000-000000000007'
\set tt '70000000-0000-0000-0000-000000000001'
\set bt 'b0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlstate; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Cobrado por tanda en la base (06/12, F5.4)'

begin;
create or replace function pg_temp.got(who uuid) returns bigint language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claim.sub', who::text, true);
  set local role authenticated;
  select public.batch_collected('e0000000-0000-0000-0000-000000000001') into v;
  reset role;
  return coalesce((v->>'b0000000-0000-0000-0000-000000000001')::bigint, 0);
end $$;

select pg_temp.got(:'owner') as c0 \gset
select pg_temp.got(:'cli') as k0 \gset
insert into orders (id, event_id, status, subtotal, total, buyer_name, buyer_dni, buyer_email, pay_method, paid_at, buyer_id, created_by, channel, balance_paid) values
  ('ae000000-0000-4000-8000-000000000001', :'ev', 'pagada', 3000, 3300, 'Bcx Uno', '30930001', 'uno@example.test', 'mp', now(), :'cli', :'cli', 'online', 0),
  ('ae000000-0000-4000-8000-000000000002', :'ev', 'anulada', 5000, 5000, 'Bcx Dos', '30930002', 'dos@example.test', 'mp', null, :'cli', :'cli', 'online', 0),
  ('ae000000-0000-4000-8000-000000000003', :'ev', 'pagada', 700, 700, 'Bcx Tres', '30930003', 'tres@example.test', 'mp', now(), :'org', :'org', 'online', 0);
insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee) values
  ('ae000000-0000-4000-8000-000000000001', :'bt', :'tt', 2, 1500, 150),
  ('ae000000-0000-4000-8000-000000000002', :'bt', :'tt', 1, 5000, 0),
  ('ae000000-0000-4000-8000-000000000003', :'bt', :'tt', 1, 700, 0);
select pg_temp.check(pg_temp.got(:'owner') - :'c0'::bigint = 3700, 'dueño: suma solo las pagadas, sin cargo de servicio');
select pg_temp.check(pg_temp.got(:'cli') - :'k0'::bigint = 3000, 'cliente: solo sus compras (RLS)');
select id as other from events where id <> :'ev' order by id limit 1 \gset
insert into event_roles (event_id, user_id, role, active) values (:'other', :'org', 'owner', true) on conflict do nothing;
update event_roles set active = false where event_id = :'ev' and user_id = :'org';
select pg_temp.check(pg_temp.got(:'org') = 700, 'dueño de otra fecha: solo su propia compra');
set role anon;
select pg_temp.check(pg_temp.err(format('select public.batch_collected(%L)', :'ev')) = '42501', 'anónimo: no');
reset role;
rollback;
