-- Varias fechas a la vez (plan docs/ai/plan-multifiesta.md).
-- 1) Un QR vale solo en la fiesta donde se compró: la puerta y la barra mandan en qué fiesta están (x-mc-evento)
--    y el servidor rechaza los de otra. Sin encabezado (una app vieja guardada en el celular), vale solo la fiesta
--    de esta noche.
-- 2) Hay una sola cuenta de Mercado Pago para todas las fechas: un pago puede ser de cualquier fiesta real. La
--    conciliación busca la compra en todas, nunca usa dos veces el mismo pago y anota el pago en la fiesta de la
--    compra (así cada panel ve solo lo suyo).
-- Solo cambia funciones; no toca datos.

-- ─── 1. QR por fiesta ───────────────────────────────────────────────────────
-- La fiesta real "de esta noche": empieza dentro de las próximas 10 h o empezó hace menos de 14 h.
create or replace function private.tonight_event() returns uuid
language sql stable security definer set search_path = public as $$
  select id from events
   where not is_sandbox and starts_at between now() - interval '14 hours' and now() + interval '10 hours'
   order by abs(extract(epoch from starts_at - now())) limit 1
$$;
revoke all on function private.tonight_event() from public, anon, authenticated;

create or replace function private.other_party(p_ticket uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_ev uuid; v_client uuid := private.client_event(); v_tonight uuid;
begin
  if p_ticket is null then return false; end if;
  select event_id into v_ev from tickets where id = p_ticket;
  if v_ev is null then return false; end if;
  if v_client is not null then return v_client <> v_ev; end if;
  if private.is_sandbox(v_ev) then return true; end if;
  v_tonight := private.tonight_event();
  return v_tonight is not null and v_tonight <> v_ev;
end $$;
revoke all on function private.other_party(uuid) from public, anon, authenticated;

-- Para el mensaje de la puerta: de qué fecha es el QR (solo fecha y nombre, nada del comprador).
create or replace function private.party_of(p_ticket uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('fecha', e.starts_at, 'fiesta', e.name, 'prueba', e.is_sandbox)
    from tickets t join events e on e.id = t.event_id where t.id = p_ticket
$$;
revoke all on function private.party_of(uuid) from public, anon, authenticated;

create or replace function public.pass_check(p_token text, p_gate text, p_device text, p_count int default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_id uuid := (private.qr_verify(p_token)->>'id')::uuid;
begin
  if private.other_party(v_id) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta') || coalesce(private.party_of(v_id), '{}');
    perform private.log_scan('puerta', 'ingreso', v_id, v, p_gate, p_device, now(), p_token);
    return v;
  end if;
  v := private.pass_check_core(p_token, p_gate, p_device, p_count);
  v_id := coalesce((v->>'pass_id')::uuid, v_id);
  perform private.log_scan('puerta', case when (v->>'group')::boolean and (v->>'pending')::boolean then 'grupo' when (v->>'group')::boolean then 'grupo_ingreso' else 'ingreso' end,
    v_id, v, p_gate, p_device, now(), p_token);
  return v;
end $$;

create or replace function public.bar_lookup_v2(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_id uuid := (private.qr_verify(p_token)->>'id')::uuid;
begin
  if private.other_party(v_id) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta') || coalesce(private.party_of(v_id), '{}');
  else
    v := private.bar_lookup_v2_core(p_token);
    v_id := coalesce((v->>'ticket_id')::uuid, v_id);
  end if;
  perform private.log_scan('barra', 'consulta', v_id, v, null, null, now(), p_token);
  return v;
end $$;

-- ─── 2. Pagos de Mercado Pago compartidos entre fechas ──────────────────────
-- Un pago con referencia a una compra queda en la fiesta de esa compra.
create or replace function public.recon_ingest(p_event uuid, p_payments jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v jsonb; n int := 0; v_ev uuid;
begin
  if jsonb_typeof(p_payments) <> 'array' then return 0; end if;
  for v in select value from jsonb_array_elements(p_payments) loop
    v_ev := null;
    if nullif(v->>'external_reference', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select event_id into v_ev from orders where id = (v->>'external_reference')::uuid;
    end if;
    insert into mp_payments (id, event_id, status, status_detail, amount, net, fee, refunded, operation_type, payment_type, payment_method,
      external_reference, description, payer_name, payer_email, date_created, date_approved, detail)
    values (v->>'id', coalesce(v_ev, p_event), coalesce(v->>'status', 'unknown'), v->>'status_detail', coalesce((v->>'amount')::numeric, 0), (v->>'net')::numeric,
      coalesce((v->>'fee')::numeric, 0), coalesce((v->>'refunded')::numeric, 0), v->>'operation_type', v->>'payment_type', v->>'payment_method',
      nullif(v->>'external_reference', ''), left(v->>'description', 200), left(v->>'payer_name', 120), left(v->>'payer_email', 160),
      (v->>'date_created')::timestamptz, (v->>'date_approved')::timestamptz, case when jsonb_typeof(v->'detail') = 'object' then v->'detail' end)
    on conflict (id) do update set status = excluded.status, status_detail = excluded.status_detail, amount = excluded.amount, net = excluded.net,
      fee = excluded.fee, refunded = excluded.refunded, operation_type = excluded.operation_type, payment_type = excluded.payment_type,
      payment_method = excluded.payment_method, external_reference = excluded.external_reference, description = excluded.description,
      payer_name = coalesce(excluded.payer_name, mp_payments.payer_name), payer_email = coalesce(excluded.payer_email, mp_payments.payer_email),
      date_created = excluded.date_created, date_approved = excluded.date_approved, fetched_at = now(),
      detail = coalesce(excluded.detail, mp_payments.detail),
      event_id = coalesce(v_ev, mp_payments.event_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Cuando un pago queda ligado a algo (conciliado o a mano), pasa a la fiesta de eso.
create or replace function private.recon_item_moves_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.payment_id is not null and new.status in ('conciliada', 'manual') then
    update mp_payments set event_id = new.event_id where id = new.payment_id and event_id is distinct from new.event_id;
  end if;
  return new;
end $$;
revoke all on function private.recon_item_moves_payment() from public, anon, authenticated;
drop trigger if exists recon_items_move_payment on public.recon_items;
create trigger recon_items_move_payment after insert or update of payment_id, status, event_id on public.recon_items
  for each row execute function private.recon_item_moves_payment();

-- Transferencias que se confirman solas: el pago puede haber entrado por cualquier fiesta y la compra ser de
-- cualquier fiesta real. Un candado único evita que dos fiestas usen el mismo pago a la vez.
create or replace function private.auto_confirm_transfers(p_event uuid) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare p mp_payments; v_who jsonb; v_o orders; v_r text; n int := 0;
begin
  if private.is_sandbox(p_event) then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('recon:transferencias', 0));
  for p in select * from mp_payments m
    where m.operation_type = 'money_transfer' and m.status = 'approved' and m.ignored_at is null
      and coalesce(m.date_approved, m.date_created) > now() - interval '3 days'
      and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
    order by coalesce(m.date_approved, m.date_created)
  loop
    v_who := private.incoming_transfer_from(p);
    continue when v_who is null or (v_who->>'dni' is null and v_who->>'email' is null);
    select o.* into v_o from orders o join events e on e.id = o.event_id and not e.is_sandbox
     where o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pendiente'
       and o.total = round(p.amount)
       and o.created_at <= coalesce(p.date_approved, p.date_created) + interval '5 minutes'
       and ((v_who->>'dni' is not null and ltrim(regexp_replace(coalesce(o.buyer_dni, ''), '\D', '', 'g'), '0') = v_who->>'dni')
         or (v_who->>'email' is not null and lower(btrim(coalesce(o.buyer_email, ''))) = v_who->>'email'))
     order by o.created_at
     limit 1
     for update of o skip locked;
    continue when not found;
    v_r := confirm_mp_payment(v_o.id, 'TR-' || v_o.short_code, 'approved', v_o.total, 'ARS');
    insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
      values ('orden', v_o.id, v_o.event_id, 'conciliada', p.id, 'auto', 'Transferencia confirmada sola por DNI y monto.', now(), now())
      on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto',
        note = excluded.note, checked_at = now(), matched_at = now();
    insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'transferencia.confirmada_sola', 'orders', v_o.id::text,
        jsonb_build_object('resultado', v_r, 'total', v_o.total, 'pago_mp', p.id, 'por', case when v_who->>'dni' is not null then 'dni' else 'mail' end));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.auto_confirm_transfers(uuid) from public, anon, authenticated;

-- Sugerencias del panel: el pago probable puede haber entrado por otra fiesta.
create or replace function public.transfer_suggestions(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('order_id', o.id, 'pago', s.id, 'monto', round(s.amount), 'hora', coalesce(s.date_approved, s.date_created),
             'origen', case when s.operation_type = 'money_transfer' then 'mercado_pago' else 'banco' end,
             'dni', private.dni_of_cuil(s.detail#>>'{payer,identification,number}'),
             'mismo_dni', private.dni_of_cuil(s.detail#>>'{payer,identification,number}') = ltrim(regexp_replace(coalesce(o.buyer_dni, ''), '\D', '', 'g'), '0')))
      from orders o
      cross join lateral (
        select m.* from mp_payments m
         where not private.is_sandbox(m.event_id) and m.status = 'approved' and m.ignored_at is null
           and m.operation_type in ('money_transfer', 'account_fund') and round(m.amount) = o.total
           and coalesce(m.date_approved, m.date_created) >= o.created_at - interval '5 minutes'
           and (m.operation_type = 'account_fund' or private.incoming_transfer_from(m) is not null)
           and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
         order by abs(extract(epoch from coalesce(m.date_approved, m.date_created) - coalesce(o.transfer_reported_at, o.created_at)))
         limit 1) s
     where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pendiente'
  ), '[]'::jsonb);
end $$;

-- Conciliación de cada fiesta: el pago puede haber entrado por otra fiesta (misma cuenta de MP).
-- Igual que la versión en producción, con tres cambios: candado único para todas las fiestas, el pago con tarjeta
-- se busca sin importar en qué fiesta se guardó, y el pago de una transferencia/barra puede ser de cualquier fiesta real.
create or replace function private.reconcile_event(p_event uuid, p_since timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_grace interval := interval '20 minutes';
  v_matched int := 0; v_errors int := 0;
  r record; p mp_payments;
  v_note text; v_status text; v_prev text; v_hit boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('recon:transferencias', 0));
  perform pg_advisory_xact_lock(hashtextextended('recon:' || p_event::text, 0));

  for r in select o.id, o.total, o.status, o.mp_payment_id, coalesce(o.paid_at, o.created_at) as t from orders o
    where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'mp' and o.status in ('pagada', 'reembolsada') and o.mp_payment_id is not null
      and coalesce(o.paid_at, o.created_at) >= p_since
      and not exists (select 1 from recon_items ri where ri.kind = 'orden' and ri.ref_id = o.id and ri.status = 'manual')
  loop
    select * into p from mp_payments where id = r.mp_payment_id;
    v_hit := found;
    select status into v_prev from recon_items where kind = 'orden' and ref_id = r.id;
    v_status := null; v_note := null;
    if v_hit then
      if p.status = 'approved' and r.status = 'pagada' and round(p.amount) = r.total then v_status := 'conciliada';
      elsif p.status in ('refunded', 'charged_back') and r.status = 'reembolsada' then v_status := 'conciliada';
      elsif p.status = 'approved' and round(p.amount) <> r.total then v_status := 'error'; v_note := format('Mercado Pago cobró %s y la compra es de %s.', round(p.amount), r.total);
      elsif p.status in ('refunded', 'charged_back') then v_status := 'error'; v_note := case when p.status = 'charged_back' then 'Contracargo en Mercado Pago: las entradas siguen válidas.' else 'Devuelto en Mercado Pago: las entradas siguen válidas.' end;
      elsif p.status <> 'approved' then v_status := 'error'; v_note := format('Mercado Pago lo tiene como "%s".', p.status);
      end if;
    elsif r.t < now() - v_grace then
      v_status := 'error'; v_note := 'No encontramos este pago en Mercado Pago.';
    end if;
    if v_status = 'conciliada' then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
        values ('orden', r.id, p_event, 'conciliada', p.id, 'auto', null, now(), now())
        on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto', note = null, checked_at = now(), matched_at = now();
      if v_prev is distinct from 'conciliada' then v_matched := v_matched + 1; end if;
    elsif v_status = 'error' then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at)
        values ('orden', r.id, p_event, 'error', null, 'auto', v_note, now())
        on conflict (kind, ref_id) do update set status = 'error', payment_id = null, note = excluded.note, checked_at = now();
      if v_prev is distinct from 'error' then v_errors := v_errors + 1; end if;
    end if;
  end loop;

  for r in
    select * from (
      select 'barra'::text as kind, s.id as ref_id, s.paid_extra as amount, s.at as t from bar_sales s
       where s.event_id = p_event and s.extra_method = 'qr_mp' and s.paid_extra > 0 and s.voided_at is null and s.at >= p_since
      union all
      select 'orden', o.id, o.total, coalesce(o.paid_at, o.transfer_reported_at, o.created_at) from orders o
       where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pagada' and coalesce(o.paid_at, o.transfer_reported_at, o.created_at) >= p_since
    ) x
    where not exists (select 1 from recon_items ri where ri.kind = x.kind and ri.ref_id = x.ref_id and ri.status in ('conciliada', 'manual'))
    order by t
  loop
    select m.* into p from mp_payments m
     where not private.is_sandbox(m.event_id) and m.status = 'approved' and round(m.amount) = r.amount and m.ignored_at is null
       and coalesce(m.date_approved, m.date_created) between r.t - interval '30 minutes' and r.t + interval '45 minutes'
       and not exists (select 1 from orders o where o.id::text = m.external_reference)
       and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
     order by abs(extract(epoch from coalesce(m.date_approved, m.date_created) - r.t)) limit 1;
    v_hit := found;
    select status into v_prev from recon_items where kind = r.kind and ref_id = r.ref_id;
    if v_hit then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
        values (r.kind, r.ref_id, p_event, 'conciliada', p.id, 'auto', null, now(), now())
        on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto', note = null, checked_at = now(), matched_at = now();
      v_matched := v_matched + 1;
    elsif r.t < now() - v_grace then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at)
        values (r.kind, r.ref_id, p_event, 'error', null, 'auto', 'No encontramos un pago de ese monto en Mercado Pago. Puede que la plata todavía no haya llegado o que se haya cargado mal.', now())
        on conflict (kind, ref_id) do update set status = 'error', payment_id = null, note = excluded.note, checked_at = now();
      if v_prev is distinct from 'error' then v_errors := v_errors + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('conciliadas', v_matched, 'errores', v_errors);
end $$;
revoke all on function private.reconcile_event(uuid, timestamptz) from public, anon, authenticated;

-- Un QR que no es nuestro (o roto) se anota en la fiesta donde está la puerta/barra (encabezado de la app);
-- sin encabezado, en la de esta noche o la más próxima donde la persona trabaja.
create or replace function private.log_scan(p_place text, p_action text, p_ticket uuid, p_res jsonb, p_gate text, p_device text,
  p_at timestamptz default now(), p_token text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_t tickets; v_event uuid; v_type text; v_vip boolean; v_bal int; v_due int; v_client uuid := private.client_event();
begin
  if p_ticket is not null then select * into v_t from tickets where id = p_ticket; end if;
  if v_t.id is null and p_token is not null then
    begin select * into v_t from tickets where id = split_part(btrim(p_token), '.', 2)::uuid; exception when others then null; end;
  end if;
  v_event := v_t.event_id;
  if v_event is null then
    select r.event_id into v_event from event_roles r join events e on e.id = r.event_id
     where r.user_id = auth.uid() and r.active and r.role::text in (case when p_place = 'barra' then 'barra' else 'puerta' end, 'owner')
     order by (r.event_id = v_client) desc nulls last, (r.event_id = private.tonight_event()) desc nulls last, (r.role::text = 'owner'),
              abs(extract(epoch from e.starts_at - now())), r.event_id
     limit 1;
  end if;
  if v_event is null then return; end if;
  if v_t.id is not null then
    select tt.name, tt.vip into v_type, v_vip from ticket_types tt where tt.id = v_t.ticket_type_id;
    select w.balance into v_bal from wallets w where w.id = v_t.wallet_id;
    select greatest(0, coalesce(o.contract_total, o.total) - o.total - o.balance_paid) into v_due from orders o where o.id = v_t.order_id;
  end if;
  insert into qr_scans (event_id, at, place, action, ok, reason, ticket_id, holder_name, holder_dni, ticket_type, vip, balance, balance_due,
    group_size, admitted, fixed_qr, gate, device, scanned_by, token_hint)
  values (v_event, coalesce(p_at, now()), p_place, p_action, coalesce((p_res->>'ok')::boolean, false),
    case when coalesce((p_res->>'ok')::boolean, false) then null else coalesce(p_res->>'reason', 'desconocido') end,
    v_t.id, coalesce(v_t.holder_name, p_res->>'name'), v_t.holder_dni, coalesce(v_type, p_res->>'type'), coalesce(v_vip, (p_res->>'vip')::boolean),
    coalesce((p_res->>'balance')::int, (p_res->>'wallet_balance')::int, v_bal), coalesce((p_res->>'balance_due')::int, v_due),
    (p_res->>'size')::int, (p_res->>'admitted')::int, (p_res->>'fijo')::boolean,
    left(p_gate, 60), left(p_device, 80), auth.uid(),
    case when not coalesce((p_res->>'ok')::boolean, false) and p_token is not null then left(btrim(p_token), 12) end);
exception when others then
  raise warning 'No se pudo anotar el escaneo: %', sqlerrm;
end $$;
