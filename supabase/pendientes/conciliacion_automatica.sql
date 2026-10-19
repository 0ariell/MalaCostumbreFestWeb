-- Conciliación automática con Mercado Pago, cada 10 minutos, y la base para el panel de Transacciones.
--
-- Cada transacción tiene dos cosas distintas:
--   · "Verificada": el sistema la registró (la compra se pagó, la venta de barra se cargó).
--   · "Conciliada": además aparece el pago en Mercado Pago con el mismo monto. Si se revisó y no está, queda "Error en conciliación"
--     (la plata todavía no llegó o no se cargó bien); si nunca se revisó, "Sin conciliar".
-- Una función de Supabase trae los pagos de Mercado Pago (cada 10 minutos o cuando un dueño lo pide) y esta base hace el cruce.
-- Sin borrados: los pagos de Mercado Pago y los resultados quedan guardados.

-- ─── Pagos de Mercado Pago que ya vimos ─────────────────────────────────────
create table public.mp_payments (
  id text primary key,
  event_id uuid not null references public.events(id),
  status text not null,
  status_detail text,
  amount numeric(14, 2) not null,
  net numeric(14, 2),
  fee numeric(14, 2) not null default 0,
  refunded numeric(14, 2) not null default 0,
  operation_type text,
  payment_type text,
  payment_method text,
  external_reference text,
  description text,
  payer_name text,
  payer_email text,
  date_created timestamptz,
  date_approved timestamptz,
  fetched_at timestamptz not null default now(),
  ignored_at timestamptz,
  ignored_by uuid,
  ignored_note text
);
create index mp_payments_event_idx on public.mp_payments (event_id, date_approved desc);
alter table public.mp_payments enable row level security;
create policy mp_payments_owner_read on public.mp_payments for select to authenticated
  using (event_id in (select private.my_owned_events()));

-- ─── Resultado del cruce de cada transacción ────────────────────────────────
-- Sin fila = todavía sin conciliar. kind: 'orden' (entradas) o 'barra' (venta de barra).
create table public.recon_items (
  kind text not null check (kind in ('orden', 'barra')),
  ref_id uuid not null,
  event_id uuid not null references public.events(id),
  status text not null check (status in ('conciliada', 'error', 'manual')),
  payment_id text references public.mp_payments(id),
  matched_by text not null default 'auto' check (matched_by in ('auto', 'manual')),
  note text,
  checked_at timestamptz not null default now(),
  matched_at timestamptz,
  decided_by uuid,
  primary key (kind, ref_id)
);
create unique index recon_items_one_payment on public.recon_items (payment_id) where status in ('conciliada', 'manual') and payment_id is not null;
create index recon_items_event_idx on public.recon_items (event_id, status);
alter table public.recon_items enable row level security;
create policy recon_items_owner_read on public.recon_items for select to authenticated
  using (event_id in (select private.my_owned_events()));

-- ─── Corridas de conciliación (para mostrar "última conciliación: hace 4 min") ──────
create table public.recon_runs (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id),
  source text not null check (source in ('auto', 'manual')),
  started_at timestamptz not null default now(),
  window_start timestamptz,
  ok boolean not null,
  fetched int not null default 0,
  matched int not null default 0,
  errors int not null default 0,
  message text
);
create index recon_runs_event_idx on public.recon_runs (event_id, started_at desc);
alter table public.recon_runs enable row level security;
create policy recon_runs_owner_read on public.recon_runs for select to authenticated
  using (event_id in (select private.my_owned_events()));

-- ─── Llamada automática cada 10 minutos ─────────────────────────────────────
create table private.recon_state (
  id int primary key default 1 check (id = 1),
  function_url text,
  worker_token text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  last_kick_at timestamptz
);
alter table private.recon_state enable row level security;
revoke all on private.recon_state from public, anon, authenticated;
insert into private.recon_state (id, function_url) values (1, 'https://tdjcdjnonufvieicazxz.supabase.co/functions/v1/conciliar-auto');

create function private.recon_kick() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_token text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return; end if;
  update private.recon_state set last_kick_at = clock_timestamp()
    where id = 1 and function_url is not null and (last_kick_at is null or last_kick_at < clock_timestamp() - interval '1 minute')
    returning function_url, worker_token into v_url, v_token;
  if v_url is null then return; end if;
  perform net.http_post(url := v_url, body := '{"source":"auto"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_token), timeout_milliseconds := 50000);
exception when others then null;
end $$;

-- Solo despierta a la función si hay algo para conciliar o hace mucho que no se revisa.
create function private.recon_tick() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if exists (select 1 from orders where created_at > now() - interval '3 days')
     or exists (select 1 from bar_sales where at > now() - interval '3 days')
     or not exists (select 1 from recon_runs where started_at > now() - interval '6 hours') then
    perform private.recon_kick();
  end if;
end $$;
revoke all on function private.recon_kick(), private.recon_tick() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('conciliar-mp', '*/10 * * * *', 'select private.recon_tick()');
  end if;
end $$;

-- ─── Lo que usa la función de Supabase (solo service_role) ──────────────────
create function public.recon_worker_authorize(p_token text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(length(p_token) = 64 and extensions.digest(p_token, 'sha256') = extensions.digest(worker_token, 'sha256'), false) from private.recon_state where id = 1
$$;

-- Eventos para conciliar: los que tuvieron movimiento en los últimos 7 días.
create function public.recon_worker_events() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(e.id), '[]'::jsonb) from events e
   where e.status in ('en_venta', 'agotado', 'pausada') or exists (select 1 from orders o where o.event_id = e.id and o.created_at > now() - interval '7 days')
      or exists (select 1 from bar_sales s where s.event_id = e.id and s.at > now() - interval '7 days')
$$;

-- Guarda los pagos que trajo Mercado Pago (los ya vistos se actualizan: por ejemplo, un pago que después se devolvió).
create function public.recon_ingest(p_event uuid, p_payments jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v jsonb; n int := 0;
begin
  if jsonb_typeof(p_payments) <> 'array' then return 0; end if;
  for v in select value from jsonb_array_elements(p_payments) loop
    insert into mp_payments (id, event_id, status, status_detail, amount, net, fee, refunded, operation_type, payment_type, payment_method,
      external_reference, description, payer_name, payer_email, date_created, date_approved)
    values (v->>'id', p_event, coalesce(v->>'status', 'unknown'), v->>'status_detail', coalesce((v->>'amount')::numeric, 0), (v->>'net')::numeric,
      coalesce((v->>'fee')::numeric, 0), coalesce((v->>'refunded')::numeric, 0), v->>'operation_type', v->>'payment_type', v->>'payment_method',
      nullif(v->>'external_reference', ''), left(v->>'description', 200), left(v->>'payer_name', 120), left(v->>'payer_email', 160),
      (v->>'date_created')::timestamptz, (v->>'date_approved')::timestamptz)
    on conflict (id) do update set status = excluded.status, status_detail = excluded.status_detail, amount = excluded.amount, net = excluded.net,
      fee = excluded.fee, refunded = excluded.refunded, operation_type = excluded.operation_type, payment_type = excluded.payment_type,
      payment_method = excluded.payment_method, external_reference = excluded.external_reference, description = excluded.description,
      payer_name = coalesce(excluded.payer_name, mp_payments.payer_name), payer_email = coalesce(excluded.payer_email, mp_payments.payer_email),
      date_created = excluded.date_created, date_approved = excluded.date_approved, fetched_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- El cruce. p_since es hasta dónde miró Mercado Pago: lo anterior no se toca (no sabemos si falta o simplemente no lo trajimos).
create function private.reconcile_event(p_event uuid, p_since timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_grace interval := interval '20 minutes';
  v_matched int := 0; v_errors int := 0;
  r record; p mp_payments;
  v_note text; v_status text; v_prev text; v_hit boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('recon:' || p_event::text, 0));

  -- 1) Compras pagadas con Mercado Pago: se cruzan por el número de pago que guardó el webhook.
  for r in select o.id, o.total, o.status, o.mp_payment_id, coalesce(o.paid_at, o.created_at) as t from orders o
    where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'mp' and o.status in ('pagada', 'reembolsada') and o.mp_payment_id is not null
      and coalesce(o.paid_at, o.created_at) >= p_since
      and not exists (select 1 from recon_items ri where ri.kind = 'orden' and ri.ref_id = o.id and ri.status = 'manual')
  loop
    select * into p from mp_payments where id = r.mp_payment_id and event_id = p_event;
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

  -- 2) Transferencias y pagos QR de la barra (y transferencias a mano de compras): no traen número, se cruzan por monto y hora.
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
     where m.event_id = p_event and m.status = 'approved' and round(m.amount) = r.amount and m.ignored_at is null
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

-- La función de Supabase avisa cómo le fue; si trajo los pagos bien, se hace el cruce.
create function public.recon_finish(p_event uuid, p_source text, p_ok boolean, p_fetched int, p_since timestamptz, p_message text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb := '{"conciliadas":0,"errores":0}'::jsonb;
begin
  if p_ok then v := private.reconcile_event(p_event, p_since); end if;
  insert into recon_runs (event_id, source, window_start, ok, fetched, matched, errors, message)
    values (p_event, case when p_source = 'manual' then 'manual' else 'auto' end, p_since, p_ok, coalesce(p_fetched, 0), (v->>'conciliadas')::int, (v->>'errores')::int, left(p_message, 300));
  return v;
end $$;
revoke all on function public.recon_worker_authorize(text), public.recon_worker_events(), public.recon_ingest(uuid, jsonb), public.recon_finish(uuid, text, boolean, int, timestamptz, text) from public, anon, authenticated;
grant execute on function public.recon_worker_authorize(text), public.recon_worker_events(), public.recon_ingest(uuid, jsonb), public.recon_finish(uuid, text, boolean, int, timestamptz, text) to service_role;

-- ─── Lo que ve el dueño ─────────────────────────────────────────────────────
-- Estado de la conciliación: la última corrida y cuántas transacciones hay en cada estado.
create function public.recon_status(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'ultima', (select jsonb_build_object('hora', started_at, 'ok', ok, 'fuente', source, 'traidos', fetched, 'conciliadas', matched, 'errores', errors, 'mensaje', message)
                 from recon_runs where event_id = p_event order by started_at desc limit 1),
    'ultima_ok', (select started_at from recon_runs where event_id = p_event and ok order by started_at desc limit 1));
end $$;
revoke all on function public.recon_status(uuid) from public, anon;
grant execute on function public.recon_status(uuid) to authenticated;

-- Resumen de cómo se pagó una compra: "2× General, 1× VIP"
create function private.order_summary(p_order uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(i.quantity || '× ' || t.name, ', ' order by t.name), '')
    from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = p_order
$$;
revoke all on function private.order_summary(uuid) from public, anon, authenticated;

-- Transacciones. p_scope: 'entradas' o 'barra'. Filtros: p_recon ('sin_conciliar','conciliada','error','manual','no_aplica'), p_method, p_q (texto), p_from / p_to.
create function public.transactions_overview(p_event uuid, p_scope text, p_recon text default null, p_method text default null, p_q text default null,
  p_from timestamptz default null, p_to timestamptz default null, p_limit int default 200, p_offset int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_rows jsonb; v_totals jsonb; v_q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_scope not in ('entradas', 'barra') then raise exception 'Sección inválida' using errcode = '22023'; end if;
  p_limit := least(greatest(coalesce(p_limit, 200), 1), 500); p_offset := greatest(coalesce(p_offset, 0), 0);

  drop table if exists pg_temp._tx;
  create temp table _tx (id uuid, at timestamptz, who text, detail text, method text, amount int, state text, recon text, note text,
    payment_id text, mp_amount numeric, mp_fee numeric, mp_net numeric, mp_method text, mp_payer text, mp_at timestamptz, extra jsonb) on commit drop;

  if p_scope = 'entradas' then
    insert into _tx
    select o.id, coalesce(o.paid_at, o.created_at), o.buyer_name, private.order_summary(o.id),
      coalesce(o.pay_method, case when o.channel = 'efectivo' then 'efectivo' end, 'mp'), o.total,
      case o.status when 'pagada' then 'verificada' when 'reembolsada' then 'devuelta' when 'pendiente' then 'pendiente' when 'expirada' then 'vencida' else 'anulada' end,
      case when o.status in ('pagada', 'reembolsada') and coalesce(o.pay_method, 'mp') in ('mp', 'transferencia') and o.channel = 'online' then coalesce(ri.status, 'sin_conciliar') else 'no_aplica' end,
      ri.note, coalesce(ri.payment_id, o.mp_payment_id), mp.amount, mp.fee, mp.net, mp.payment_method, coalesce(mp.payer_name, mp.payer_email), coalesce(mp.date_approved, mp.date_created),
      jsonb_build_object('email', o.buyer_email, 'dni', o.buyer_dni, 'codigo', o.short_code, 'estado_compra', o.status)
    from orders o
    left join recon_items ri on ri.kind = 'orden' and ri.ref_id = o.id
    left join mp_payments mp on mp.id = coalesce(ri.payment_id, o.mp_payment_id)
    where o.event_id = p_event and (p_from is null or coalesce(o.paid_at, o.created_at) >= p_from) and (p_to is null or coalesce(o.paid_at, o.created_at) < p_to);
  else
    insert into _tx
    select s.id, s.at, coalesce(u.name, 'Sin nombre'),
      (select coalesce(string_agg((i->>'quantity') || '× ' || coalesce(bp.name, 'Producto'), ', '), '') from jsonb_array_elements(s.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid),
      case when s.paid_extra = 0 then 'saldo' else case s.extra_method when 'qr_mp' then 'transferencia' else 'efectivo' end end, s.total,
      case when s.voided_at is not null then 'anulada' else 'verificada' end,
      case when s.voided_at is null and s.extra_method = 'qr_mp' and s.paid_extra > 0 then coalesce(ri.status, 'sin_conciliar') else 'no_aplica' end,
      ri.note, ri.payment_id, mp.amount, mp.fee, mp.net, mp.payment_method, coalesce(mp.payer_name, mp.payer_email), coalesce(mp.date_approved, mp.date_created),
      jsonb_build_object('barra', coalesce(sh.station, s.station), 'efectivo', case when s.extra_method = 'efectivo' then s.paid_extra else 0 end,
        'transferencia', case when s.extra_method = 'qr_mp' then s.paid_extra else 0 end, 'saldo', s.from_wallet, 'beneficio', s.discount, 'motivo_anulacion', s.void_reason)
    from bar_sales s
    left join profiles u on u.id = s.by
    left join bar_shifts sh on sh.id = s.shift_id
    left join recon_items ri on ri.kind = 'barra' and ri.ref_id = s.id
    left join mp_payments mp on mp.id = ri.payment_id
    where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to);
  end if;

  delete from _tx where (p_recon is not null and recon <> p_recon) or (p_method is not null and method <> p_method)
    or (v_q is not null and not (who ilike '%' || v_q || '%' or detail ilike '%' || v_q || '%' or coalesce(payment_id, '') ilike '%' || v_q || '%' or coalesce(mp_payer, '') ilike '%' || v_q || '%' or coalesce(extra->>'email', '') ilike '%' || v_q || '%' or coalesce(extra->>'dni', '') ilike '%' || v_q || '%' or coalesce(extra->>'codigo', '') ilike '%' || v_q || '%'));

  select jsonb_build_object('total', coalesce(sum(amount) filter (where state in ('verificada')), 0), 'cantidad', count(*) filter (where state = 'verificada'),
      'conciliado', coalesce(sum(amount) filter (where recon = 'conciliada'), 0), 'cantidad_conciliada', count(*) filter (where recon = 'conciliada'),
      'sin_conciliar', coalesce(sum(amount) filter (where recon = 'sin_conciliar'), 0), 'cantidad_sin_conciliar', count(*) filter (where recon = 'sin_conciliar'),
      'error', coalesce(sum(amount) filter (where recon = 'error'), 0), 'cantidad_error', count(*) filter (where recon = 'error'),
      'manual', coalesce(sum(amount) filter (where recon = 'manual'), 0), 'cantidad_manual', count(*) filter (where recon = 'manual'),
      'no_aplica', coalesce(sum(amount) filter (where recon = 'no_aplica' and state = 'verificada'), 0), 'cantidad_no_aplica', count(*) filter (where recon = 'no_aplica' and state = 'verificada'),
      'filas', count(*),
      'comision', coalesce(sum(mp_fee) filter (where recon = 'conciliada'), 0)) into v_totals from _tx;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.at desc), '[]'::jsonb) into v_rows from (select * from _tx order by at desc limit p_limit offset p_offset) t;
  return jsonb_build_object('filas', v_rows, 'totales', v_totals);
end $$;
revoke all on function public.transactions_overview(uuid, text, text, text, text, timestamptz, timestamptz, int, int) from public, anon;
grant execute on function public.transactions_overview(uuid, text, text, text, text, timestamptz, timestamptz, int, int) to authenticated;

-- Pagos de Mercado Pago que no corresponden a ninguna transacción (plata que entró y nadie cargó, o que no es de la fiesta).
create function public.recon_unmatched_payments(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x->>'hora' desc) from (
    select jsonb_build_object('id', m.id, 'hora', coalesce(m.date_approved, m.date_created), 'monto', round(m.amount), 'comision', m.fee, 'neto', m.net,
      'pagador', coalesce(m.payer_name, m.payer_email), 'medio', coalesce(m.payment_method, m.payment_type), 'tipo', m.operation_type, 'detalle', m.description) x
    from mp_payments m
    where m.event_id = p_event and m.status = 'approved' and m.ignored_at is null
      and not exists (select 1 from orders o where o.id::text = m.external_reference)
      and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
      and coalesce(m.date_approved, m.date_created) > now() - interval '7 days'
    order by coalesce(m.date_approved, m.date_created) desc limit 200) q), '[]'::jsonb);
end $$;
revoke all on function public.recon_unmatched_payments(uuid) from public, anon;
grant execute on function public.recon_unmatched_payments(uuid) to authenticated;

-- Conciliar a mano una transacción con un pago de Mercado Pago (cuando la plata llegó pero el monto o la hora no coinciden).
create function public.recon_link(p_event uuid, p_kind text, p_ref uuid, p_payment text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_amount int; v_p mp_payments; v_exists boolean;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_kind = 'barra' then select paid_extra into v_amount from bar_sales where id = p_ref and event_id = p_event and extra_method = 'qr_mp' and voided_at is null;
  elsif p_kind = 'orden' then select total into v_amount from orders where id = p_ref and event_id = p_event;
  else raise exception 'Tipo inválido' using errcode = '22023'; end if;
  if v_amount is null then raise exception 'Esa transacción no existe o no se concilia con Mercado Pago.' using errcode = '22023'; end if;
  select * into v_p from mp_payments where id = p_payment and event_id = p_event for update;
  if not found or v_p.status <> 'approved' then raise exception 'Ese pago no está aprobado en Mercado Pago.' using errcode = '22023'; end if;
  select exists (select 1 from recon_items where payment_id = p_payment and status in ('conciliada', 'manual') and not (kind = p_kind and ref_id = p_ref)) into v_exists;
  if v_exists then raise exception 'Ese pago ya está conciliado con otra transacción.' using errcode = '22023'; end if;
  if round(v_p.amount) <> v_amount and length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'El monto no coincide: escribí una nota para dejar constancia.' using errcode = '22023'; end if;
  insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at, decided_by)
    values (p_kind, p_ref, p_event, case when round(v_p.amount) = v_amount then 'conciliada' else 'manual' end, p_payment, 'manual', nullif(btrim(coalesce(p_note, '')), ''), now(), now(), auth.uid())
    on conflict (kind, ref_id) do update set status = excluded.status, payment_id = excluded.payment_id, matched_by = 'manual', note = excluded.note, checked_at = now(), matched_at = now(), decided_by = auth.uid();
  perform private.audit(p_event, 'conciliacion.manual', case when p_kind = 'barra' then 'bar_sales' else 'orders' end, p_ref::text, jsonb_build_object('pago', p_payment, 'monto', v_amount, 'monto_mp', round(v_p.amount), 'nota', nullif(btrim(coalesce(p_note, '')), '')));
end $$;
revoke all on function public.recon_link(uuid, text, uuid, text, text) from public, anon;
grant execute on function public.recon_link(uuid, text, uuid, text, text) to authenticated;

-- Dar por buena una transacción sin pago en Mercado Pago (la plata entró por otro lado). Siempre con una nota.
create function public.recon_accept(p_event uuid, p_kind text, p_ref uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_ok boolean;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Escribí una nota: por qué la das por buena.' using errcode = '22023'; end if;
  if p_kind = 'barra' then select exists (select 1 from bar_sales where id = p_ref and event_id = p_event) into v_ok;
  elsif p_kind = 'orden' then select exists (select 1 from orders where id = p_ref and event_id = p_event) into v_ok;
  else raise exception 'Tipo inválido' using errcode = '22023'; end if;
  if not v_ok then raise exception 'Esa transacción no existe.' using errcode = '22023'; end if;
  insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at, decided_by)
    values (p_kind, p_ref, p_event, 'manual', null, 'manual', btrim(p_note), now(), now(), auth.uid())
    on conflict (kind, ref_id) do update set status = 'manual', payment_id = null, matched_by = 'manual', note = btrim(p_note), checked_at = now(), matched_at = now(), decided_by = auth.uid();
  perform private.audit(p_event, 'conciliacion.aceptada', case when p_kind = 'barra' then 'bar_sales' else 'orders' end, p_ref::text, jsonb_build_object('nota', btrim(p_note)));
end $$;
revoke all on function public.recon_accept(uuid, text, uuid, text) from public, anon;
grant execute on function public.recon_accept(uuid, text, uuid, text) to authenticated;

-- Descartar un pago de Mercado Pago que no es de la fiesta (por ejemplo, plata que te mandó un amigo).
create function public.recon_ignore_payment(p_event uuid, p_payment text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Escribí una nota: por qué lo descartás.' using errcode = '22023'; end if;
  update mp_payments set ignored_at = now(), ignored_by = auth.uid(), ignored_note = btrim(p_note) where id = p_payment and event_id = p_event;
  if not found then raise exception 'Ese pago no existe.' using errcode = '22023'; end if;
  perform private.audit(p_event, 'conciliacion.descartado', 'mp_payments', p_payment, jsonb_build_object('nota', btrim(p_note)));
end $$;
revoke all on function public.recon_ignore_payment(uuid, text, text) from public, anon;
grant execute on function public.recon_ignore_payment(uuid, text, text) to authenticated;
