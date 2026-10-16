-- =============================================================================
-- Reenvío seguro de invitaciones del equipo y preparación completa del correo
-- =============================================================================

set local lock_timeout = '15s';

-- 1. mail_enqueue con soporte para p_ref_id opcional
create or replace function private.mail_enqueue(
  p_event uuid,
  p_kind text,
  p_email text,
  p_order uuid,
  p_pass uuid,
  p_dedupe text,
  p_ref_id uuid default null
) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then return false; end if;
  insert into mail_outbox(event_id, kind, to_email, order_id, pass_id, dedupe, ref_id)
    values(p_event, p_kind, v_email, p_order, p_pass, p_dedupe, p_ref_id)
    on conflict(dedupe) do nothing returning id into v_id;
  if v_id is not null then perform private.mail_kick(); end if;
  return v_id is not null;
end $$;
revoke all on function private.mail_enqueue(uuid, text, text, uuid, uuid, text, uuid) from public, anon, authenticated;

-- 2. El trigger de invitaciones encola con ref_id de forma atómica
create or replace function private.trg_mail_invitation() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform private.mail_enqueue(new.event_id, 'equipo', new.email, null, null, 'equipo:' || new.id, new.id);
  return null;
end $$;
revoke all on function private.trg_mail_invitation() from public, anon, authenticated;

-- 3. mail_prepare verifica si la invitación fue cancelada o revocada
create or replace function public.mail_prepare(p_id uuid, p_lease uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r mail_outbox; v_passes jsonb; v_name text; v_ev events; v_o orders; v_extra jsonb := '{}'::jsonb; v_skip text;
  v_reg regret_requests; v_inv event_invitations; v_rem event_reminders; v_kind text;
begin
  select * into r from mail_outbox where id = p_id and lease = p_lease and status = 'enviando' and next_try_at > now() for update;
  if not found then return null; end if;
  v_kind := r.kind;
  select * into v_ev from events where id = r.event_id;
  if r.order_id is not null then select * into v_o from orders where id = r.order_id; end if;

  if r.kind = 'prueba' and r.dedupe like 'recordatorio:%' then
    select * into v_rem from event_reminders where id = r.ref_id;
    if v_rem.id is null or v_rem.completed_at is not null or v_rem.cancelled_at is not null or v_ev.status = 'finalizado' then
      v_skip := 'El recordatorio ya no está activo.';
    else
      select p.name into v_name from profiles p where lower(p.email) = r.to_email limit 1;
      v_kind := 'recordatorio';
      v_extra := jsonb_build_object('reminder', jsonb_build_object('title', v_rem.title, 'detail', v_rem.detail, 'remind_at', v_rem.remind_at));
    end if;
  elsif r.kind = 'compra' then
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
    if v_inv.id is null or v_inv.revoked_at is not null then
      v_skip := 'La invitación se canceló.';
    else
      v_name := nullif(v_inv.name, '');
      v_extra := jsonb_build_object('invite', jsonb_build_object('role', v_inv.role::text,
        'has_account', exists (select 1 from profiles p where lower(p.email) = r.to_email)));
    end if;
  else
    select p.name into v_name from profiles p where lower(p.email) = r.to_email limit 1;
  end if;

  if v_skip is not null or (v_passes is not null and exists (select 1 from jsonb_array_elements(v_passes) x where x->>'token' is null)) then
    update mail_outbox set status = 'omitido', last_error = coalesce(v_skip, 'Las entradas cambiaron de titular o ya no son válidas.'), lease = null where id = r.id;
    return null;
  end if;
  return jsonb_build_object('id', r.id, 'kind', v_kind, 'to', r.to_email, 'name', v_name, 'passes', coalesce(v_passes, '[]'::jsonb),
    'event', jsonb_build_object('name', v_ev.name, 'starts_at', v_ev.starts_at, 'venue', v_ev.venue, 'address', v_ev.address, 'doors_open', v_ev.doors_open)) || v_extra;
end $$;
revoke all on function public.mail_prepare(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mail_prepare(uuid, uuid) to service_role;

-- 4. RPC segura para que el Owner reenvíe invitaciones pendientes
create or replace function public.owner_resend_team_invitation(p_invitation uuid)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_inv event_invitations;
  v_caller uuid := auth.uid();
  v_dedupe text;
  v_enqueued boolean;
begin
  if v_caller is null then
    raise exception 'Ingresá para reenviar.' using errcode = '42501';
  end if;

  select * into v_inv from event_invitations where id = p_invitation for update;
  if not found then
    raise exception 'No encontramos esa invitación.' using errcode = '22023';
  end if;

  if not private.is_owner(v_inv.event_id) then
    raise exception 'Solo un dueño puede reenviar invitaciones.' using errcode = '42501';
  end if;

  if v_inv.revoked_at is not null then
    raise exception 'La invitación fue cancelada.' using errcode = '22023';
  end if;

  if v_inv.accepted_at is not null then
    raise exception 'La persona ya aceptó la invitación y tiene acceso.' using errcode = '22023';
  end if;

  -- Comprobar que no exista otro envío de esa invitación todavía pendiente o en proceso
  if exists (
    select 1 from mail_outbox
    where kind = 'equipo' and ref_id = v_inv.id and status in ('pendiente', 'enviando')
  ) then
    raise exception 'Ya hay un correo de invitación pendiente de envío.' using errcode = '22023';
  end if;

  -- Aplicar un cooldown razonable de 2 minutos para evitar abuso
  if exists (
    select 1 from mail_outbox
    where kind = 'equipo' and ref_id = v_inv.id and created_at > now() - interval '2 minutes'
  ) then
    raise exception 'Esperá un momento antes de reenviar la invitación.' using errcode = '22023';
  end if;

  v_dedupe := 'equipo:' || v_inv.id || ':reenvio:' || gen_random_uuid();
  v_enqueued := private.mail_enqueue(
    v_inv.event_id,
    'equipo',
    v_inv.email,
    null,
    null,
    v_dedupe,
    v_inv.id
  );

  if not v_enqueued then
    raise exception 'La invitación no tiene un mail válido.' using errcode = '22023';
  end if;

  perform private.audit(
    v_inv.event_id,
    'invitacion.reenviada',
    'event_invitations',
    v_inv.id::text,
    jsonb_build_object('email', v_inv.email, 'rol', v_inv.role::text)
  );

  return jsonb_build_object('ok', true, 'email', v_inv.email, 'role', v_inv.role::text);
end $$;

revoke all on function public.owner_resend_team_invitation(uuid) from public, anon;
grant execute on function public.owner_resend_team_invitation(uuid) to authenticated;
