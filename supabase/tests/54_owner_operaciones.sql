-- Centro de operación: señales automáticas, incidentes, recordatorios y cierre seguro.
\set ON_ERROR_STOP on
\set QUIET on
\set ev '\'e0000000-0000-0000-0000-000000000001\''

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;

\echo '74. Centro de operación exclusivo del owner'
update events set status = 'en_venta', starts_at = now() + interval '3 days' where id = :ev;
update event_roles set active = true where event_id = :ev and role in ('owner','organizador','rrpp','puerta','barra');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.check(pg_temp.err(format('select owner_operations(%L)', :ev)) like 'Solo un dueño%', 'organizador no ve el centro');
select pg_temp.check(pg_temp.err(format('select owner_incident_create(%L,%L,%L,%L)', :ev, 'No debería', '', 'alta')) like 'Solo un dueño%', 'organizador no crea incidentes');

select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select owner_incident_create(:ev, 'Falta una radio', 'Conseguirla antes de abrir puertas', 'alta') as incident \gset
select pg_temp.check((select count(*) from event_incidents where id = :'incident') = 1, 'owner crea incidente');
select owner_incident_resolve(:'incident', true);
select pg_temp.check((select resolved_at is not null from event_incidents where id = :'incident'), 'owner resuelve incidente');
select owner_incident_resolve(:'incident', false);
select pg_temp.check((select resolved_at is null from event_incidents where id = :'incident'), 'owner reabre incidente');
reset role;

insert into mail_outbox(event_id, kind, to_email, dedupe, status, last_error)
values (:ev, 'prueba', 'fallo@example.com', 'test-owner-operaciones-error', 'error', 'Proveedor no disponible')
on conflict (dedupe) do update set status = 'error', last_error = excluded.last_error;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select owner_operations(:ev) as center \gset
select pg_temp.check(exists (
  select 1 from jsonb_array_elements(:'center'::jsonb->'incidents') x where x->>'kind' = 'correo' and x->>'severity' = 'alta'
), 'combina señales automáticas con manuales');

\echo '75. Recordatorios por mail idempotentes'
select owner_reminder_create(:ev, 'Confirmar seguridad', 'Llamar al encargado', now() - interval '1 minute', 'owner@example.com') as reminder \gset
reset role;
select pg_temp.check(private.enqueue_due_event_reminders() = 1, 'encola el recordatorio vencido');
select pg_temp.check(private.enqueue_due_event_reminders() = 0, 'un segundo tick no lo duplica');
select pg_temp.check((select count(*) from mail_outbox where dedupe = 'recordatorio:' || :'reminder') = 1, 'dedupe único en la bandeja');
update mail_outbox set status = 'enviando', lease = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', next_try_at = now() + interval '5 minutes'
 where dedupe = 'recordatorio:' || :'reminder';
select public.mail_prepare((select id from mail_outbox where dedupe = 'recordatorio:' || :'reminder'), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') as prepared \gset
select pg_temp.check(:'prepared'::jsonb->>'kind' = 'recordatorio', 'el trabajador recibe el tipo de mail correcto');
select pg_temp.check(:'prepared'::jsonb->'reminder'->>'title' = 'Confirmar seguridad', 'el mail lleva la tarea');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select owner_reminder_complete(:'reminder', true);
select pg_temp.check((select completed_at is not null from event_reminders where id = :'reminder'), 'se puede completar');

\echo '76. Finalizar retira accesos y conserva owners'
insert into event_invitations(event_id, email, name, role)
values (:ev, 'cierre@example.com', 'Cierre', 'puerta')
on conflict (event_id,email,role) do update set accepted_at = null, accepted_user = null, revoked_at = null;
-- Un recordatorio todavía pendiente: es el que el cierre tiene que cancelar (el cumplido queda como está).
select owner_reminder_create(:ev, 'Pendiente al cierre', '', now() + interval '1 day', 'owner@example.com') as pending \gset
select pg_temp.check(pg_temp.err(format('select owner_close_event(%L,%L)', :ev, 'FINALIZAR mal')) like 'La confirmación%', 'exige confirmación fuerte');
select owner_close_event(:ev, 'FINALIZAR Mala Costumbre') as closed \gset
select pg_temp.check((select status = 'finalizado' from events where id = :ev), 'evento finalizado');
select pg_temp.check(not exists (select 1 from event_roles where event_id = :ev and active and role in ('organizador','rrpp')), 'retira públicas y organizadores');
select pg_temp.check(exists (select 1 from event_roles where event_id = :ev and active and role in ('puerta','barra')), 'puerta y barra siguen 12 h para subir lo pendiente');
select pg_temp.check(pg_temp.err(format('select set_sale_status(%L,%L)', :ev, 'en_venta')) like 'El evento ya esta finalizado%', 'no se reabre la venta finalizada');
reset role;
select expire_reservations();
select pg_temp.check(exists (select 1 from event_roles where event_id = :ev and active and role in ('puerta','barra')), 'antes de las 12 h no se retiran');
update audit_log set at = now() - interval '13 hours' where event_id = :ev and action = 'evento.finalizado';
select expire_reservations();
select pg_temp.check(not exists (select 1 from event_roles where event_id = :ev and active and role in ('puerta','barra')), 'a las 12 h se retiran puerta y barra');
set role authenticated;
select pg_temp.check(exists (select 1 from event_roles where event_id = :ev and active and role = 'owner'), 'conserva owner');
select pg_temp.check((select revoked_at is not null from event_invitations where event_id = :ev and email = 'cierre@example.com'), 'retira invitaciones pendientes');
select pg_temp.check((select cancelled_at is not null from event_reminders where id = :'pending'), 'cancela recordatorios pendientes al cerrar');
select pg_temp.check((select cancelled_at is null and completed_at is not null from event_reminders where id = :'reminder'), 'el ya cumplido no se toca');
select owner_close_event(:ev, 'FINALIZAR Mala Costumbre') as closed_again \gset
select pg_temp.check((:'closed_again'::jsonb->>'accesses_revoked')::int = 0, 'cerrar de nuevo es idempotente');
reset role;

\echo 'OK: centro de operación, recordatorios y cierre del owner'
