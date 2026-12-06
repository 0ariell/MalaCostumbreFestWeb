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
\echo 'Búsqueda de Compradores en la base (06/12, F5.3)'

begin;
create or replace function pg_temp.page(who uuid, args text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claim.sub', who::text, true);
  set local role authenticated;
  execute format('select public.buyers_page(%s)', args) into v;
  reset role;
  return v;
end $$;

select pg_temp.page(:'owner', format('%L', :'ev')) as b0 \gset

insert into orders (id, event_id, status, subtotal, total, buyer_name, buyer_dni, buyer_email, pay_method, paid_at, buyer_id, created_by, channel, balance_paid, created_at) values
  ('af000000-0000-4000-8000-000000000001', :'ev', 'pagada', 1000, 1000, 'Bpx Vieja', '30920001', 'vieja@example.test', 'mp', now(), :'cli', :'cli', 'online', 0, now() - interval '2 hour'),
  ('af000000-0000-4000-8000-000000000002', :'ev', 'pagada', 1000, 1000, 'Bpx Nueva', '30920002', 'nueva@example.test', 'mp', now(), :'org', :'org', 'online', 0, now() - interval '1 hour');
insert into wallets (id, event_id, label, initial, balance) values ('af100000-0000-4000-8000-000000000001', :'ev', 'bpx', 5000, 3200);
insert into tickets (id, order_id, event_id, ticket_type_id, batch_id, owner_id, holder_name, holder_dni, holder_email, status, wallet_id) values
  ('af200000-0000-4000-8000-000000000001', 'af000000-0000-4000-8000-000000000001', :'ev', :'tt', :'bt', :'cli', 'Bpx Ana 50%', '30920011', 'ana@example.test', 'valida', 'af100000-0000-4000-8000-000000000001'),
  ('af200000-0000-4000-8000-000000000002', 'af000000-0000-4000-8000-000000000002', :'ev', :'tt', :'bt', :'org', 'Bpx Beto', '30920012', null, 'usada', null);

select pg_temp.page(:'owner', format('%L', :'ev')) as b1 \gset
select pg_temp.check((:'b1'::jsonb->>'total')::int - (:'b0'::jsonb->>'total')::int = 2, 'total: +2 entradas');
select pg_temp.page(:'owner', format('%L, %L', :'ev', 'BPX')) as s \gset
select pg_temp.check(jsonb_array_length(:'s'::jsonb->'rows') = 2, 'busca por nombre sin mayúsculas');
select pg_temp.check(:'s'::jsonb #>> '{rows,0,holder_name}' = 'Bpx Beto' and :'s'::jsonb #>> '{rows,1,holder_name}' = 'Bpx Ana 50%', 'más nueva primero (por la compra)');
select pg_temp.check((:'s'::jsonb #>> '{rows,1,wallet_balance}')::int = 3200 and jsonb_typeof(:'s'::jsonb #> '{rows,0,wallet_balance}') = 'null', 'saldo de barra');
select pg_temp.check(not (:'s'::jsonb #> '{rows,0}') ? 'bought_at', 'sin columnas de más');
select pg_temp.check(jsonb_array_length(pg_temp.page(:'owner', format('%L, %L', :'ev', '30920012'))->'rows') = 1, 'por DNI');
select pg_temp.check(jsonb_array_length(pg_temp.page(:'owner', format('%L, %L', :'ev', 'ana@example'))->'rows') = 1, 'por mail');
select pg_temp.check(jsonb_array_length(pg_temp.page(:'owner', format('%L, %L', :'ev', 'af000000-0000-4000-8000-000000000002'))->'rows') = 1, 'por número de compra');
select pg_temp.check(jsonb_array_length(pg_temp.page(:'owner', format('%L, %L', :'ev', '50%'))->'rows') = 1
  and jsonb_array_length(pg_temp.page(:'owner', format('%L, %L', :'ev', 'bpx%beto'))->'rows') = 0, 'el % es literal');
select pg_temp.check(jsonb_array_length(pg_temp.page(:'owner', format('%L, %L, 1', :'ev', 'bpx'))->'rows') = 1, 'tope');

-- Sin ser dueño: solo sus propias entradas (RLS).
select pg_temp.check((pg_temp.page(:'cli', format('%L, %L', :'ev', 'bpx'))->'rows') @> '[{"holder_name":"Bpx Ana 50%"}]'
  and jsonb_array_length(pg_temp.page(:'cli', format('%L, %L', :'ev', 'bpx'))->'rows') = 1, 'cliente: solo la suya');
select pg_temp.check(jsonb_array_length(pg_temp.page(:'org', format('%L, %L', :'ev', 'ana'))->'rows') = 0, 'organizador: no ve entradas ajenas');
select id as other from events where id <> :'ev' order by id limit 1 \gset
insert into event_roles (event_id, user_id, role, active) values (:'other', :'cli', 'owner', true) on conflict do nothing;
select pg_temp.check(jsonb_array_length(pg_temp.page(:'cli', format('%L, %L', :'ev', 'bpx'))->'rows') = 1, 'dueño de otra fecha: nada extra');
set role anon;
select pg_temp.check(pg_temp.err(format('select public.buyers_page(%L)', :'ev')) = '42501', 'anónimo: no');
reset role;
rollback;
