\ir _viejas_abrir.sql
-- Pruebas de barra_simple.sql (plan 14 · N4).
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set bar '00000000-0000-0000-0000-000000000006'
\set c1 '00000000-0000-0000-0000-0000000000e1'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.token(p uuid) returns text language sql security definer set search_path = public, extensions as $$
  select 'MC1.' || p || '.S.' || left(encode(extensions.hmac(p::text || '.S', private.qr_key(s.secret), 'sha256'), 'hex'), 12)
    from ticket_secrets s where s.ticket_id = p;
$$;
grant all on all tables in schema pg_temp to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

\echo '69. Barra simple: venta sin QR, deshacer, saldo, beneficio y cierre'
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', :'bar', 'Barra 1', 0, gen_random_uuid()) on conflict do nothing; -- cada barman cobra desde su caja abierta
insert into bar_products (id, event_id, name, category, price) values
  ('f0000000-0000-0000-0000-000000000001', :'ev', 'Fernet N4', 'aperitivos', 10000),
  ('f0000000-0000-0000-0000-000000000002', :'ev', 'Botella N4', 'botellas', 150000) on conflict do nothing;
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":2}]', 'efectivo', 'Barra 1', 'a0000000-0000-0000-0000-000000000001', null, now() - interval '10 minutes') as s1 \gset
select pg_temp.check((:'s1'::jsonb->>'extra')::int = 20000, 'venta común: todo en efectivo');
select pg_temp.check((bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":2}]', 'efectivo', 'Barra 1', 'a0000000-0000-0000-0000-000000000001'))->>'repetido' = 'true', 'reintento sin señal no duplica');
reset role;
select pg_temp.check((select at < now() - interval '9 minutes' from bar_sales where client_ref = 'a0000000-0000-0000-0000-000000000001'), 'guarda la hora real de la venta sin señal');
set role authenticated;
select pg_temp.as_user(:'bar');
select bar_charge_v2(:'ev', null, '[{"product_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]', 'qr_mp', 'Barra 1', 'a0000000-0000-0000-0000-000000000002');
select bar_void_v2('a0000000-0000-0000-0000-000000000002', 'prueba');
reset role;
select pg_temp.check((select voided_at is not null from bar_sales where client_ref = 'a0000000-0000-0000-0000-000000000002'), 'deshacer la última');

-- Saldo de una entrada con consumición + beneficio de descuento del 50% en botellas.
select t.id as tk, t.wallet_id as w from tickets t join wallets w on w.id = t.wallet_id where t.owner_id = :'c1' and t.status <> 'anulada' order by w.balance desc limit 1 \gset
update wallets set balance = 30000 where id = :'w';
set role authenticated;
select pg_temp.as_user(:'owner');
select (create_benefit(:'ev', 'Promo botella', 'descuento', 1, null, 1, null, null, 50, 'botellas'))[1] as tkb \gset
select pg_temp.as_user(:'c1');
select redeem_benefit(claim_benefit(:'tkb'));
select pg_temp.as_user(:'bar');
select bar_lookup_v2(pg_temp.token(:'tk')) as lk \gset
select pg_temp.check(jsonb_array_length(:'lk'::jsonb->'perks') = 1 and (:'lk'::jsonb->>'balance')::int = 30000, 'al escanear ve saldo y beneficio');
select pg_temp.check(:'lk'::jsonb->>'dni' is not null and length(:'lk'::jsonb->>'dni') > 0, 'al escanear recibe el DNI del titular');
select bar_charge_v2(:'ev', :'w', '[{"product_id":"f0000000-0000-0000-0000-000000000002","quantity":1}]', 'efectivo', 'Barra 1', 'a0000000-0000-0000-0000-000000000003',
  ((:'lk'::jsonb->'perks')->0->>'link_id')::uuid) as s3 \gset
select pg_temp.check((:'s3'::jsonb->>'discount')::int = 75000 and (:'s3'::jsonb->>'from_wallet')::int = 30000 and (:'s3'::jsonb->>'extra')::int = 45000,
  'botella $150.000: 50% de descuento, $30.000 de saldo y $45.000 en efectivo');
select pg_temp.check(pg_temp.err(format('select bar_charge_v2(%L, null, %L, %L, %L, %L, %L)', :'ev', '[{"product_id":"f0000000-0000-0000-0000-000000000002","quantity":1}]', 'efectivo', 'Barra 1', 'a0000000-0000-0000-0000-000000000004', (:'lk'::jsonb->'perks')->0->>'link_id')) like 'Ese beneficio ya se usó%', 'el beneficio se usa una vez');
select bar_close(:'ev', 'Barra 1', 60000) as cl \gset
select pg_temp.check((:'cl'::jsonb->>'difference')::int = 60000 - (:'cl'::jsonb->>'system_cash')::int, 'cierre de caja con diferencia');
select pg_temp.check(pg_temp.err(format('select bar_summary(%L)', :'ev')) like 'Sin permiso%', 'el resumen es para dueños');
select pg_temp.as_user(:'owner');
select bar_summary(:'ev') as sm \gset
select pg_temp.check((:'sm'::jsonb->>'digital')::int >= 0 and jsonb_array_length(:'sm'::jsonb->'products') >= 2 and (:'sm'::jsonb->>'discount')::int >= 75000, 'resumen por producto y medio, sin las deshechas');
reset role;
\echo 'OK: barra simple'
\ir _viejas_cerrar.sql
