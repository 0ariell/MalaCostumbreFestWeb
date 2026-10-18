-- Pruebas de negocio_n2.sql (plan 14 · N2): ranking, objetivos, comisión % y liquidación.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set rp '00000000-0000-0000-0000-000000000004'
\set rp2 '00000000-0000-0000-0000-000000000003'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated;

\echo '66. Públicas: objetivos, % de mesas, ranking y liquidación'
select slug as rpslug from promoters where user_id = :'rp' and event_id = :'ev' \gset
update events set status = 'en_venta', settings = settings || '{"goal_mode":"mayor","goal_basis":"pagadas"}' where id = :'ev';
update ticket_types set commission_pct = 10 where id = '71000000-0000-0000-0000-000000000002';   -- Voucher N1
update batches set quota = quota + 20 where ticket_type_id = '71000000-0000-0000-0000-000000000001' and not free;
update batches set quota = quota + 2 where ticket_type_id = '71000000-0000-0000-0000-000000000002';
insert into promoter_goals (event_id, min_count, reward) values (:'ev', 3, 20000), (:'ev', 5, 50000);
select create_order_for('00000000-0000-0000-0000-0000000000e1', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":4}]', '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}', :'rpslug') as o1 \gset
select confirm_mp_payment(:'o1', 'MP-N2-1', 'approved', (select total from orders where id = :'o1'), 'ARS');
update events set settings = settings || '{"sector_capacity":{"comun":900,"vip":50}}' where id = :'ev';
select create_order_for('00000000-0000-0000-0000-0000000000e2', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000002","quantity":1}]', '{"name":"Dos Compradora","dni":"30200200","email":"dos@mail.com"}', :'rpslug') as o2 \gset
select confirm_mp_payment(:'o2', 'MP-N2-2', 'approved', (select total from orders where id = :'o2'), 'ARS');

set role authenticated;
select pg_temp.as_user(:'rp');
select promoter_board(:'ev') as b \gset
select pg_temp.check((select (r->>'entries')::int >= 4 and (r->>'vip_units')::int = 1 and (r->>'vip_commission')::int = 10000
  and (r->>'goal_reward')::int = case when (r->>'entries')::int >= 5 then 50000 else 20000 end
  and (r->>'owed')::int = 10000 + (r->>'goal_reward')::int and (r->>'me')::boolean
  from jsonb_array_elements(:'b'::jsonb->'rows') r where r->>'promoter_id' = :'rp'), 'cuenta entradas, objetivo alcanzado y 10% del voucher');
select pg_temp.as_user(:'rp2');
select promoter_board(:'ev') as b2 \gset
select pg_temp.check((select (r->>'entries')::int >= 4 and not r ? 'owed' from jsonb_array_elements(:'b2'::jsonb->'rows') r where r->>'promoter_id' = :'rp'), 'otro pública ve cantidades, no la plata ajena');
select pg_temp.check(pg_temp.err(format('insert into promoter_payouts (event_id, promoter_id, amount) values (%L, %L, 1000)', :'ev', :'rp')) like '%permission denied%', 'nadie inserta pagos directo en la tabla');
select pg_temp.check(pg_temp.err(format('select owner_pay_promoter(%L, %L, 1000)', :'ev', :'rp')) like 'Solo un dueño%', 'una pública no se paga a sí misma');
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.check(pg_temp.err(format('select promoter_board(%L)', :'ev')) like 'Sin permiso%', 'un cliente no ve el ranking');
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err(format('select owner_pay_promoter(%L, %L, 99999999)', :'ev', :'rp')) like '%no se puede pagar de más%', 'no se paga más de lo que se debe');
select owner_pay_promoter(:'ev', :'rp', 25000, 'Transferencia');
select pg_temp.check(exists (select 1 from audit_log where event_id = :'ev' and action = 'liquidacion.pago'), 'el pago queda en la auditoría');
select pg_temp.check((select (r->>'owed')::int = (r->>'earned')::int - 25000 and (r->>'paid')::int = 25000 from jsonb_array_elements((promoter_board(:'ev'))->'rows') r where r->>'promoter_id' = :'rp'), 'el pago se descuenta de lo que se le debe');
reset role;
update events set settings = settings || '{"goal_mode":"acumulado"}' where id = :'ev';
select create_order_for('00000000-0000-0000-0000-0000000000e1', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Uno Comprador","dni":"30100100","email":"uno@mail.com"}', :'rpslug') as o3 \gset
select confirm_mp_payment(:'o3', 'MP-N2-3', 'approved', (select total from orders where id = :'o3'), 'ARS');
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check((select (r->>'goal_reward')::int = 70000 from jsonb_array_elements((promoter_board(:'ev'))->'rows') r where r->>'promoter_id' = :'rp'), 'acumulado: 20.000 + 50.000');
reset role;
\echo 'OK: públicas'
