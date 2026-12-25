\ir _viejas_abrir.sql
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlstate; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Devoluciones propias y estado de plata de una compra (05/12, F3.3)'

begin;
insert into orders (id, event_id, status, subtotal, total, buyer_name, buyer_dni, buyer_email, pay_method, mp_payment_id, paid_at, buyer_id, created_by, channel) values
  ('a8000000-0000-4000-8000-000000000001', :'ev', 'pagada', 5000, 5000, 'Panel', '30000001', 'a@example.test', 'mp', '9001', now(), :'owner', :'owner', 'online'),
  ('a8000000-0000-4000-8000-000000000002', :'ev', 'pagada', 4000, 4000, 'Webhook', '30000002', 'b@example.test', 'mp', '9002', now(), :'owner', :'owner', 'online'),
  ('a8000000-0000-4000-8000-000000000003', :'ev', 'pagada', 3000, 3000, 'Anulada', '30000003', 'c@example.test', 'transferencia', null, now(), :'owner', :'owner', 'online'),
  ('a8000000-0000-4000-8000-000000000004', :'ev', 'pagada', 2000, 2000, 'Duplicado', '30000004', 'd@example.test', 'mp', '9004', now(), :'owner', :'owner', 'online');
insert into payment_attempts (provider_payment_id, order_id, event_id, status, amount, currency, approved_at) values
  ('9001', 'a8000000-0000-4000-8000-000000000001', :'ev', 'approved', 5000, 'ARS', now()),
  ('9002', 'a8000000-0000-4000-8000-000000000002', :'ev', 'approved', 4000, 'ARS', now()),
  ('9004', 'a8000000-0000-4000-8000-000000000004', :'ev', 'approved', 2000, 'ARS', now()),
  ('9005', 'a8000000-0000-4000-8000-000000000004', :'ev', 'approved', 2000, 'ARS', now());

-- 1. Botón Devolver (devolver-pago → mark_order_refunded + refund_mp_detail).
select pg_temp.check(public.mark_order_refunded('a8000000-0000-4000-8000-000000000001', :'owner', '9001') = 'devuelto', 'devolver: ok');
select public.refund_mp_detail('a8000000-0000-4000-8000-000000000001', '9001', '777001', 'approved');
select pg_temp.check((select amount = 5000 and kind = 'devolucion' and method = 'mercadopago' and origin = 'panel' and actor_id = :'owner'
  and payment_id = '9001' and mp_refund_id = '777001' and mp_status = 'approved'
  from refunds where order_id = 'a8000000-0000-4000-8000-000000000001'), 'devolver desde el panel: fila completa');
-- Repetir no duplica.
select public.mark_order_refunded('a8000000-0000-4000-8000-000000000001', :'owner', '9001');
select pg_temp.check((select count(*) = 1 from refunds where order_id = 'a8000000-0000-4000-8000-000000000001'), 'repetir no duplica');

-- 2. Contracargo avisado por MP.
select pg_temp.check(public.confirm_mp_payment('a8000000-0000-4000-8000-000000000002', '9002', 'charged_back', 4000, 'ARS') = 'devuelto', 'contracargo: ok');
select pg_temp.check((select kind = 'contracargo' and method = 'mercadopago' and origin = 'mercadopago' and actor_id is null and amount = 4000
  from refunds where order_id = 'a8000000-0000-4000-8000-000000000002'), 'contracargo de MP: fila con su tipo');

-- 3. Anular marcando "ya la devolví" (a mano), con el motivo.
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(public.void_order('a8000000-0000-4000-8000-000000000003', true, 'Le devolví por transferencia') = 'reembolsada', 'anular devuelta: ok');
reset role;
select pg_temp.check((select kind = 'devolucion' and method = 'manual' and origin = 'anulacion' and actor_id = :'owner'
  and reason = 'Le devolví por transferencia' and amount = 3000
  from refunds where order_id = 'a8000000-0000-4000-8000-000000000003'), 'anulación devuelta: fila con motivo y quién');
-- El contexto de una compra no se le pega a otra en la misma transacción.
select private.refund_context('a8000000-0000-4000-8000-000000000003', '{"origin":"panel","method":"prueba"}');
update orders set status = 'reembolsada' where id = 'a8000000-0000-4000-8000-000000000004';
select pg_temp.check((select origin = 'otro' and method = 'mercadopago' and amount = 2000 from refunds where order_id = 'a8000000-0000-4000-8000-000000000004'),
  'sin contexto propio: origen "otro"');
update orders set status = 'pagada' where id = 'a8000000-0000-4000-8000-000000000004';
delete from refunds where order_id = 'a8000000-0000-4000-8000-000000000004';

-- 4. Estado de plata.
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select public.order_money('a8000000-0000-4000-8000-000000000001') as m1 \gset
select pg_temp.check(:'m1'::jsonb->>'estado' = 'devuelta' and (:'m1'::jsonb->>'cobrado')::int = 5000 and (:'m1'::jsonb->>'devuelto')::int = 5000
  and (:'m1'::jsonb->>'neto')::int = 0 and jsonb_array_length(:'m1'::jsonb->'devoluciones') = 1, 'devuelta: neto 0');
select public.order_money('a8000000-0000-4000-8000-000000000002') as m2 \gset
select pg_temp.check(:'m2'::jsonb->>'estado' = 'contracargo' and (:'m2'::jsonb->>'contracargo')::int = 4000 and (:'m2'::jsonb->>'neto')::int = 0, 'contracargo');
select public.order_money('a8000000-0000-4000-8000-000000000003') as m3 \gset
select pg_temp.check(:'m3'::jsonb->>'estado' = 'devuelta' and (:'m3'::jsonb->>'cobrado')::int = 3000 and (:'m3'::jsonb->>'neto')::int = 0, 'transferencia devuelta');
select public.order_money('a8000000-0000-4000-8000-000000000004') as m4 \gset
select pg_temp.check(:'m4'::jsonb->>'estado' = 'cobro_a_devolver' and (:'m4'::jsonb->>'cobrado')::int = 4000 and (:'m4'::jsonb->>'a_devolver')::int = 2000,
  'pago duplicado: queda a devolver');
reset role;
-- 5. Devolver el pago duplicado: queda su propia fila (la compra sigue pagada) y el detalle de MP no pisa otra.
select public.mark_order_refunded('a8000000-0000-4000-8000-000000000004', :'owner', '9005');
select public.refund_mp_detail('a8000000-0000-4000-8000-000000000004', '9005', '777005', 'approved');
select pg_temp.check((select status = 'pagada' from orders where id = 'a8000000-0000-4000-8000-000000000004'), 'duplicado: la compra sigue pagada');
select pg_temp.check((select count(*) = 1 and bool_and(payment_id = '9005' and amount = 2000 and origin = 'panel' and actor_id = :'owner' and mp_refund_id = '777005')
  from refunds where order_id = 'a8000000-0000-4000-8000-000000000004'), 'duplicado devuelto: su fila');
select pg_temp.check((select mp_refund_id = '777001' from refunds where order_id = 'a8000000-0000-4000-8000-000000000001'), 'el detalle no pisa otra devolución');
-- Contracargo de un pago que nunca se vio (llega directo devuelto): también queda.
select public.confirm_mp_payment('a8000000-0000-4000-8000-000000000004', '9006', 'charged_back', 2000, 'ARS');
select pg_temp.check((select kind = 'contracargo' and origin = 'mercadopago' from refunds where payment_id = '9006'), 'contracargo de pago nuevo');
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select public.order_money('a8000000-0000-4000-8000-000000000004') as m5 \gset
select pg_temp.check(:'m5'::jsonb->>'estado' = 'cobrada' and (:'m5'::jsonb->>'cobrado')::int = 6000 and (:'m5'::jsonb->>'devuelto')::int = 2000
  and (:'m5'::jsonb->>'contracargo')::int = 2000 and (:'m5'::jsonb->>'neto')::int = 2000 and (:'m5'::jsonb->>'a_devolver')::int = 0, 'duplicado devuelto: neto correcto');
-- Las devoluciones las ve solo un dueño.
select count(*) as n_own from refunds where event_id = :'ev' \gset
reset role;
select count(*) as n_all from refunds where event_id = :'ev' \gset
select pg_temp.check(:n_own = :n_all and :n_all >= 3, 'el dueño lee todas las devoluciones de su fecha');
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select set_config('request.jwt.claim.sub', :'org', true);
select pg_temp.check(pg_temp.err($q$select public.order_money('a8000000-0000-4000-8000-000000000001')$q$) = '42501', 'un organizador no ve la plata');
select pg_temp.check((select count(*) = 0 from refunds), 'un organizador no lee devoluciones');
select pg_temp.check(pg_temp.err($q$insert into refunds (order_id, event_id, amount, method, origin) values ('a8000000-0000-4000-8000-000000000004', 'e0000000-0000-0000-0000-000000000001', 1, 'manual', 'otro')$q$) = '42501', 'nadie escribe a mano');
reset role;
-- Si anotar falla, la devolución sigue y queda la pista.
alter table refunds add constraint zz_falla check (amount < 999999);
insert into orders (id, event_id, status, subtotal, total, buyer_name, buyer_dni, buyer_email, pay_method, paid_at, buyer_id, created_by, channel)
  values ('a8000000-0000-4000-8000-000000000009', :'ev', 'pagada', 1000000, 1000000, 'Grande', '30000009', 'g@example.test', 'transferencia', now(), :'owner', :'owner', 'online');
set role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select pg_temp.check(public.void_order('a8000000-0000-4000-8000-000000000009', true, null) = 'reembolsada', 'anotar falla: la devolución sigue');
reset role;
select pg_temp.check(exists (select 1 from audit_log where action = 'devolucion.sin_fila' and entity_id = 'a8000000-0000-4000-8000-000000000009'), 'queda la pista');
alter table refunds drop constraint zz_falla;
-- El respaldo por fecha las incluye.
select pg_temp.check(jsonb_array_length(private.event_snapshot(:'ev')->'refunds') = :n_all, 'respaldo con devoluciones');
rollback;

select pg_temp.check(not has_function_privilege('authenticated', 'public.refund_mp_detail(uuid,text,text,text)', 'execute')
  and not has_function_privilege('anon', 'public.order_money(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.refund_context(uuid,jsonb)', 'execute'), 'permisos de las funciones');
\echo 'OK: devoluciones propias y estado de plata'
\ir _viejas_cerrar.sql
