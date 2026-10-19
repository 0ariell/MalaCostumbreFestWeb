-- APLICADA en Supabase (versión 20261019165803).
-- Control de barra: una caja por persona, cierre a ciegas, anulaciones con motivo y retiros de plata durante la noche.
--
-- Idea: cada barman abre SU caja con el fondo que le dieron, cobra, y al cerrar cuenta la plata sin ver cuánto debería haber.
-- El servidor calcula lo esperado (fondo + efectivo cobrado - retiros) y guarda la diferencia con su nombre.
-- Una venta se puede deshacer sola solo en los primeros 5 minutos y con motivo; pasado ese tiempo la resuelve un encargado o un dueño.
-- Sin borrados: todo queda registrado y las cajas cerradas no se pueden modificar.

-- Encargado de barra: una persona con rol Barra que además puede retirar plata y resolver anulaciones. Lo marca un dueño.
alter table public.event_roles add column if not exists bar_lead boolean not null default false;

create or replace function private.is_bar_lead(p_event uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select private.is_owner(p_event) or exists (
    select 1 from event_roles where user_id = auth.uid() and event_id = p_event and role = 'barra' and active and bar_lead);
$$;
revoke execute on function private.is_bar_lead(uuid) from public, anon;

-- ─── Cajas (turnos) ─────────────────────────────────────────────────────────
create table public.bar_shifts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  user_id uuid not null references public.profiles(id),
  station text not null check (btrim(station) <> '' and length(station) <= 40),
  opening_float int not null check (opening_float >= 0),
  opened_at timestamptz not null default now(),
  client_opened_at timestamptz,
  open_ref uuid not null unique,
  closed_at timestamptz,
  closed_by uuid,
  counted_cash int check (counted_cash >= 0),
  expected_cash int,
  difference int,
  cash_sales int,
  withdrawals int,
  close_note text,
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz
);
create unique index bar_shifts_one_open on public.bar_shifts (event_id, user_id) where closed_at is null;
create index bar_shifts_event_idx on public.bar_shifts (event_id, opened_at);
alter table public.bar_shifts enable row level security;
create policy bar_shifts_owner_read on public.bar_shifts for select to authenticated
  using (event_id in (select private.my_owned_events()));

create function private.bar_shift_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'Las cajas no se borran' using errcode = '23514'; end if;
  if new.user_id <> old.user_id or new.event_id <> old.event_id or new.opening_float <> old.opening_float
     or new.opened_at <> old.opened_at or new.open_ref <> old.open_ref or new.station <> old.station then
    raise exception 'El fondo y los datos de apertura de una caja no se modifican' using errcode = '23514';
  end if;
  if old.closed_at is not null and (new.closed_at is distinct from old.closed_at or new.counted_cash is distinct from old.counted_cash
     or new.expected_cash is distinct from old.expected_cash or new.difference is distinct from old.difference
     or new.cash_sales is distinct from old.cash_sales or new.withdrawals is distinct from old.withdrawals
     or new.close_note is distinct from old.close_note or new.closed_by is distinct from old.closed_by) then
    raise exception 'Una caja cerrada no se puede modificar' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function private.bar_shift_guard() from public, anon, authenticated;
create trigger bar_shift_guard before update or delete on public.bar_shifts
  for each row execute function private.bar_shift_guard();

-- ─── Retiros de plata de una caja ───────────────────────────────────────────
create table public.bar_withdrawals (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  shift_id uuid not null references public.bar_shifts(id),
  amount int not null check (amount > 0),
  by uuid not null default auth.uid() references public.profiles(id),
  at timestamptz not null default now(),
  note text,
  client_ref uuid unique
);
create index bar_withdrawals_shift_idx on public.bar_withdrawals (shift_id);
alter table public.bar_withdrawals enable row level security;
create policy bar_withdrawals_owner_read on public.bar_withdrawals for select to authenticated
  using (event_id in (select private.my_owned_events()));

-- ─── Pedidos para deshacer una venta fuera de los 5 minutos ─────────────────
create table public.bar_void_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  sale_id uuid not null references public.bar_sales(id),
  requested_by uuid not null references public.profiles(id),
  reason text not null check (length(btrim(reason)) >= 3),
  requested_at timestamptz not null default now(),
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobada', 'rechazada')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_note text
);
create unique index bar_void_requests_one_pending on public.bar_void_requests (sale_id) where status = 'pendiente';
create index bar_void_requests_event_idx on public.bar_void_requests (event_id, status);
alter table public.bar_void_requests enable row level security;
create policy bar_void_requests_owner_read on public.bar_void_requests for select to authenticated
  using (event_id in (select private.my_owned_events()));

-- ─── Cada venta queda en la caja abierta de quien cobra ─────────────────────
alter table public.bar_sales
  add column shift_id uuid references public.bar_shifts(id),
  add column void_reason text,
  add column void_requested_by uuid;
create index bar_sales_shift_idx on public.bar_sales (shift_id);

create function private.bar_sale_shift() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_shift uuid;
begin
  select id into v_shift from bar_shifts where event_id = new.event_id and user_id = new."by" and closed_at is null for share;
  if v_shift is null then raise exception 'Abrí tu caja antes de cobrar.' using errcode = '22023'; end if;
  new.shift_id := v_shift;
  return new;
end $$;
revoke execute on function private.bar_sale_shift() from public, anon, authenticated;
create trigger bar_sale_shift before insert on public.bar_sales
  for each row execute function private.bar_sale_shift();

-- ─── Helpers ────────────────────────────────────────────────────────────────
create function private.bar_shift_json(p_shift bar_shifts) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', p_shift.id, 'user_id', p_shift.user_id, 'station', p_shift.station, 'opening_float', p_shift.opening_float,
    'opened_at', p_shift.opened_at, 'closed_at', p_shift.closed_at);
$$;
revoke execute on function private.bar_shift_json(bar_shifts) from public, anon;

-- Efectivo que debería haber en una caja ahora: fondo + efectivo cobrado (sin ventas deshechas) - retiros.
create function private.bar_shift_expected(p_shift uuid) returns int
language sql stable security definer set search_path = public as $$
  select s.opening_float
    + coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'efectivo' and voided_at is null), 0)
    - coalesce((select sum(amount) from bar_withdrawals where shift_id = s.id), 0)
  from bar_shifts s where s.id = p_shift;
$$;
revoke execute on function private.bar_shift_expected(uuid) from public, anon, authenticated;

-- Deshacer una venta: devuelve saldo y beneficio y deja el motivo y quién lo pidió.
create function private.bar_apply_void(p_sale uuid, p_reason text, p_requested_by uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_s bar_sales;
begin
  select * into v_s from bar_sales where id = p_sale for update;
  if not found or v_s.voided_at is not null then return; end if;
  update bar_sales set voided_at = now(), voided_by = auth.uid(), void_reason = p_reason, void_requested_by = p_requested_by where id = v_s.id;
  if v_s.from_wallet > 0 then
    update wallets set balance = balance + v_s.from_wallet where id = v_s.wallet_id;
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (v_s.wallet_id, v_s.from_wallet, 'ajuste', v_s.id, auth.uid());
  end if;
  if v_s.perk_link is not null then update benefit_links set used_at = null, used_sale = null where id = v_s.perk_link; end if;
  perform private.audit(v_s.event_id, 'barra.venta_anulada', 'bar_sales', v_s.id::text,
    jsonb_build_object('motivo', p_reason, 'total', v_s.total, 'efectivo', case when v_s.extra_method = 'efectivo' then v_s.paid_extra else 0 end,
                       'vendedor', v_s."by", 'pedida_por', p_requested_by));
end $$;
revoke execute on function private.bar_apply_void(uuid, text, uuid) from public, anon, authenticated;

-- ─── Abrir caja ─────────────────────────────────────────────────────────────
-- p_ref hace que repetir el pedido (por ejemplo al volver la señal) no abra dos cajas.
create function public.bar_shift_open(p_event uuid, p_station text, p_float int, p_ref uuid, p_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_s bar_shifts; v_station text := btrim(coalesce(p_station, ''));
begin
  if v_uid is null or (not private.has_role(p_event, 'barra') and not private.is_owner(p_event)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_ref is null then raise exception 'Pedido inválido' using errcode = '22023'; end if;
  select * into v_s from bar_shifts where open_ref = p_ref;
  if found then
    if v_s.user_id <> v_uid then raise exception 'Sin permiso' using errcode = '42501'; end if;
    return private.bar_shift_json(v_s);
  end if;
  if v_station = '' or length(v_station) > 40 then raise exception 'Ponele un nombre a la barra (hasta 40 letras).' using errcode = '22023'; end if;
  if p_float is null or p_float < 0 or p_float > 5000000 then raise exception 'Revisá la plata con la que abrís la caja.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('shift:' || p_event::text || ':' || v_uid::text, 0));
  select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at is null;
  if found then return private.bar_shift_json(v_s) || jsonb_build_object('ya_abierta', true); end if;
  insert into bar_shifts (event_id, user_id, station, opening_float, open_ref, client_opened_at)
  values (p_event, v_uid, v_station, p_float, p_ref, case when p_at between now() - interval '12 hours' and now() then p_at end)
  returning * into v_s;
  perform private.audit(p_event, 'barra.caja_abierta', 'bar_shifts', v_s.id::text, jsonb_build_object('barra', v_station, 'fondo', p_float));
  return private.bar_shift_json(v_s);
end $$;
revoke execute on function public.bar_shift_open(uuid, text, int, uuid, timestamptz) from public, anon;
grant execute on function public.bar_shift_open(uuid, text, int, uuid, timestamptz) to authenticated;

-- ─── Cerrar caja (a ciegas: el servidor compara, el celular nunca ve lo esperado antes) ────────
create function public.bar_shift_close(p_event uuid, p_counted int, p_note text default null, p_shift uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_s bar_shifts; v_cash int; v_wd int; v_exp int;
begin
  if v_uid is null or (not private.has_role(p_event, 'barra') and not private.is_owner(p_event)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_counted is null or p_counted < 0 or p_counted > 50000000 then raise exception 'Revisá la plata que contaste.' using errcode = '22023'; end if;
  if p_shift is null then
    select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at is null for update;
    if not found then
      -- Si la respuesta de un cierre se perdió y se reintenta, se devuelve el mismo resultado.
      select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at > now() - interval '10 minutes' order by closed_at desc limit 1;
      if not found then raise exception 'No tenés una caja abierta.' using errcode = '22023'; end if;
    end if;
  else
    select * into v_s from bar_shifts where id = p_shift and event_id = p_event for update;
    if not found then raise exception 'Esa caja no existe.' using errcode = '22023'; end if;
    if v_s.user_id <> v_uid and not private.is_bar_lead(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  end if;
  if v_s.closed_at is not null then
    return jsonb_build_object('cerrada', true, 'esperado', v_s.expected_cash, 'contado', v_s.counted_cash, 'diferencia', v_s.difference, 'repetido', true);
  end if;
  if exists (select 1 from bar_void_requests r join bar_sales s on s.id = r.sale_id where s.shift_id = v_s.id and r.status = 'pendiente') then
    raise exception 'Hay un pedido para deshacer una venta esperando al encargado. Resolvelo antes de cerrar la caja.' using errcode = '22023';
  end if;
  select coalesce(sum(paid_extra), 0) into v_cash from bar_sales where shift_id = v_s.id and extra_method = 'efectivo' and voided_at is null;
  select coalesce(sum(amount), 0) into v_wd from bar_withdrawals where shift_id = v_s.id;
  v_exp := v_s.opening_float + v_cash - v_wd;
  update bar_shifts set closed_at = now(), closed_by = v_uid, counted_cash = p_counted, expected_cash = v_exp, difference = p_counted - v_exp,
    cash_sales = v_cash, withdrawals = v_wd, close_note = nullif(btrim(coalesce(p_note, '')), '') where id = v_s.id;
  perform private.audit(p_event, 'barra.caja_cerrada', 'bar_shifts', v_s.id::text,
    jsonb_build_object('barra', v_s.station, 'fondo', v_s.opening_float, 'efectivo', v_cash, 'retiros', v_wd, 'esperado', v_exp,
                       'contado', p_counted, 'diferencia', p_counted - v_exp, 'cajero', v_s.user_id, 'por_encargado', v_s.user_id <> v_uid));
  return jsonb_build_object('cerrada', true, 'esperado', v_exp, 'contado', p_counted, 'diferencia', p_counted - v_exp);
end $$;
revoke execute on function public.bar_shift_close(uuid, int, text, uuid) from public, anon;
grant execute on function public.bar_shift_close(uuid, int, text, uuid) to authenticated;

-- ─── Retirar plata de una caja (encargado o dueño; no de la propia) ─────────
create function public.bar_withdraw(p_event uuid, p_shift uuid, p_amount int, p_ref uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_s bar_shifts;
begin
  if v_uid is null or not private.is_bar_lead(p_event) then raise exception 'Solo un encargado o un dueño puede retirar plata.' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 5000000 then raise exception 'Revisá el monto a retirar.' using errcode = '22023'; end if;
  if p_ref is null then raise exception 'Pedido inválido' using errcode = '22023'; end if;
  select * into v_s from bar_shifts where id = p_shift and event_id = p_event for update;
  if not found then raise exception 'Esa caja no existe.' using errcode = '22023'; end if;
  if v_s.user_id = v_uid then raise exception 'No podés retirar de tu propia caja: que lo haga otra persona.' using errcode = '42501'; end if;
  if exists (select 1 from bar_withdrawals where client_ref = p_ref) then
    return jsonb_build_object('repetido', true, 'esperado', private.bar_shift_expected(v_s.id));
  end if;
  if v_s.closed_at is not null then raise exception 'Esa caja ya está cerrada.' using errcode = '22023'; end if;
  insert into bar_withdrawals (event_id, shift_id, amount, note, client_ref) values (p_event, v_s.id, p_amount, nullif(btrim(coalesce(p_note, '')), ''), p_ref);
  perform private.audit(p_event, 'barra.retiro', 'bar_shifts', v_s.id::text, jsonb_build_object('monto', p_amount, 'cajero', v_s.user_id, 'barra', v_s.station));
  return jsonb_build_object('esperado', private.bar_shift_expected(v_s.id));
end $$;
revoke execute on function public.bar_withdraw(uuid, uuid, int, uuid, text) from public, anon;
grant execute on function public.bar_withdraw(uuid, uuid, int, uuid, text) to authenticated;

-- ─── Deshacer una venta ─────────────────────────────────────────────────────
-- Quien la cobró puede deshacerla solo si pasaron menos de 5 minutos y su caja sigue abierta. Después se genera un pedido
-- para el encargado. El encargado y los dueños pueden deshacer cualquier venta (con motivo), salvo las propias fuera de tiempo.
create function public.bar_void_v2(p_ref uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_s bar_sales; v_uid uuid := auth.uid(); v_sh bar_shifts; v_reason text := btrim(coalesce(p_reason, '')); v_recent boolean; v_req uuid;
begin
  select * into v_s from bar_sales where client_ref = p_ref for update;
  if not found then return jsonb_build_object('estado', 'no_existe'); end if;
  if v_uid is null or (not private.has_role(v_s.event_id, 'barra') and not private.is_owner(v_s.event_id)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_s.voided_at is not null then return jsonb_build_object('estado', 'ya_anulada'); end if;
  if length(v_reason) < 3 then raise exception 'Escribí el motivo.' using errcode = '22023'; end if;
  select * into v_sh from bar_shifts where id = v_s.shift_id;
  v_recent := least(now() - v_s.at, now() - v_s.accepted_at) <= interval '5 minutes';
  if private.is_bar_lead(v_s.event_id) and (v_s."by" <> v_uid or v_recent or private.is_owner(v_s.event_id)) then
    if v_sh.closed_at is not null and not private.is_owner(v_s.event_id) then raise exception 'Esa caja ya está cerrada: lo resuelve un dueño.' using errcode = '22023'; end if;
    perform private.bar_apply_void(v_s.id, v_reason, case when v_s."by" <> v_uid then v_s."by" end);
    return jsonb_build_object('estado', 'anulada');
  end if;
  if v_s."by" <> v_uid then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_sh.closed_at is not null then raise exception 'Tu caja ya está cerrada: pedile a un dueño que lo revise.' using errcode = '22023'; end if;
  if v_recent then
    perform private.bar_apply_void(v_s.id, v_reason, null);
    return jsonb_build_object('estado', 'anulada');
  end if;
  insert into bar_void_requests (event_id, sale_id, requested_by, reason) values (v_s.event_id, v_s.id, v_uid, v_reason)
    on conflict (sale_id) where status = 'pendiente' do nothing returning id into v_req;
  if v_req is null then select id into v_req from bar_void_requests where sale_id = v_s.id and status = 'pendiente'; end if;
  perform private.audit(v_s.event_id, 'barra.anulacion_pedida', 'bar_sales', v_s.id::text, jsonb_build_object('motivo', v_reason, 'total', v_s.total));
  return jsonb_build_object('estado', 'pedido', 'pedido', v_req);
end $$;
revoke execute on function public.bar_void_v2(uuid, text) from public, anon;
grant execute on function public.bar_void_v2(uuid, text) to authenticated;

-- La función vieja se podía usar sin motivo: ahora solo avisa que hay que actualizar la app.
create or replace function public.bar_void(p_ref uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  raise exception 'Actualizá la app: ahora para deshacer una venta hay que escribir el motivo.' using errcode = '22023';
end $$;

create function public.bar_void_decide(p_request uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_r bar_void_requests; v_s bar_sales; v_sh bar_shifts;
begin
  select * into v_r from bar_void_requests where id = p_request for update;
  if not found then raise exception 'Ese pedido no existe.' using errcode = '22023'; end if;
  if v_uid is null or not private.is_bar_lead(v_r.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_r.status <> 'pendiente' then return jsonb_build_object('estado', v_r.status, 'repetido', true); end if;
  if v_r.requested_by = v_uid and not private.is_owner(v_r.event_id) then raise exception 'No podés resolver tu propio pedido: que lo haga otra persona.' using errcode = '42501'; end if;
  select * into v_s from bar_sales where id = v_r.sale_id for update;
  select * into v_sh from bar_shifts where id = v_s.shift_id;
  if p_approve and v_sh.closed_at is not null and not private.is_owner(v_r.event_id) then
    raise exception 'Esa caja ya está cerrada: lo resuelve un dueño.' using errcode = '22023';
  end if;
  if p_approve then perform private.bar_apply_void(v_s.id, v_r.reason, v_r.requested_by); end if;
  update bar_void_requests set status = case when p_approve then 'aprobada' else 'rechazada' end, decided_by = v_uid, decided_at = now(),
    decision_note = nullif(btrim(coalesce(p_note, '')), '') where id = v_r.id;
  perform private.audit(v_r.event_id, 'barra.anulacion_resuelta', 'bar_sales', v_s.id::text,
    jsonb_build_object('aprobada', p_approve, 'motivo', v_r.reason, 'total', v_s.total, 'nota', nullif(btrim(coalesce(p_note, '')), '')));
  return jsonb_build_object('estado', case when p_approve then 'aprobada' else 'rechazada' end);
end $$;
revoke execute on function public.bar_void_decide(uuid, boolean, text) from public, anon;
grant execute on function public.bar_void_decide(uuid, boolean, text) to authenticated;

-- ─── Lo que ve el barman: su caja, sus ventas y sus pedidos (sin lo que "debería haber") ─────────────
create function public.bar_me(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_s bar_shifts;
begin
  if v_uid is null or (not private.has_role(p_event, 'barra') and not private.is_owner(p_event)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at is null;
  return jsonb_build_object(
    'encargado', private.is_bar_lead(p_event),
    'caja', case when v_s.id is null then null else private.bar_shift_json(v_s) || jsonb_build_object(
      'ventas', (select count(*) from bar_sales where shift_id = v_s.id and voided_at is null),
      'retiros', coalesce((select jsonb_agg(jsonb_build_object('monto', w.amount, 'hora', w.at, 'por', p.name, 'nota', w.note) order by w.at)
                             from bar_withdrawals w left join profiles p on p.id = w.by where w.shift_id = v_s.id), '[]'::jsonb)) end,
    'pedidos', coalesce((select jsonb_agg(x order by x->>'pedido_a' desc) from (
      select jsonb_build_object('id', r.id, 'ref', s.client_ref, 'estado', r.status, 'motivo', r.reason, 'nota', r.decision_note,
             'total', s.total, 'pedido_a', r.requested_at, 'resuelto_a', r.decided_at) x
        from bar_void_requests r join bar_sales s on s.id = r.sale_id
       where r.requested_by = v_uid and r.event_id = p_event and r.requested_at > now() - interval '12 hours'
       order by r.requested_at desc limit 8) q), '[]'::jsonb),
    'por_resolver', case when private.is_bar_lead(p_event) then (select count(*) from bar_void_requests where event_id = p_event and status = 'pendiente') else 0 end);
end $$;
revoke execute on function public.bar_me(uuid) from public, anon;
grant execute on function public.bar_me(uuid) to authenticated;

create function public.bar_my_sales(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_s bar_shifts;
begin
  if v_uid is null or (not private.has_role(p_event, 'barra') and not private.is_owner(p_event)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at is null;
  if v_s.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x->>'hora' desc) from (
    select jsonb_build_object('ref', s.client_ref, 'hora', s.at, 'total', s.total, 'efectivo', case when s.extra_method = 'efectivo' then s.paid_extra else 0 end,
        'transferencia', case when s.extra_method = 'qr_mp' then s.paid_extra else 0 end, 'saldo', s.from_wallet, 'beneficio', s.discount,
        'anulada', s.voided_at, 'motivo', s.void_reason,
        'productos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', p.name, 'cantidad', (i->>'quantity')::int)), '[]'::jsonb)
                        from jsonb_array_elements(s.items) i left join bar_products p on p.id = (i->>'product_id')::uuid),
        'pedido', (select jsonb_build_object('estado', r.status, 'nota', r.decision_note) from bar_void_requests r where r.sale_id = s.id order by r.requested_at desc limit 1)) x
      from bar_sales s where s.shift_id = v_s.id order by s.at desc limit 60) q), '[]'::jsonb);
end $$;
revoke execute on function public.bar_my_sales(uuid) from public, anon;
grant execute on function public.bar_my_sales(uuid) to authenticated;

-- ─── Lo que ve el encargado: cajas abiertas con su efectivo esperado y los pedidos por resolver ─────────
create function public.bar_board(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_bar_lead(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'cajas', coalesce((select jsonb_agg(x order by x->>'abierta_a') from (
      select jsonb_build_object('id', s.id, 'user_id', s.user_id, 'nombre', p.name, 'barra', s.station, 'abierta_a', s.opened_at, 'fondo', s.opening_float,
        'ventas', (select count(*) from bar_sales where shift_id = s.id and voided_at is null),
        'efectivo', coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'efectivo' and voided_at is null), 0),
        'transferencia', coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'qr_mp' and voided_at is null), 0),
        'anuladas', (select count(*) from bar_sales where shift_id = s.id and voided_at is not null),
        'retiros', coalesce((select sum(amount) from bar_withdrawals where shift_id = s.id), 0),
        'esperado', private.bar_shift_expected(s.id)) x
        from bar_shifts s join profiles p on p.id = s.user_id where s.event_id = p_event and s.closed_at is null) q), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(x order by x->>'pedido_a') from (
      select jsonb_build_object('id', r.id, 'motivo', r.reason, 'pedido_a', r.requested_at, 'quien', p.name, 'barra', sh.station, 'propio', r.requested_by = auth.uid(),
        'venta_a', s.at, 'total', s.total, 'metodo', s.extra_method,
        'productos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', bp.name, 'cantidad', (i->>'quantity')::int)), '[]'::jsonb)
                        from jsonb_array_elements(s.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid)) x
        from bar_void_requests r join bar_sales s on s.id = r.sale_id join profiles p on p.id = r.requested_by left join bar_shifts sh on sh.id = s.shift_id
       where r.event_id = p_event and r.status = 'pendiente') q), '[]'::jsonb));
end $$;
revoke execute on function public.bar_board(uuid) from public, anon;
grant execute on function public.bar_board(uuid) to authenticated;

-- ─── Lo que ve el dueño: todas las cajas de la noche, con los números para detectar problemas ───────────
create function public.bar_control(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'cajas', coalesce((select jsonb_agg(x order by x->>'abierta_a') from (
      select jsonb_build_object('id', s.id, 'user_id', s.user_id, 'nombre', p.name, 'barra', s.station, 'abierta_a', s.opened_at, 'cerrada_a', s.closed_at,
        'fondo', s.opening_float, 'cerrada', s.closed_at is not null, 'por_encargado', s.closed_by is not null and s.closed_by <> s.user_id,
        'cerrada_por', cb.name, 'nota_cierre', s.close_note, 'nota_revision', s.review_note,
        'ventas', (select count(*) from bar_sales where shift_id = s.id and voided_at is null),
        'total', coalesce((select sum(total) from bar_sales where shift_id = s.id and voided_at is null), 0),
        'efectivo', coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'efectivo' and voided_at is null), 0),
        'transferencia', coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'qr_mp' and voided_at is null), 0),
        'saldo', coalesce((select sum(from_wallet + discount) from bar_sales where shift_id = s.id and voided_at is null), 0),
        'anuladas', (select count(*) from bar_sales where shift_id = s.id and voided_at is not null),
        'anuladas_total', coalesce((select sum(total) from bar_sales where shift_id = s.id and voided_at is not null), 0),
        'anuladas_con_pedido', (select count(*) from bar_void_requests r join bar_sales z on z.id = r.sale_id where z.shift_id = s.id and r.status = 'aprobada'),
        'retiros', coalesce((select sum(amount) from bar_withdrawals where shift_id = s.id), 0),
        'esperado', case when s.closed_at is null then private.bar_shift_expected(s.id) else s.expected_cash end,
        'contado', s.counted_cash, 'diferencia', s.difference) x
        from bar_shifts s join profiles p on p.id = s.user_id left join profiles cb on cb.id = s.closed_by where s.event_id = p_event) q), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(x order by x->>'pedido_a' desc) from (
      select jsonb_build_object('id', r.id, 'estado', r.status, 'motivo', r.reason, 'pedido_a', r.requested_at, 'resuelto_a', r.decided_at, 'nota', r.decision_note,
        'quien', p.name, 'resolvio', d.name, 'barra', sh.station, 'total', s.total, 'venta_a', s.at,
        'productos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', bp.name, 'cantidad', (i->>'quantity')::int)), '[]'::jsonb)
                        from jsonb_array_elements(s.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid)) x
        from bar_void_requests r join bar_sales s on s.id = r.sale_id join profiles p on p.id = r.requested_by
        left join profiles d on d.id = r.decided_by left join bar_shifts sh on sh.id = s.shift_id
       where r.event_id = p_event order by r.requested_at desc limit 100) q), '[]'::jsonb),
    'anulaciones', coalesce((select jsonb_agg(x order by x->>'hora' desc) from (
      select jsonb_build_object('shift_id', s.shift_id, 'hora', s.voided_at, 'motivo', s.void_reason, 'total', s.total, 'con_pedido', s.void_requested_by is not null) x
        from bar_sales s where s.event_id = p_event and s.voided_at is not null order by s.voided_at desc limit 300) q), '[]'::jsonb),
    'retiros', coalesce((select jsonb_agg(x order by x->>'hora') from (
      select jsonb_build_object('shift_id', w.shift_id, 'monto', w.amount, 'hora', w.at, 'por', p.name, 'nota', w.note) x
        from bar_withdrawals w left join profiles p on p.id = w.by where w.event_id = p_event) q), '[]'::jsonb));
end $$;
revoke execute on function public.bar_control(uuid) from public, anon;
grant execute on function public.bar_control(uuid) to authenticated;

-- Nota del dueño sobre una caja cerrada ("explicado: se le dio vuelto de más a un VIP"). No cambia los números.
create function public.bar_shift_review(p_shift uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_s bar_shifts;
begin
  select * into v_s from bar_shifts where id = p_shift;
  if not found then raise exception 'Esa caja no existe.' using errcode = '22023'; end if;
  if auth.uid() is null or not private.is_owner(v_s.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update bar_shifts set review_note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now() where id = v_s.id;
  perform private.audit(v_s.event_id, 'barra.caja_revisada', 'bar_shifts', v_s.id::text, jsonb_build_object('nota', nullif(btrim(coalesce(p_note, '')), ''), 'cajero', v_s.user_id));
end $$;
revoke execute on function public.bar_shift_review(uuid, text) from public, anon;
grant execute on function public.bar_shift_review(uuid, text) to authenticated;

-- Marcar quién es encargado de barra (solo dueños; la persona tiene que tener el rol Barra).
create function public.set_bar_lead(p_event uuid, p_user uuid, p_lead boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update event_roles set bar_lead = coalesce(p_lead, false) where user_id = p_user and event_id = p_event and role = 'barra' and active;
  if not found then raise exception 'Esa persona no tiene el acceso de Barra.' using errcode = '22023'; end if;
  perform private.audit(p_event, 'barra.encargado', 'event_roles', p_user::text, jsonb_build_object('encargado', coalesce(p_lead, false)));
end $$;
revoke execute on function public.set_bar_lead(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_bar_lead(uuid, uuid, boolean) to authenticated;
