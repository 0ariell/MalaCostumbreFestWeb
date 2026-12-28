\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set puerta '00000000-0000-0000-0000-000000000005'
\set tipo '70000000-0000-0000-0000-000000000002'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
\echo 'Antes de la fiesta: deshacer un ingreso, número de compra y mail de devolución (25/12)'
\set cli '00000000-0000-0000-0000-0000000000b1'
\set rrpp '00000000-0000-0000-0000-000000000003'
\echo 'Mejoras de venta: novedades, recordatorio del día anterior y visitas por pública (28/12)'
begin;
-- 1. Novedades: solo quien lo marcó, y la base anota cuándo.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000c001', 'si@mail.com', '{"name":"Sí Quiero","marketing_opt_in":true}'),
  ('00000000-0000-0000-0000-00000000c002', 'no@mail.com', '{"name":"No Quiero"}'),
  ('00000000-0000-0000-0000-00000000c003', 'raro@mail.com', '{"name":"Raro","marketing_opt_in":"quizás"}');
select pg_temp.check((select marketing_opt_in and marketing_opt_in_at is not null from profiles where email = 'si@mail.com'), 'acepta al registrarse');
select pg_temp.check((select bool_and(not marketing_opt_in and marketing_opt_in_at is null) from profiles where email in ('no@mail.com', 'raro@mail.com')), 'sin marcar, no');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c001', true);
update profiles set marketing_opt_in = false where id = auth.uid();
select pg_temp.check((select marketing_opt_in_at is null from profiles where id = auth.uid()), 'al desactivar se limpia');
select pg_temp.check(pg_temp.err('update profiles set marketing_opt_in_at = now() where id = auth.uid()') like '%permission denied%', 'la fecha no la escribe nadie');
update profiles set marketing_opt_in = true where id = '00000000-0000-0000-0000-00000000c002';
reset role;
select pg_temp.check((select not marketing_opt_in from profiles where email = 'no@mail.com'), 'nadie acepta por otro');

-- 2. Recordatorio del día anterior.
update events set status = 'en_venta', is_sandbox = false, starts_at = now() + interval '20 hours', ends_at = null where id = :'ev';
update mail_outbox set status = 'omitido' where status in ('pendiente', 'enviando');
update mail_outbox set sent_at = now() - interval '3 days' where status = 'enviado';
update tickets set status = 'anulada' where event_id = :'ev' and status = 'valida';
update batches set quota = quota + 50 where ticket_type_id = :'tipo';
create function pg_temp.compra(p_mail text) returns uuid language plpgsql as $$
declare v uuid;
begin
  v := create_order_for('00000000-0000-0000-0000-0000000000b1', 'e0000000-0000-0000-0000-000000000001',
    '[{"ticket_type_id":"70000000-0000-0000-0000-000000000002","quantity":1}]', jsonb_build_object('name', 'Compra ' || p_mail, 'dni', '40555111', 'email', p_mail));
  perform confirm_mp_payment(v, 'MP-MV' || v, 'approved', (select total from orders where id = v), 'ARS');
  return v;
end $$;
create temp table o as select pg_temp.compra('ana@mail.com') as id, 1 as n union all select pg_temp.compra('ANA@mail.com '), 2 union all select pg_temp.compra('beto@mail.com'), 3 union all select pg_temp.compra('tarde@mail.com'), 4;
update orders set paid_at = now() - interval '3 days' where id in (select id from o where n < 4);
update mail_outbox set status = 'omitido' where status in ('pendiente', 'enviando');
create function pg_temp.vis() returns bigint language sql as $$ select count(*) from mail_outbox where kind = 'vispera' and status = 'pendiente' $$;

update private.mail_state set reminder_daily_max = 0;
select pg_temp.check(private.enqueue_buyer_reminders() = 0, 'con tope 0 no sale ninguno');
update private.mail_state set reminder_daily_max = 1;
select pg_temp.check(private.enqueue_buyer_reminders() = 1 and private.enqueue_buyer_reminders() = 0, 'respeta el tope del día');
update private.mail_state set reminder_daily_max = 60;
select private.mail_tick();
select pg_temp.check(pg_temp.vis() = 2, 'uno por persona (Ana compró dos veces) y no a quien compró recién');
select private.mail_tick();
select pg_temp.check(pg_temp.vis() = 2, 'no se repite');
select pg_temp.check(not exists (select 1 from mail_outbox where kind = 'vispera' and dedupe like '%mail.com%'), 'el mail no queda en la clave');
create function pg_temp.prepara(p_mail text) returns jsonb language plpgsql as $$
declare v_l uuid := gen_random_uuid(); v_id uuid;
begin
  update mail_outbox set status = 'enviando', lease = v_l, next_try_at = now() + interval '5 minutes' where kind = 'vispera' and to_email = p_mail returning id into v_id;
  return mail_prepare(v_id, v_l);
end $$;
select pg_temp.prepara('ana@mail.com') as ana \gset
select pg_temp.check(:'ana'::jsonb->>'kind' = 'vispera' and jsonb_array_length(:'ana'::jsonb->'passes') = 2, 'lleva los QR de sus dos compras');
select pg_temp.check((:'ana'::jsonb->'passes'->0->>'token') is not null and :'ana'::jsonb->'event' ? 'address', 'con QR y dirección');
update tickets set status = 'anulada' where order_id = (select id from o where n = 3);
select pg_temp.check(pg_temp.prepara('beto@mail.com') is null, 'entrada anulada: no se manda');
select pg_temp.check((select status = 'omitido' from mail_outbox where kind = 'vispera' and to_email = 'beto@mail.com'), 'y queda anotado');
-- Fuera de la ventana, terminada o de prueba, nada.
delete from mail_outbox where kind = 'vispera';
update events set starts_at = now() + interval '5 days' where id = :'ev';
select pg_temp.check(private.enqueue_buyer_reminders() = 0, 'cinco días antes no');
update events set starts_at = now() + interval '1 hour' where id = :'ev';
select pg_temp.check(private.enqueue_buyer_reminders() = 0, 'una hora antes ya no');
update events set starts_at = now() + interval '20 hours', status = 'finalizado' where id = :'ev';
select pg_temp.check(private.enqueue_buyer_reminders() = 0, 'terminada no');
update events set status = 'en_venta', is_sandbox = true where id = :'ev';
select pg_temp.check(private.enqueue_buyer_reminders() = 0, 'la fiesta de prueba no');
update events set is_sandbox = false where id = :'ev';
select pg_temp.check(not has_function_privilege('authenticated', 'private.enqueue_buyer_reminders()', 'execute'), 'nadie lo dispara a mano');

-- 3. Visitas por pública: solo dueños; no se cuenta a ella misma.
update event_roles set active = true where event_id = :'ev' and user_id in (:'owner', :'rrpp', :'puerta', '00000000-0000-0000-0000-000000000004');
select slug from promoters where event_id = :'ev' and user_id = :'rrpp' \gset
delete from page_events where event_id = :'ev';
insert into page_events (event_id, visitor, session, user_id, kind, path, source) values
  (:'ev', 'visita-uno-1', 'sesion-uno-1', null, 'vista', '/', 'Link de pública: ' || :'slug'),
  (:'ev', 'visita-uno-1', 'sesion-uno-2', null, 'vista', '/', 'Link de pública: ' || :'slug'),
  (:'ev', 'visita-dos-2', 'sesion-dos-1', null, 'vista', '/', 'Link de pública: ' || upper(:'slug')),
  (:'ev', 'ella-misma-3', 'sesion-tres-1', null, 'vista', '/', 'Link de pública: ' || :'slug'),
  (:'ev', 'ella-misma-3', 'sesion-tres-2', :'rrpp', 'vista', '/panel', null);
set local role authenticated;
select set_config('request.jwt.claim.sub', :'owner', true);
select x as fila from jsonb_array_elements(promoter_traffic(:'ev')) x where x->>'promoter_id' = :'rrpp' \gset
select pg_temp.check((:'fila'::jsonb->>'visitors')::int = 2, 'dos personas distintas, sin ella');
select pg_temp.check(:'fila'::jsonb->>'last_seen' is not null, 'última vez que entró');
select pg_temp.check(jsonb_array_length(promoter_traffic(:'ev')) > 1, 'también las que no trajeron a nadie');
select set_config('request.jwt.claim.sub', :'rrpp', true);
select pg_temp.check(pg_temp.err(format('select promoter_traffic(%L)', :'ev')) = 'Sin permiso', 'una pública no ve a las demás');
reset role;
select pg_temp.check(not has_function_privilege('anon', 'public.promoter_traffic(uuid)', 'execute'), 'sin cuenta no');
rollback;
\echo 'OK: mejoras de venta'
