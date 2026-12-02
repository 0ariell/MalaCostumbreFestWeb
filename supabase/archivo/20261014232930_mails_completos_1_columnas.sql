-- APLICADA en Supabase el 14/10 (versión 20261014232930) con el conector.
-- Todos los mails que la gente necesita, por la misma bandeja (mail_outbox) y el mismo trabajador.
--   transferencia            al elegir transferencia: alias, monto, código y hasta cuándo.
--   vencida                  la reserva por transferencia venció o no se confirmó: el lugar se liberó.
--   devolucion               se devolvió la plata: las entradas de esa compra ya no sirven.
--   arrepentimiento          pedido de arrepentimiento recibido, con su código.
--   arrepentimiento_resuelto el pedido se resolvió (aceptado o rechazado), con la nota del dueño.
--   equipo                   te sumaron al equipo: qué rol y cómo entrar.
-- Y la casilla para respuestas (reply_to): el dueño la configura desde el panel.

-- Si otra tarea tiene tomada una tabla, mejor fallar rápido y reintentar que quedar esperando.
set local lock_timeout = '15s';

alter table public.mail_outbox drop constraint if exists mail_outbox_kind_check;
alter table public.mail_outbox add constraint mail_outbox_kind_check check (kind in (
  'compra', 'recibida', 'reenvio', 'prueba',
  'transferencia', 'vencida', 'devolucion', 'arrepentimiento', 'arrepentimiento_resuelto', 'equipo'));
alter table public.mail_outbox add column if not exists ref_id uuid;
alter table private.mail_state add column if not exists reply_to text;

