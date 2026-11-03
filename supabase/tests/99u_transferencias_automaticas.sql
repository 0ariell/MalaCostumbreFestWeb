-- Transferencias que se confirman solas por DNI (o mail) y monto; sugerencias para las que no.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set f1 '00000000-0000-0000-0000-0000000000f1'
\set f2 '00000000-0000-0000-0000-0000000000f2'
\set f3 '00000000-0000-0000-0000-0000000000f3'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '99u. Transferencias automáticas'
begin;
insert into auth.users (id, email) values (:'f1', 'ana@mail.com'), (:'f2', 'beto@mail.com'), (:'f3', 'caro@mail.com') on conflict do nothing;
insert into profiles (id, name, email) values (:'f1', 'Ana Uno', 'ana@mail.com'), (:'f2', 'Beto Dos', 'beto@mail.com'), (:'f3', 'Caro Tres', 'caro@mail.com') on conflict (id) do nothing;
update events set status = 'en_venta', starts_at = now() + interval '30 days', settings = settings || '{"transfer_alias":"mala.costumbre.mp","transfer_holder":"TTF SRL"}' where id = :'ev';
update batches set quota = quota + 10 where ticket_type_id = '71000000-0000-0000-0000-000000000001';
select create_order_for(:'f1', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Ana Uno","dni":"7.123.456","email":"ana@mail.com"}') as o1 \gset
select create_order_for(:'f2', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Beto Dos","dni":"30222333","email":"beto@mail.com"}') as o2 \gset
select create_order_for(:'f3', :'ev', '[{"ticket_type_id":"71000000-0000-0000-0000-000000000001","quantity":1}]', '{"name":"Caro Tres","dni":"30333444","email":"caro@mail.com"}') as o3 \gset
select set_order_transfer(:'o1'); select set_order_transfer(:'o2'); select set_order_transfer(:'o3');
select total as t from orders where id = :'o1' \gset

-- Llegan transferencias: Ana desde su Mercado Pago (su CUIL tiene su DNI de 7 números), Beto desde Mercado Pago
-- con un CUIL que no es el suyo pero con su mail, Caro desde un banco (Mercado Pago no dice quién) y una salida propia.
insert into mp_payments (id, event_id, status, amount, operation_type, payment_type, payment_method, date_created, date_approved, detail) values
  ('MPA', :'ev', 'approved', :'t', 'money_transfer', 'account_money', 'account_money', now(), now(),
    '{"collector_id":"999","payer":{"id":"111","email":"otra@mail.com","identification":{"type":"CUIL","number":"27071234564"}}}'),
  ('MPB', :'ev', 'approved', :'t', 'money_transfer', 'account_money', 'account_money', now(), now(),
    '{"collector_id":"999","payer":{"id":"222","email":"Beto@Mail.com","identification":{"type":"CUIL","number":"20999888771"}}}'),
  ('MPC', :'ev', 'approved', :'t', 'account_fund', 'bank_transfer', 'cvu', now(), now(),
    '{"collector_id":"999","payer":{"id":"999","identification":{"type":"CUIL","number":"20460112096"}}}'),
  ('MPS', :'ev', 'approved', :'t', 'money_transfer', 'account_money', 'account_money', now(), now(),
    '{"collector":{"id":"555"},"payer":{"identification":{"type":"CUIL","number":"20301333444"}}}');

select recon_finish(:'ev', 'auto', true, 4, now() - interval '3 days') as r \gset
select pg_temp.check((:'r'::jsonb->>'transferencias_solas')::int = 2, 'se confirmaron dos solas');
select pg_temp.check((select status = 'pagada' from orders where id = :'o1'), 'Ana: por DNI (de 7 números) y monto');
select pg_temp.check((select status = 'pagada' from orders where id = :'o2'), 'Beto: por mail y monto');
select pg_temp.check((select status = 'pendiente' from orders where id = :'o3'), 'Caro desde un banco: queda a mano');
select pg_temp.check(exists (select 1 from tickets where order_id = :'o1'), 'Ana ya tiene su entrada');
select pg_temp.check((select payment_id = 'MPA' and matched_by = 'auto' from recon_items where kind = 'orden' and ref_id = :'o1'), 'queda anotado de qué pago vino');
select pg_temp.check(exists (select 1 from audit_log where action = 'transferencia.confirmada_sola' and entity_id = :'o1'), 'queda en el historial');
-- La salida propia (plata que manda la cuenta) nunca confirma nada, aunque el DNI coincida con Caro.
select pg_temp.check(not exists (select 1 from recon_items where payment_id = 'MPS'), 'una transferencia que sale no cuenta');

-- Repetir la conciliación no confirma dos veces ni usa el mismo pago para otra compra.
select recon_finish(:'ev', 'auto', true, 4, now() - interval '3 days') as r2 \gset
select pg_temp.check((:'r2'::jsonb->>'transferencias_solas')::int = 0, 'no repite');

-- Sugerencias para el dueño: Caro tiene una transferencia de un banco del mismo monto.
set role authenticated;
select pg_temp.as_user(:'f1');
select pg_temp.check(pg_temp.err(format('select transfer_suggestions(%L)', :'ev')) like 'Sin permiso%', 'solo dueños ven sugerencias');
select pg_temp.as_user(:'owner');
select transfer_suggestions(:'ev') as s \gset
select pg_temp.check((select x->>'pago' = 'MPC' and x->>'origen' = 'banco' from jsonb_array_elements(:'s'::jsonb) x where x->>'order_id' = :'o3'), 'sugiere la del banco para Caro');
select pg_temp.check(not exists (select 1 from jsonb_array_elements(:'s'::jsonb) x where x->>'pago' in ('MPA', 'MPB', 'MPS')), 'no sugiere pagos ya usados ni salidas');
reset role;
rollback;
\echo '   OK'
