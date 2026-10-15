-- PENDIENTE: disparadores de los mails de transferencia, arrepentimiento y equipo.
-- Las funciones ya están aplicadas (20261014233313). Al crearlos desde el conector la operación se corta por tiempo
-- (60 s) sin aplicar nada; probar desde el SQL Editor de Supabase o en un momento sin tráfico.

set local lock_timeout = '10s';
drop trigger if exists mail_on_paid on public.orders;
create trigger mail_on_paid after insert or update of status, pay_method on public.orders
  for each row execute function private.trg_mail_order();
drop trigger if exists mail_on_regret on public.regret_requests;
create trigger mail_on_regret after insert or update of status on public.regret_requests
  for each row execute function private.trg_mail_regret();
drop trigger if exists mail_on_invitation on public.event_invitations;
create trigger mail_on_invitation after insert on public.event_invitations
  for each row execute function private.trg_mail_invitation();
