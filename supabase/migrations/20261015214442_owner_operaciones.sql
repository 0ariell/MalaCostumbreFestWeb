-- Centro de operación del owner: incidentes, recordatorios y cierre del evento.
-- Las escrituras pasan por RPC y las tablas quedan cerradas por RLS a dueños del evento.

create table if not exists public.event_incidents (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  title text not null,
  detail text not null default '',
  severity text not null default 'media' check (severity in ('baja', 'media', 'alta')),
  created_by uuid not null references public.profiles(id),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists event_incidents_open_idx on public.event_incidents(event_id, severity, created_at desc) where resolved_at is null;
alter table public.event_incidents enable row level security;
grant select on public.event_incidents to authenticated;

do $do$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'event_incidents' and policyname = 'owner ve incidentes') then
    create policy "owner ve incidentes" on public.event_incidents for select to authenticated
      using ((select private.is_owner(event_id)));
  end if;
end $do$;
create table if not exists public.event_reminders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  title text not null,
  detail text not null default '',
  recipient_email text not null,
  remind_at timestamptz not null,
  created_by uuid not null references public.profiles(id),
  completed_at timestamptz,
  completed_by uuid references public.profiles(id),
  cancelled_at timestamptz,
  queued_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists event_reminders_due_idx on public.event_reminders(remind_at)
  where completed_at is null and cancelled_at is null and queued_at is null;
alter table public.event_reminders enable row level security;
grant select on public.event_reminders to authenticated;

do $do$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'event_reminders' and policyname = 'owner ve recordatorios') then
    create policy "owner ve recordatorios" on public.event_reminders for select to authenticated
      using ((select private.is_owner(event_id)));
  end if;
end $do$;

alter table public.event_invitations add column if not exists revoked_at timestamptz;

do $do$ begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.event_incidents'::regclass and tgname = 'event_incidents_touch') then
    create trigger event_incidents_touch before update on public.event_incidents
      for each row execute function private.trg_touch();
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.event_reminders'::regclass and tgname = 'event_reminders_touch') then
    create trigger event_reminders_touch before update on public.event_reminders
      for each row execute function private.trg_touch();
  end if;
end $do$;

-- Una invitación retirada al cerrar el evento nunca puede reactivar un acceso.
create or replace function private.apply_invitations(p_user uuid, p_email text, p_event uuid default null) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare inv record; v_name text; v_code text; n int := 0;
begin
  select name into v_name from profiles where id = p_user;
  for inv in select * from event_invitations
             where email = lower(btrim(p_email)) and accepted_at is null and revoked_at is null
               and (p_event is null or event_id = p_event)
             for update loop
    insert into event_roles (user_id, event_id, role, parent_id, active)
    values (p_user, inv.event_id, inv.role, inv.parent_id, true)
    on conflict (user_id, event_id, role) do update set active = true, parent_id = coalesce(excluded.parent_id, event_roles.parent_id);
    if inv.role in ('rrpp', 'organizador') and not exists (select 1 from promoters where user_id = p_user and event_id = inv.event_id) then
      v_code := private.unique_promoter_code(inv.event_id, coalesce(nullif(v_name, ''), nullif(inv.name, ''), split_part(p_email, '@', 1)));
      insert into promoters (user_id, event_id, code, slug) values (p_user, inv.event_id, v_code, lower(v_code));
    end if;
    update event_invitations set accepted_at = now(), accepted_user = p_user where id = inv.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.apply_invitations(uuid, text, uuid) from public, anon, authenticated;

create or replace function public.owner_incident_create(p_event uuid, p_title text, p_detail text default '', p_severity text default 'media')
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_title text := btrim(coalesce(p_title, '')); v_detail text := btrim(coalesce(p_detail, ''));
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar incidentes.' using errcode = '42501'; end if;
  if length(v_title) < 3 or length(v_title) > 120 then raise exception 'El título debe tener entre 3 y 120 caracteres.' using errcode = '22023'; end if;
  if length(v_detail) > 1000 then raise exception 'El detalle es demasiado largo.' using errcode = '22023'; end if;
  if p_severity not in ('baja', 'media', 'alta') then raise exception 'Prioridad inválida.' using errcode = '22023'; end if;
  insert into event_incidents(event_id, title, detail, severity, created_by)
    values (p_event, v_title, v_detail, p_severity, auth.uid()) returning id into v_id;
  perform private.audit(p_event, 'incidente.creado', 'event_incidents', v_id::text,
    jsonb_build_object('titulo', v_title, 'prioridad', p_severity));
  return v_id;
end $$;

create or replace function public.owner_incident_resolve(p_incident uuid, p_resolved boolean default true)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_event uuid;
begin
  select event_id into v_event from event_incidents where id = p_incident for update;
  if v_event is null or not private.is_owner(v_event) then raise exception 'Solo un dueño puede resolver incidentes.' using errcode = '42501'; end if;
  update event_incidents set resolved_at = case when p_resolved then now() else null end,
    resolved_by = case when p_resolved then auth.uid() else null end where id = p_incident;
  perform private.audit(v_event, case when p_resolved then 'incidente.resuelto' else 'incidente.reabierto' end,
    'event_incidents', p_incident::text, '{}'::jsonb);
end $$;

create or replace function public.owner_reminder_create(p_event uuid, p_title text, p_detail text, p_remind_at timestamptz, p_recipient_email text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_title text := btrim(coalesce(p_title, '')); v_detail text := btrim(coalesce(p_detail, ''));
  v_email text := lower(btrim(coalesce(p_recipient_email, ''))); v_starts timestamptz; v_status event_status;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede crear recordatorios.' using errcode = '42501'; end if;
  select starts_at, status into v_starts, v_status from events where id = p_event for update;
  if v_status = 'finalizado' then raise exception 'El evento ya está finalizado.' using errcode = '22023'; end if;
  if length(v_title) < 3 or length(v_title) > 120 then raise exception 'El título debe tener entre 3 y 120 caracteres.' using errcode = '22023'; end if;
  if length(v_detail) > 1000 then raise exception 'El detalle es demasiado largo.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if p_remind_at is null or p_remind_at >= v_starts then raise exception 'El recordatorio tiene que ser antes del evento.' using errcode = '22023'; end if;
  insert into event_reminders(event_id, title, detail, recipient_email, remind_at, created_by)
    values (p_event, v_title, v_detail, v_email, p_remind_at, auth.uid()) returning id into v_id;
  perform private.audit(p_event, 'recordatorio.creado', 'event_reminders', v_id::text,
    jsonb_build_object('titulo', v_title, 'fecha', p_remind_at, 'destinatario', v_email));
  return v_id;
end $$;

create or replace function public.owner_reminder_complete(p_reminder uuid, p_completed boolean default true)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_event uuid;
begin
  select event_id into v_event from event_reminders where id = p_reminder for update;
  if v_event is null or not private.is_owner(v_event) then raise exception 'Solo un dueño puede completar recordatorios.' using errcode = '42501'; end if;
  update event_reminders set completed_at = case when p_completed then now() else null end,
    completed_by = case when p_completed then auth.uid() else null end where id = p_reminder;
  perform private.audit(v_event, case when p_completed then 'recordatorio.completado' else 'recordatorio.reabierto' end,
    'event_reminders', p_reminder::text, '{}'::jsonb);
end $$;

-- Usa el tipo interno "prueba" para conservar el contrato de la bandeja existente;
-- mail_prepare lo convierte a "recordatorio" para el trabajador.
create or replace function private.enqueue_due_event_reminders() returns int
language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0;
begin
  insert into mail_outbox(event_id, kind, to_email, ref_id, dedupe)
  select r.event_id, 'prueba', r.recipient_email, r.id, 'recordatorio:' || r.id
    from event_reminders r join events e on e.id = r.event_id
   where r.remind_at <= now() and r.completed_at is null and r.cancelled_at is null and r.queued_at is null
     and e.status <> 'finalizado'
  on conflict (dedupe) do nothing;
  get diagnostics n = row_count;
  update event_reminders r set queued_at = now()
   where r.queued_at is null and exists (select 1 from mail_outbox m where m.dedupe = 'recordatorio:' || r.id);
  if n > 0 then perform private.mail_kick(); end if;
  return n;
end $$;
revoke all on function private.enqueue_due_event_reminders() from public, anon, authenticated;

-- mail_prepare conserva todos los mails actuales y suma el contenido del recordatorio.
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
    if v_inv.id is null then v_skip := 'La invitación se canceló.';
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

create or replace function private.mail_tick() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform private.enqueue_due_event_reminders();
  if exists(select 1 from mail_outbox where status in ('pendiente','enviando') and next_try_at<=now())
     or exists(select 1 from private.mail_state where checked_at is null or checked_at<now()-interval '5 minutes') then
    perform private.mail_kick();
  end if;
end $$;
revoke all on function private.mail_tick() from public, anon, authenticated;

create or replace function public.owner_operations(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_result jsonb;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede ver la operación.' using errcode = '42501'; end if;
  with automatic as (
    select 'mail:' || m.id as id, 'correo'::text as kind,
      case when m.status = 'error' then 'Correo que no salió' else 'Correo demorado' end as title,
      concat(m.to_email, case when m.last_error is not null then ' · ' || m.last_error else '' end) as detail,
      case when m.status = 'error' then 'alta' else 'media' end as severity,
      m.created_at, '/panel/operacion'::text as href
      from mail_outbox m where m.event_id = p_event and
        (m.status = 'error' or (m.status in ('pendiente','enviando') and m.next_try_at < now() - interval '10 minutes'))
    union all
    select 'pago:' || p.provider_payment_id, 'pago', 'Pago para revisar',
      concat(o.buyer_name, ' · cobrado $', round(p.amount)::int, ' · compra $', o.total), 'alta',
      coalesce(p.approved_at, p.created_at), '/panel/compradores'
      from payment_attempts p join orders o on o.id = p.order_id
     where p.event_id = p_event and p.provider = 'mercadopago' and p.status = 'approved'
       and (round(p.amount) <> o.total or o.mp_payment_id is distinct from p.provider_payment_id or o.status not in ('pagada','reembolsada'))
    union all
    select 'entrada:' || o.id, 'pago', 'Compra pagada sin entrada',
      concat(o.buyer_name, ' · compra ', coalesce(o.short_code, left(o.id::text, 8))), 'alta',
      coalesce(o.paid_at, o.created_at), '/panel/compradores'
      from orders o where o.event_id = p_event and o.status = 'pagada'
       and not exists (select 1 from tickets t where t.order_id = o.id)
    union all
    select 'arrepentimiento:' || r.id, 'arrepentimiento', 'Pedido de arrepentimiento',
      concat(r.name, ' · ', r.code, case when not r.in_term then ' · fuera de plazo' else '' end),
      case when r.in_term then 'alta' else 'media' end, r.created_at, '/panel/compradores'
      from regret_requests r where r.event_id = p_event and r.status = 'pendiente'
    union all
    select 'transferencia:' || o.id, 'transferencia', 'Transferencia avisada',
      concat(o.buyer_name, ' · ', coalesce(o.short_code, left(o.id::text, 8)), ' · $', o.total), 'media',
      o.transfer_reported_at, '/panel/ventas'
      from orders o where o.event_id = p_event and o.status = 'pendiente' and o.pay_method = 'transferencia' and o.transfer_reported_at is not null
  ), manual as (
    select i.id::text as id, 'manual'::text as kind, i.title, i.detail, i.severity, i.created_at,
      null::text as href, true as manual, i.resolved_at
      from event_incidents i where i.event_id = p_event order by i.created_at desc limit 100
  ), incidents as (
    select id, kind, title, detail, severity, created_at, href, false as manual, null::timestamptz as resolved_at from automatic
    union all select id, kind, title, detail, severity, created_at, href, manual, resolved_at from manual
  )
  select jsonb_build_object(
    'event', jsonb_build_object('name', e.name, 'status', e.status, 'starts_at', e.starts_at),
    'incidents', coalesce((select jsonb_agg(to_jsonb(x) order by (x.resolved_at is null) desc,
      case x.severity when 'alta' then 1 when 'media' then 2 else 3 end, x.created_at desc) from incidents x), '[]'::jsonb),
    'reminders', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'detail', r.detail,
      'recipient_email', r.recipient_email, 'remind_at', r.remind_at, 'completed_at', r.completed_at,
      'cancelled_at', r.cancelled_at, 'queued_at', r.queued_at) order by (r.completed_at is null and r.cancelled_at is null) desc, r.remind_at)
      from event_reminders r where r.event_id = p_event), '[]'::jsonb),
    'active_non_owner_accesses', (select count(*) from event_roles r where r.event_id = p_event and r.active and r.role in ('organizador','rrpp','puerta','barra')),
    'pending_invitations', (select count(*) from event_invitations i where i.event_id = p_event and i.accepted_at is null and i.revoked_at is null)
  ) into v_result from events e where e.id = p_event;
  return v_result;
end $$;

create or replace function public.owner_close_event(p_event uuid, p_confirmation text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_event events; v_roles int := 0; v_invites int := 0; v_reminders int := 0;
begin
  select * into v_event from events where id = p_event for update;
  if v_event.id is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede finalizar el evento.' using errcode = '42501'; end if;
  if p_confirmation is distinct from 'FINALIZAR ' || v_event.name then raise exception 'La confirmación no coincide.' using errcode = '22023'; end if;
  if v_event.status <> 'finalizado' then
    update events set status = 'finalizado' where id = p_event;
    update event_roles set active = false where event_id = p_event and active and role in ('organizador','rrpp','puerta','barra');
    get diagnostics v_roles = row_count;
    update event_invitations set revoked_at = now() where event_id = p_event and accepted_at is null and revoked_at is null;
    get diagnostics v_invites = row_count;
    update event_reminders set cancelled_at = now() where event_id = p_event and completed_at is null and cancelled_at is null;
    get diagnostics v_reminders = row_count;
    perform private.audit(p_event, 'evento.finalizado', 'events', p_event::text,
      jsonb_build_object('accesos_retirados', v_roles, 'invitaciones_retiradas', v_invites, 'recordatorios_cancelados', v_reminders));
  end if;
  return jsonb_build_object('accesses_revoked', v_roles, 'invitations_revoked', v_invites, 'reminders_cancelled', v_reminders);
end $$;

revoke all on function public.owner_incident_create(uuid,text,text,text), public.owner_incident_resolve(uuid,boolean),
  public.owner_reminder_create(uuid,text,text,timestamptz,text), public.owner_reminder_complete(uuid,boolean),
  public.owner_operations(uuid), public.owner_close_event(uuid,text) from public, anon;
grant execute on function public.owner_incident_create(uuid,text,text,text), public.owner_incident_resolve(uuid,boolean),
  public.owner_reminder_create(uuid,text,text,timestamptz,text), public.owner_reminder_complete(uuid,boolean),
  public.owner_operations(uuid), public.owner_close_event(uuid,text) to authenticated;

-- Si pg_cron existe, el mismo tick de correos encola y manda los recordatorios cada minuto.
do $do$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('recordatorios-evento', '* * * * *', 'select private.enqueue_due_event_reminders()');
  end if;
end $do$;

