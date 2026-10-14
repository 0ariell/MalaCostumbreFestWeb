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
drop trigger if exists mail_on_paid on public.orders;
create trigger mail_on_paid after insert or update of status, pay_method on public.orders
  for each row execute function private.trg_mail_order();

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
drop trigger if exists mail_on_regret on public.regret_requests;
create trigger mail_on_regret after insert or update of status on public.regret_requests
  for each row execute function private.trg_mail_regret();

-- Equipo: aviso a quien sumaron (con o sin cuenta).
create or replace function private.trg_mail_invitation() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform private.mail_enqueue(new.event_id, 'equipo', new.email, null, null, 'equipo:' || new.id);
  update mail_outbox set ref_id = new.id where dedupe = 'equipo:' || new.id and ref_id is null;
  return null;
end $$;
drop trigger if exists mail_on_invitation on public.event_invitations;
create trigger mail_on_invitation after insert on public.event_invitations
  for each row execute function private.trg_mail_invitation();

-- Lo que cada mail necesita, calculado en el momento de mandarlo (si cambió, se omite).
create or replace function public.mail_prepare(p_id uuid, p_lease uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r mail_outbox; v_passes jsonb; v_name text; v_ev events; v_o orders; v_extra jsonb := '{}'::jsonb; v_skip text;
  v_reg regret_requests; v_inv event_invitations;
begin
  select * into r from mail_outbox where id = p_id and lease = p_lease and status = 'enviando' and next_try_at > now() for update;
  if not found then return null; end if;
  select * into v_ev from events where id = r.event_id;
  if r.order_id is not null then select * into v_o from orders where id = r.order_id; end if;

  if r.kind = 'compra' then
    select o.buyer_name, (select jsonb_agg(private.mail_pass(l.id) order by l.id) from tickets l
      where l.order_id = o.id and l.id = coalesce(l.pass_id, l.id) and l.status = 'valida' and lower(btrim(l.holder_email)) = r.to_email)
      into v_name, v_passes from orders o where o.id = r.order_id and o.status = 'pagada';
    if v_passes is null then v_skip := 'Las entradas cambiaron de titular o ya no son válidas.'; end if;
  elsif r.kind in ('recibida', 'reenvio') then
    select l.holder_name, jsonb_build_array(private.mail_pass(l.id)) into v_name, v_passes from tickets l
      where l.id = r.pass_id and l.id = coalesce(l.pass_id, l.id) and l.status = 'valida' and lower(btrim(l.holder_email)) = r.to_email
      and (r.kind <> 'recibida' or r.dedupe = 'recibida:' || private.qr_static(l.id));
    if v_passes is null then v_skip := 'Las entradas cambiaron de titular o ya no son válidas.'; end if;
  elsif r.kind = 'transferencia' then
    -- Solo si sigue esperando el pago (si ya se confirmó o venció, este mail no sirve).
    if v_o.id is null or v_o.status <> 'pendiente' or v_o.pay_method <> 'transferencia' then v_skip := 'La compra ya no espera la transferencia.';
    else
      v_name := v_o.buyer_name;
      v_extra := jsonb_build_object('order', jsonb_build_object('id', v_o.id, 'code', v_o.short_code, 'total', v_o.total, 'reserved_until', v_o.reserved_until,
        'items', (select string_agg(i.quantity || '× ' || tt.name, ', ' order by tt.sort_order) from order_items i join ticket_types tt on tt.id = i.ticket_type_id where i.order_id = v_o.id),
        'alias', v_ev.settings->>'transfer_alias', 'holder', v_ev.settings->>'transfer_holder', 'bank', v_ev.settings->>'transfer_bank', 'cbu', v_ev.settings->>'transfer_cbu'));
    end if;
  elsif r.kind in ('vencida', 'devolucion') then
    if v_o.id is null or (r.kind = 'vencida' and v_o.status <> 'expirada') or (r.kind = 'devolucion' and v_o.status <> 'reembolsada') then
      v_skip := 'La compra cambió de estado.';
    else
      v_name := v_o.buyer_name;
      v_extra := jsonb_build_object('order', jsonb_build_object('code', v_o.short_code, 'total', v_o.total,
        'items', (select string_agg(i.quantity || '× ' || tt.name, ', ' order by tt.sort_order) from order_items i join ticket_types tt on tt.id = i.ticket_type_id where i.order_id = v_o.id)));
    end if;
  elsif r.kind in ('arrepentimiento', 'arrepentimiento_resuelto') then
    select * into v_reg from regret_requests where id = r.ref_id;
    if v_reg.id is null then v_skip := 'El pedido ya no existe.';
    else
      v_name := v_reg.name;
      v_extra := jsonb_build_object('regret', jsonb_build_object('code', v_reg.code, 'status', v_reg.status, 'note', v_reg.note, 'in_term', v_reg.in_term, 'order', v_reg.order_ref));
    end if;
  elsif r.kind = 'equipo' then
    select * into v_inv from event_invitations where id = r.ref_id;
    if v_inv.id is null then v_skip := 'La invitación se canceló.';
    else
      v_name := nullif(v_inv.name, '');
      v_extra := jsonb_build_object('invite', jsonb_build_object('role', v_inv.role::text,
        'has_account', exists (select 1 from profiles p where lower(p.email) = r.to_email)));
    end if;
  else  -- prueba
    select p.name into v_name from profiles p where lower(p.email) = r.to_email limit 1;
  end if;

  if v_skip is not null or (v_passes is not null and exists (select 1 from jsonb_array_elements(v_passes) x where x->>'token' is null)) then
    update mail_outbox set status = 'omitido', last_error = coalesce(v_skip, 'Las entradas cambiaron de titular o ya no son válidas.'), lease = null where id = r.id;
    return null;
  end if;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'to', r.to_email, 'name', v_name, 'passes', coalesce(v_passes, '[]'::jsonb),
    'event', jsonb_build_object('name', v_ev.name, 'starts_at', v_ev.starts_at, 'venue', v_ev.venue, 'address', v_ev.address, 'doors_open', v_ev.doors_open)) || v_extra;
end $$;
revoke all on function public.mail_prepare(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mail_prepare(uuid, uuid) to service_role;

-- El trabajador (y el de mails de cuenta) leen remitente, sitio y casilla de respuestas de acá.
create or replace function public.mail_worker_config() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('enabled', enabled, 'sender', sender, 'siteUrl', site_url, 'replyTo', reply_to) from private.mail_state where id = 1
$$;
revoke all on function public.mail_worker_config() from public, anon, authenticated;
grant execute on function public.mail_worker_config() to service_role;

-- Panel: casilla donde llegan las respuestas a los mails (solo dueños). Vacío = sin casilla.
create or replace function public.mail_set_reply_to(p_event uuid, p_email text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede hacer esto.' using errcode = '42501'; end if;
  if v is not null and v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  update private.mail_state set reply_to = v where id = 1;
  return v;
end $$;
revoke all on function public.mail_set_reply_to(uuid, text) from public, anon;
grant execute on function public.mail_set_reply_to(uuid, text) to authenticated;

create or replace function public.mail_status(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede ver esto.' using errcode = '42501'; end if;
  return (select jsonb_build_object('configured', configured, 'checked_at', checked_at, 'last_error', last_error, 'reply_to', reply_to,
    'sent', (select count(*) from mail_outbox where event_id = p_event and status = 'enviado'),
    'pending', (select count(*) from mail_outbox where event_id = p_event and status in ('pendiente', 'enviando')),
    'failed', (select count(*) from mail_outbox where event_id = p_event and status = 'error'),
    'last_sent_at', (select max(sent_at) from mail_outbox where event_id = p_event),
    'last_failure', (select jsonb_build_object('to', to_email, 'error', last_error, 'at', created_at) from mail_outbox
      where event_id = p_event and status = 'error' order by created_at desc limit 1)) from private.mail_state where id = 1);
end $$;

revoke all on function private.trg_mail_order(), private.trg_mail_regret(), private.trg_mail_invitation() from public, anon, authenticated;
