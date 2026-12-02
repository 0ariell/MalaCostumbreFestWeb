-- APLICADA en Supabase el 15/10 desde el SQL Editor (el conector cortaba a los 60 s).
-- Disparadores de los mails de transferencia, reserva vencida, devolución, arrepentimiento y equipo.
-- Las funciones van en 20261014233313; acá solo los CREATE TRIGGER.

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
