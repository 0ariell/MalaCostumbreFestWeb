-- Mejoras para vender más antes del 16/01 (OK del dueño, 28/12/2026; decisión 028).
--  1. Novedades: quien se registra o compra puede aceptar avisos de próximas fechas; queda cuándo lo aceptó.
--  2. Recordatorio del día anterior: un mail por persona con sus QR, la dirección y los horarios.
--  3. promoter_traffic: para los dueños, visitas, compras y última actividad de cada pública.
-- (El control de mails sin nada en cola va cada 30 minutos: plan de infraestructura, 20261228200000_rendimiento.)
-- Volver atrás:
--  - Cortar solo el recordatorio: update private.mail_state set reminder_daily_max = 0;
--  - Todo: volver a crear private.mail_tick y public.sync_auth_profile como están en 00000000000000_baseline.sql y
--    public.mail_prepare como está en 20261225230000_antes_de_la_fiesta.sql; drop function private.enqueue_buyer_reminders(),
--    public.promoter_traffic(uuid); drop trigger profiles_marketing_at on public.profiles; drop function private.trg_marketing_at(). Las columnas nuevas y el tipo
--    'vispera' de la bandeja pueden quedar: nadie más los usa.

-- 1. Novedades -------------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists marketing_opt_in_at timestamptz;
comment on column public.profiles.marketing_opt_in_at is 'Cuándo aceptó recibir novedades. La pone la base; nulo si no aceptó.';

create or replace function private.trg_marketing_at() returns trigger
 language plpgsql set search_path to ''
as $function$
begin
  if not coalesce(new.marketing_opt_in, false) then new.marketing_opt_in_at := null;
  elsif tg_op = 'INSERT' or not coalesce(old.marketing_opt_in, false) then new.marketing_opt_in_at := now();
  else new.marketing_opt_in_at := old.marketing_opt_in_at; end if;
  return new;
end $function$;
revoke all on function private.trg_marketing_at() from public, anon, authenticated;
drop trigger if exists profiles_marketing_at on public.profiles;
create trigger profiles_marketing_at before insert or update on public.profiles
  for each row execute function private.trg_marketing_at();

create or replace function public.sync_auth_profile() returns trigger
 language plpgsql security definer set search_path to ''
as $function$
begin
  insert into public.profiles (id, name, email, dni, phone, birth_date, marketing_opt_in)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1)),
          new.email, coalesce(new.raw_user_meta_data->>'dni', ''),
          nullif(new.raw_user_meta_data->>'phone', ''),
          nullif(new.raw_user_meta_data->>'birth_date', '')::date,
          coalesce(new.raw_user_meta_data->>'marketing_opt_in', '') = 'true')
  on conflict (id) do update set email = excluded.email;
  return new;
end $function$;

-- 2. Recordatorio del día anterior -----------------------------------------------------------------------------------
alter table public.mail_outbox drop constraint mail_outbox_kind_check;
alter table public.mail_outbox add constraint mail_outbox_kind_check check (kind = any (array['compra', 'recibida', 'reenvio',
  'prueba', 'transferencia', 'vencida', 'devolucion', 'arrepentimiento', 'arrepentimiento_resuelto', 'equipo', 'vispera']::text[]));

alter table private.mail_state add column if not exists reminder_daily_max integer not null default 60;
comment on column private.mail_state.reminder_daily_max is
  'Los recordatorios paran cuando la bandeja llega a esta cantidad de mails en el día (UTC, como cuenta el proveedor). El plan gratis de Resend manda 100 por día: el resto queda para compras y códigos. 0 = no mandar recordatorios.';

-- Desde el mediodía del día anterior a la noche de la fiesta hasta 2 h antes de que empiece. De a 10 por minuto, para no
-- demorar los mails de compra. A quien compró después de ese mediodía no se le manda: ya tiene el mail de su compra.
create or replace function private.enqueue_buyer_reminders() returns integer
 language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
declare v_room int; n int := 0;
begin
  if not exists (select 1 from events where not is_sandbox and status <> 'finalizado' and starts_at between now() + interval '2 hours' and now() + interval '2 days') then
    return 0;
  end if;
  select s.reminder_daily_max - (select count(*) from mail_outbox m where m.status in ('pendiente', 'enviando')
      or (m.status = 'enviado' and m.sent_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'))
    into v_room from private.mail_state s where s.id = 1;
  if coalesce(v_room, 0) <= 0 then return 0; end if;
  insert into mail_outbox (event_id, kind, to_email, dedupe)
  select x.event_id, 'vispera', x.email, x.dedupe from (
    select distinct f.id as event_id, lower(btrim(t.holder_email)) as email,
           -- Con la noche en la clave, si la fecha se corre el recordatorio sale de nuevo. El mail va resumido (md5): al borrar una cuenta no queda escrito acá.
           'vispera:' || f.id || ':' || f.night || ':' || md5(lower(btrim(t.holder_email))) as dedupe
      from (select e.id, e.starts_at, (e.starts_at at time zone 'America/Argentina/Buenos_Aires' - interval '8 hours')::date as night
              from events e where not e.is_sandbox and e.status <> 'finalizado') f
      join tickets t on t.event_id = f.id and t.status = 'valida' and t.id = coalesce(t.pass_id, t.id)
      join orders o on o.id = t.order_id and o.status = 'pagada'
     where now() >= ((f.night - 1) + time '12:00') at time zone 'America/Argentina/Buenos_Aires'
       and now() < f.starts_at - interval '2 hours'
       and coalesce(o.paid_at, o.created_at) < ((f.night - 1) + time '12:00') at time zone 'America/Argentina/Buenos_Aires'
       and t.holder_email like '%_@_%._%'
  ) x
  where not exists (select 1 from mail_outbox m where m.dedupe = x.dedupe)
  order by x.dedupe limit least(v_room, 10)
  on conflict (dedupe) do nothing;
  get diagnostics n = row_count;
  return n;
exception when others then
  -- Un problema acá no puede frenar los mails de compra (corre en el mismo minuto).
  raise warning 'recordatorio a compradores: %', sqlerrm;
  return 0;
end $function$;
revoke all on function private.enqueue_buyer_reminders() from public, anon, authenticated;

create or replace function private.mail_tick() returns void
 language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
begin
  perform private.enqueue_due_event_reminders();
  perform private.enqueue_buyer_reminders();
  if exists(select 1 from mail_outbox where status in ('pendiente','enviando') and next_try_at<=now())
     or exists(select 1 from private.mail_state where checked_at is null or checked_at<now()-interval '30 minutes') then
    perform private.mail_kick();
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.mail_prepare(p_id uuid, p_lease uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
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
    if r.kind = 'compra' and v_o.id is not null then
      v_extra := jsonb_build_object('order', jsonb_build_object('code', v_o.short_code, 'subtotal', v_o.subtotal, 'fees', v_o.fees, 'coupon', v_o.coupon_code,
        'total', coalesce(v_o.contract_total, v_o.total), 'paid', v_o.total + coalesce(v_o.balance_paid, 0),
        'balance', greatest(coalesce(v_o.contract_total, v_o.total) - v_o.total - coalesce(v_o.balance_paid, 0), 0),
        'balance_due_at', v_o.balance_due_at, 'pay_method', v_o.pay_method,
        'stage', case when r.dedupe like 'sena:%' then 'sena' when coalesce(v_o.balance_paid, 0) > 0 then 'saldo' else 'completa' end,
        'items', (select string_agg(i.quantity || '× ' || tt.name, ', ' order by tt.sort_order) from order_items i join ticket_types tt on tt.id = i.ticket_type_id where i.order_id = v_o.id)));
    end if;
  elsif r.kind = 'vispera' then
    -- Todas las entradas válidas de esa persona en la fecha, aunque sean de compras distintas.
    select min(l.holder_name), jsonb_agg(private.mail_pass(l.id) order by (tt.sector = 'extra'), l.id) into v_name, v_passes
      from tickets l join orders o on o.id = l.order_id join ticket_types tt on tt.id = l.ticket_type_id
      where l.event_id = r.event_id and l.id = coalesce(l.pass_id, l.id) and l.status = 'valida' and o.status = 'pagada'
        and lower(btrim(l.holder_email)) = r.to_email;
    if v_ev.status = 'finalizado' or v_ev.starts_at <= now() then v_skip := 'La fiesta ya empezó.';
    elsif v_ev.starts_at > now() + interval '2 days' then v_skip := 'La fecha se cambió.';
    elsif v_passes is null then v_skip := 'Las entradas cambiaron de titular o ya no son válidas.'; end if;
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
      -- Lo que se devolvió de verdad (con seña y saldo, las dos partes); sin registro de la devolución, el total de la compra.
      v_extra := jsonb_build_object('order', jsonb_build_object('code', v_o.short_code, 'total',
        case when r.kind = 'devolucion' then coalesce((select f.amount from refunds f where f.order_id = v_o.id and f.payment_id is not distinct from v_o.mp_payment_id), v_o.total) else v_o.total end,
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
end $function$;

-- 3. Visitas y compras por pública (solo dueños) ---------------------------------------------------------------------
-- Visitas: personas distintas que entraron por su link en esta fecha (el detalle se guarda 90 días). No cuenta a la propia pública.
create or replace function public.promoter_traffic(p_event uuid) returns jsonb
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((
    with prom as (
      select r.user_id, p.name, pr.slug from event_roles r join profiles p on p.id = r.user_id
        left join promoters pr on pr.event_id = r.event_id and pr.user_id = r.user_id
       where r.event_id = p_event and r.role = 'rrpp' and r.active
    ), own as (
      select distinct visitor, user_id from page_events where event_id = p_event and user_id in (select user_id from prom)
    ), vis as (
      select m.user_id, count(distinct v.visitor) as visitors, max(v.at) as last_visit
        from prom m join page_events v on v.event_id = p_event and lower(v.source) = 'link de pública: ' || lower(left(m.slug, 50))
       where not exists (select 1 from own where own.user_id = m.user_id and own.visitor = v.visitor)
       group by 1
    ), ord as (
      select promoter_id, count(*) as orders from orders
       where event_id = p_event and status = 'pagada' and promoter_id is not null group by 1
    ), seen as (
      select user_id, max(at) as at from page_events where user_id in (select user_id from prom) group by 1
    )
    select jsonb_agg(jsonb_build_object('promoter_id', m.user_id, 'name', m.name, 'visitors', coalesce(vis.visitors, 0),
        'last_visit', vis.last_visit, 'orders', coalesce(ord.orders, 0), 'last_seen', greatest(u.last_sign_in_at, seen.at))
        order by coalesce(vis.visitors, 0), m.name)
      from prom m left join vis on vis.user_id = m.user_id left join ord on ord.promoter_id = m.user_id
      left join seen on seen.user_id = m.user_id left join auth.users u on u.id = m.user_id
  ), '[]'::jsonb);
end $function$;
revoke all on function public.promoter_traffic(uuid) from public, anon;
grant execute on function public.promoter_traffic(uuid) to authenticated;
