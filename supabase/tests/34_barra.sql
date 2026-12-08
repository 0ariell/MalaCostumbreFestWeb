\ir _viejas_abrir.sql
-- Pruebas de barra.sql
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.tok(p_id uuid, p_win text) returns text language sql security definer as $$
  select 'MC1.' || p_id || '.' || p_win || '.' || left(encode(extensions.hmac(p_id::text || '.' || p_win, private.qr_key(s.secret), 'sha256'), 'hex'), 12)
    from ticket_secrets s where s.ticket_id = p_id;
$$;
grant all on all tables in schema pg_temp to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

\echo '49. Barra: QR del cliente, saldo y cobro sin doble cobro'
-- Cada barman cobra desde su caja abierta
insert into bar_shifts (event_id, user_id, station, opening_float, open_ref) values (:'ev', '00000000-0000-0000-0000-000000000006', 'Barra 1', 0, gen_random_uuid()) on conflict do nothing;
-- Una entrada con saldo de barra de 10.000
insert into wallets (id, event_id, label, initial, balance) values ('a0000000-0000-0000-0000-0000000000aa', :'ev', 'Barra prueba', 10000, 10000);
select id as tk from tickets where event_id = :'ev' and status <> 'anulada' order by id limit 1 \gset
update tickets set wallet_id = 'a0000000-0000-0000-0000-0000000000aa' where id = :'tk';
select id as prod, price from bar_products where event_id = :'ev' and active order by price limit 1 \gset
select floor(extract(epoch from now()) / 30)::bigint as w \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(pg_temp.err(format('select bar_lookup(%L)', pg_temp.tok(:'tk', :'w'::text))) like '%Sin permiso%', 'un cliente no usa la barra');
select pg_temp.as_user('00000000-0000-0000-0000-000000000006');
select bar_lookup(pg_temp.tok(:'tk', :'w'::text)) as l \gset
select pg_temp.check((:'l'::jsonb->>'balance')::int = 10000, 've el saldo');
select pg_temp.check(bar_lookup(pg_temp.tok(:'tk', (:'w'::bigint - 6)::text))->>'reason' = 'vencido', 'captura vieja no sirve');
select pg_temp.check(pg_temp.err(format('select bar_charge(%L, %L, %L::jsonb, %L, %L, gen_random_uuid())', :'ev', 'a0000000-0000-0000-0000-0000000000aa', jsonb_build_array(jsonb_build_object('product_id', :'prod', 'quantity', -1)), 'efectivo', 'Barra 1')) like 'Pedido inválido%', 'cantidad negativa');
select gen_random_uuid() as ref \gset
select bar_charge(:'ev', 'a0000000-0000-0000-0000-0000000000aa', jsonb_build_array(jsonb_build_object('product_id', :'prod', 'quantity', 2)), 'efectivo', 'Barra 1', :'ref') as c1 \gset
select bar_charge(:'ev', 'a0000000-0000-0000-0000-0000000000aa', jsonb_build_array(jsonb_build_object('product_id', :'prod', 'quantity', 2)), 'efectivo', 'Barra 1', :'ref') as c2 \gset
select pg_temp.check((:'c2'::jsonb->>'repetido')::boolean and (:'c2'::jsonb->>'sale_id') = (:'c1'::jsonb->>'sale_id'), 'doble toque: no cobra dos veces');
reset role;
select pg_temp.check((select balance from wallets where id = 'a0000000-0000-0000-0000-0000000000aa') = greatest(0, 10000 - 2 * :price), 'descontó una sola vez');
select pg_temp.check((select count(*) from bar_sales where client_ref = :'ref') = 1, 'una sola venta');
\echo 'OK: barra'
\ir _viejas_cerrar.sql
