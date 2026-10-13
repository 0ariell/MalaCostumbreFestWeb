-- =============================================================================
-- Hacerte dueño (owner) del evento · se corre UNA sola vez, a mano.
--
-- Por qué a mano: nadie puede volverse owner desde la web (es a propósito).
-- El primer owner lo crea quien tiene acceso a Supabase. Los demás socios se
-- agregan después desde el panel (Accesos del equipo) o con este mismo script.
--
-- Pasos:
--   1. Registrate en la web (/registro) y confirmá el mail.
--   2. Entrá a supabase.com → tu proyecto → SQL Editor → New query.
--   3. Pegá esto, cambiá TU_MAIL por el mail con el que te registraste y tocá Run.
--   4. Tiene que decir "1 row". Si dice "0 rows", el mail no coincide o no confirmaste.
--   5. Cerrá sesión en la web y volvé a entrar: vas a ver el panel completo.
-- =============================================================================
insert into public.event_roles (user_id, event_id, role, active)
select u.id, 'd7138412-78d0-4091-831a-7864c674dc00', 'owner', true
from auth.users u
where lower(u.email) = lower('TU_MAIL') and u.email_confirmed_at is not null
on conflict (user_id, event_id, role) do update set active = true
returning user_id, role;

-- Para ver quiénes son owner hoy:
-- select p.name, p.email, r.role, r.active from public.event_roles r join public.profiles p on p.id = r.user_id where r.role = 'owner';
