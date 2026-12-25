-- Arreglos de antes de la fiesta del 16/01 (OK del dueño, 25/12/2026).
--  1. undo_checkin: un dueño deshace un ingreso marcado por error (probaron el QR días antes, tocaron a otra persona).
--  2. regret_request: el número de compra que escribe la persona se busca por el código que ve (MC-90856), no por el id interno.
--  3. mail_prepare: el mail de devolución dice lo que se devolvió, no solo la seña.
-- Volver atrás: drop function public.undo_checkin(uuid); y las versiones anteriores de regret_request y mail_prepare,
-- que están en 00000000000000_baseline.sql o en la última migración anterior que las define.

create or replace function public.undo_checkin(p_ticket uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_t tickets;
begin
  select * into v_t from tickets where id = p_ticket for update;
  if v_t.id is null or v_t.event_id not in (select private.my_owned_events()) then
    raise exception 'Solo un dueño puede deshacer un ingreso.' using errcode = '42501';
  end if;
  if v_t.status <> 'usada' then raise exception 'Esa entrada no figura como ingresada.' using errcode = '22023'; end if;
  if private.event_over(v_t.event_id) then raise exception 'La fiesta ya terminó: el ingreso queda como está.' using errcode = 'MC113'; end if;
  -- Una seña vencida sin completar se cancela sola si nadie de la compra entró: deshacer la haría perder el lugar.
  if exists (select 1 from orders o where o.id = v_t.order_id and o.contract_total > o.total + o.balance_paid and o.balance_due_at < now()) then
    raise exception 'Esa compra debe el saldo y el plazo ya pasó: si se deshace el ingreso, se cancela la reserva. Cobrá el saldo primero.' using errcode = '22023';
  end if;
  update tickets set status = 'valida', used_at = null where id = p_ticket;
  -- El ingreso original no se borra: se anota la salida, con quién la hizo.
  insert into checkins (event_id, ticket_id, direction, gate, device_id, scanned_by)
  values (v_t.event_id, p_ticket, 'out', 'Panel', 'panel', auth.uid());
  perform private.audit(v_t.event_id, 'ingreso.deshecho', 'tickets', p_ticket::text,
    jsonb_build_object('nombre', v_t.holder_name, 'ingreso', v_t.used_at));
end $function$;
revoke execute on function public.undo_checkin(uuid) from public, anon;
grant execute on function public.undo_checkin(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.regret_request(p_event uuid, p_name text, p_dni text, p_email text, p_order text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_dni text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_ref text := nullif(left(btrim(coalesce(p_order, '')), 80), '');
  -- El número como lo escriba la persona: "mc 90856", "90856" o "compra MC-90856".
  v_num text := upper(regexp_replace(coalesce(p_order, ''), '[^A-Za-z0-9]', '', 'g'));
  v_mine orders[];
  v_order orders;
  v_starts timestamptz;
  v_code text;
  v_in_term boolean := true;
begin
  select starts_at into v_starts from events where id = p_event;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  if length(v_name) < 3 or length(v_name) > 120 then raise exception 'Escribí tu nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' or length(v_email) > 200 then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  -- Límite anti-abuso: 3 pedidos por mail o DNI por día.
  if (select count(*) from regret_requests where event_id = p_event and (email = v_email or dni = v_dni) and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Ya recibimos tu pedido. Si necesitás otro, probá mañana.' using errcode = '54000';
  end if;
  -- Las compras de esa persona (mismo mail y DNI), la más nueva primero.
  select array_agg(o order by o.created_at desc) into v_mine from orders o
   where o.event_id = p_event and lower(o.buyer_email) = v_email
     and regexp_replace(coalesce(o.buyer_dni, ''), '[^0-9]', '', 'g') = v_dni;
  -- Si dijo el número, es esa y ninguna otra: si ya no está pagada, el pedido queda sin compra unida para revisarlo a mano.
  if v_num <> '' then
    select o.* into v_order from unnest(v_mine) o
     where v_num ~ ('(^|[^0-9])' || regexp_replace(o.short_code, '[^0-9]', '', 'g') || '([^0-9]|$)')
     limit 1;
  end if;
  if v_order.id is null then
    -- Sin número, la última pagada. Con un número que no es de ninguna, solo si no hay duda (una sola pagada).
    select o.* into v_order from unnest(v_mine) o
     where o.status = 'pagada' and (v_num = '' or (select count(*) from unnest(v_mine) x where x.status = 'pagada') = 1)
     order by o.created_at desc limit 1;
  elsif v_order.status <> 'pagada' then v_order := null;
  end if;
  -- Plazo legal: 10 días corridos desde la compra y al menos 24 h antes de la fiesta.
  if v_order.id is not null then
    v_in_term := coalesce(v_order.paid_at, v_order.created_at) > now() - interval '10 days' and v_starts - interval '24 hours' > now();
  else
    v_in_term := v_starts - interval '24 hours' > now();
  end if;
  loop
    v_code := 'ARR-' || upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
    exit when not exists (select 1 from regret_requests where code = v_code);
  end loop;
  insert into regret_requests (code, event_id, name, dni, email, order_ref, order_id, in_term)
  values (v_code, p_event, v_name, v_dni, v_email, v_ref, v_order.id, v_in_term);
  perform private.audit(p_event, 'arrepentimiento.pedido', 'regret', v_code, jsonb_build_object('compra', v_order.id));
  return jsonb_build_object('code', v_code, 'at', now());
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
