-- APLICADA en Supabase el 14/10 (versión 20261014233313) con el conector.
-- Mails completos, parte 3a: qué cambio dispara cada mail (las funciones; los disparadores van aparte).

-- Órdenes: además de la compra pagada, la transferencia pendiente, la reserva vencida y la devolución.
create or replace function private.trg_mail_order() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_changed boolean := tg_op = 'INSERT' or old.status is distinct from new.status;
begin
  if new.status = 'pagada' and v_changed then
    perform private.mail_enqueue(new.event_id, 'compra', new.buyer_email, new.id, null, 'compra:' || new.id);
  elsif new.status = 'pendiente' and new.pay_method = 'transferencia'
        and (tg_op = 'INSERT' or old.pay_method is distinct from new.pay_method) then
    perform private.mail_enqueue(new.event_id, 'transferencia', new.buyer_email, new.id, null, 'transferencia:' || new.id);
  elsif new.status = 'expirada' and v_changed and new.pay_method = 'transferencia' then
    perform private.mail_enqueue(new.event_id, 'vencida', new.buyer_email, new.id, null, 'vencida:' || new.id);
  elsif new.status = 'reembolsada' and v_changed then
    perform private.mail_enqueue(new.event_id, 'devolucion', new.buyer_email, new.id, null, 'devolucion:' || new.id);
  end if;
  return null;
end $$;

-- Arrepentimiento: recibido y resuelto.
create or replace function private.trg_mail_regret() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'INSERT' then
    perform private.mail_enqueue(new.event_id, 'arrepentimiento', new.email, new.order_id, null, 'arrepentimiento:' || new.id);
  elsif new.status <> 'pendiente' and old.status is distinct from new.status then
    perform private.mail_enqueue(new.event_id, 'arrepentimiento_resuelto', new.email, new.order_id, null,
      'arrepentimiento_resuelto:' || new.id || ':' || new.status);
  end if;
  update mail_outbox set ref_id = new.id where dedupe in ('arrepentimiento:' || new.id, 'arrepentimiento_resuelto:' || new.id || ':' || new.status) and ref_id is null;
  return null;
end $$;

-- Equipo: aviso a quien sumaron (con o sin cuenta).
create or replace function private.trg_mail_invitation() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform private.mail_enqueue(new.event_id, 'equipo', new.email, null, null, 'equipo:' || new.id);
  update mail_outbox set ref_id = new.id where dedupe = 'equipo:' || new.id and ref_id is null;
  return null;
end $$;

revoke all on function private.trg_mail_order(), private.trg_mail_regret(), private.trg_mail_invitation() from public, anon, authenticated;
