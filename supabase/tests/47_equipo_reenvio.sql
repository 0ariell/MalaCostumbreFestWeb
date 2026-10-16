\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set non_owner '00000000-0000-0000-0000-000000000002'

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;

\echo 'Pruebas de reenvío seguro de invitaciones del equipo'
update mail_outbox set status = 'omitido';

-- 1. Owner crea invitación a alguien sin cuenta
set role authenticated;
select pg_temp.as_user(:'owner');
insert into event_invitations (id, event_id, email, name, role)
values ('11111111-2222-3333-4444-555555555555', :'ev', 'test-reenvio@mail.com', 'Test Reenvio', 'rrpp');
reset role;

-- 2. El trigger encoló el mail con ref_id
select pg_temp.check((select count(*) = 1 from mail_outbox where kind = 'equipo' and ref_id = '11111111-2222-3333-4444-555555555555' and status = 'pendiente'), 'invitacion encolo correo con ref_id');

-- 3. Intento de reenvío mientras está pendiente -> rechazado
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err('select owner_resend_team_invitation(''11111111-2222-3333-4444-555555555555'')') like 'Ya hay un correo de invitación pendiente%', 'no permite reenvio mientras hay pendiente');

-- 4. No-dueño no puede reenviar
select pg_temp.as_user(:'non_owner');
select pg_temp.check(pg_temp.err('select owner_resend_team_invitation(''11111111-2222-3333-4444-555555555555'')') like 'Solo un dueño puede reenviar invitaciones%', 'no-dueño rechazado');
reset role;

-- 5. Procesar el primer envío
set role postgres;
select public.mail_claim(1)->0 as job \gset
select pg_temp.check((public.mail_prepare((:'job'::jsonb->>'id')::uuid, (:'job'::jsonb->>'lease')::uuid)->'invite'->>'role') = 'rrpp', 'mail_prepare trae rol rrpp');
select public.mail_done((:'job'::jsonb->>'id')::uuid, (:'job'::jsonb->>'lease')::uuid, true, null, 'resend-test-id');
reset role;

-- 6. Reenvío inmediato tras envío -> rechazado por cooldown de 2 minutos
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err('select owner_resend_team_invitation(''11111111-2222-3333-4444-555555555555'')') like 'Esperá un momento antes de reenviar%', 'rechazado por cooldown');

-- 7. Simular paso del tiempo (> 2 minutos)
reset role;
update mail_outbox set created_at = now() - interval '3 minutes' where ref_id = '11111111-2222-3333-4444-555555555555';

-- 8. Owner ahora sí puede reenviar
set role authenticated;
select pg_temp.as_user(:'owner');
select owner_resend_team_invitation('11111111-2222-3333-4444-555555555555');
reset role;

select pg_temp.check((select count(*) = 2 from mail_outbox where kind = 'equipo' and ref_id = '11111111-2222-3333-4444-555555555555'), 'se encolo el segundo intento');
select pg_temp.check((select count(*) = 1 from mail_outbox where kind = 'equipo' and ref_id = '11111111-2222-3333-4444-555555555555' and status = 'pendiente'), 'el reenvio queda pendiente');
select pg_temp.check(exists (select 1 from audit_log where event_id = :'ev' and action = 'invitacion.reenviada' and entity_id = '11111111-2222-3333-4444-555555555555'), 'audit_log registro invitacion.reenviada');

-- 9. Si la invitación se revoca / cancela, mail_prepare la omite
update event_invitations set revoked_at = now() where id = '11111111-2222-3333-4444-555555555555';
select public.mail_claim(1)->0 as job2 \gset
select pg_temp.check(public.mail_prepare((:'job2'::jsonb->>'id')::uuid, (:'job2'::jsonb->>'lease')::uuid) is null, 'invitacion cancelada se omite en prepare');
select pg_temp.check((select status = 'omitido' from mail_outbox where id = (:'job2'::jsonb->>'id')::uuid), 'el correo cancelado queda en status omitido');

-- 10. Reenviar invitación cancelada -> rechazado
set role authenticated;
select pg_temp.as_user(:'owner');
select pg_temp.check(pg_temp.err('select owner_resend_team_invitation(''11111111-2222-3333-4444-555555555555'')') like 'La invitación fue cancelada%', 'no reenvia canceladas');

\echo 'OK: reenvío seguro de invitaciones del equipo'
