-- APLICADA en Supabase (versiones 20261019220623 a 20261019220653, en 3 partes).
-- Registro de escaneos de QR (puerta y barra) para el panel "Escaneos de QR".
--
-- Cada vez que la puerta o la barra lee un QR queda una fila: si dio válido o no, por qué, de quién es la entrada,
-- qué tipo es, cuánto saldo tenía, quién escaneó, en qué puerta o barra y si fue sin señal.
-- No se cambia ninguna regla: las funciones de siempre pasan a llamarse *_core (en el esquema private)
-- y las públicas, con el mismo nombre y los mismos parámetros, llaman a la de siempre y anotan el resultado.
-- Lo que se rechaza por permisos (error) no se anota: la base deshace todo lo de ese pedido.
-- Nunca se guarda el QR completo (es la "llave" de la entrada): solo el comienzo, para reconocer QR truchos.

create table public.qr_scans (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id),
  at timestamptz not null default now(),
  logged_at timestamptz not null default now(),
  place text not null check (place in ('puerta', 'barra')),
  action text not null check (action in ('ingreso', 'grupo', 'grupo_ingreso', 'manual', 'sin_senal', 'consulta')),
  ok boolean not null,
  reason text,
  ticket_id uuid,
  holder_name text,
  holder_dni text,
  ticket_type text,
  vip boolean,
  balance int,
  balance_due int,
  group_size int,
  admitted int,
  fixed_qr boolean,
  gate text,
  device text,
  scanned_by uuid,
  token_hint text
);
create index qr_scans_event_idx on public.qr_scans (event_id, at desc);
create index qr_scans_ticket_idx on public.qr_scans (ticket_id, at desc);
alter table public.qr_scans enable row level security;
create policy qr_scans_owner_read on public.qr_scans for select to authenticated
  using (event_id in (select private.my_owned_events()));
revoke insert, update on public.qr_scans from anon, authenticated;

-- Los escaneos no se cambian.
create function private.qr_scans_immutable() returns trigger language plpgsql as $$
begin raise exception 'Los escaneos no se modifican.' using errcode = '42501'; end $$;
create trigger qr_scans_immutable before update on public.qr_scans for each row execute function private.qr_scans_immutable();

create function private.log_scan(p_place text, p_action text, p_ticket uuid, p_res jsonb, p_gate text, p_device text,
  p_at timestamptz default now(), p_token text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_t tickets; v_event uuid; v_type text; v_vip boolean; v_bal int; v_due int;
begin
  if p_ticket is not null then select * into v_t from tickets where id = p_ticket; end if;
  if v_t.id is null and p_token is not null then
    begin select * into v_t from tickets where id = split_part(btrim(p_token), '.', 2)::uuid; exception when others then null; end;
  end if;
  v_event := v_t.event_id;
  if v_event is null then
    -- QR que no es de ninguna entrada: se anota en el evento donde trabaja quien escaneó.
    select r.event_id into v_event from event_roles r
     where r.user_id = auth.uid() and r.active and r.role::text in (case when p_place = 'barra' then 'barra' else 'puerta' end, 'owner')
     order by (r.role::text = 'owner'), r.event_id limit 1;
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
  -- Anotar nunca puede trabar la puerta ni la barra.
  raise warning 'No se pudo anotar el escaneo: %', sqlerrm;
end $$;
revoke all on function private.log_scan(text, text, uuid, jsonb, text, text, timestamptz, text) from public, anon, authenticated;

-- ─── Las funciones de siempre pasan a private.*_core ───────────────────────
alter function public.pass_check(text, text, text, int) rename to pass_check_core;
alter function public.pass_check_core(text, text, text, int) set schema private;
alter function public.pass_admit(uuid, int, text, text) rename to pass_admit_core;
alter function public.pass_admit_core(uuid, int, text, text) set schema private;
alter function public.door_admit(uuid, text, text) rename to door_admit_core;
alter function public.door_admit_core(uuid, text, text) set schema private;
alter function public.door_sync(jsonb, text, text) rename to door_sync_core;
alter function public.door_sync_core(jsonb, text, text) set schema private;
alter function public.bar_lookup_v2(text) rename to bar_lookup_v2_core;
alter function public.bar_lookup_v2_core(text) set schema private;
revoke all on function private.pass_check_core(text, text, text, int), private.pass_admit_core(uuid, int, text, text),
  private.door_admit_core(uuid, text, text), private.door_sync_core(jsonb, text, text), private.bar_lookup_v2_core(text) from public, anon, authenticated;

-- Puerta: leer un QR (entrada sola o grupo).
create function public.pass_check(p_token text, p_gate text, p_device text, p_count int default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := private.pass_check_core(p_token, p_gate, p_device, p_count); v_id uuid;
begin
  v_id := coalesce((v->>'pass_id')::uuid, (private.qr_verify(p_token)->>'id')::uuid);
  perform private.log_scan('puerta', case when (v->>'group')::boolean and (v->>'pending')::boolean then 'grupo' when (v->>'group')::boolean then 'grupo_ingreso' else 'ingreso' end,
    v_id, v, p_gate, p_device, now(), p_token);
  return v;
end $$;

-- Puerta: confirmar cuántos de un grupo entran.
create function public.pass_admit(p_pass uuid, p_count int, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := private.pass_admit_core(p_pass, p_count, p_gate, p_device);
begin
  perform private.log_scan('puerta', 'grupo_ingreso', p_pass, v, p_gate, p_device);
  return v;
end $$;

-- Puerta: hacer entrar a alguien desde la lista (sin QR).
create function public.door_admit(p_ticket uuid, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := private.door_admit_core(p_ticket, p_gate, p_device);
begin
  perform private.log_scan('puerta', 'manual', p_ticket, v, p_gate, p_device);
  return v;
end $$;

-- Puerta: los ingresos que se hicieron sin señal y se suben después.
create function public.door_sync(p_items jsonb, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := private.door_sync_core(p_items, p_gate, p_device); v_item jsonb; v_id uuid; v_at timestamptz; v_conf jsonb;
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    begin v_id := (v_item->>'ticket_id')::uuid; v_at := (v_item->>'at')::timestamptz; exception when others then continue; end;
    -- Un reintento del mismo lote no se anota dos veces.
    continue when exists (select 1 from qr_scans where ticket_id = v_id and action = 'sin_senal' and at = v_at);
    select c into v_conf from jsonb_array_elements(coalesce(v->'conflicts', '[]')) c where c->>'ticket_id' = v_id::text limit 1;
    perform private.log_scan('puerta', 'sin_senal', v_id,
      case when v_conf is null then '{"ok":true}'::jsonb else jsonb_build_object('ok', false, 'reason', v_conf->>'reason', 'name', v_conf->>'name') end,
      p_gate, p_device, v_at);
    v_conf := null;
  end loop;
  return v;
end $$;

-- Barra: leer el QR para ver saldo y beneficios.
create function public.bar_lookup_v2(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := private.bar_lookup_v2_core(p_token); v_id uuid;
begin
  v_id := coalesce((v->>'ticket_id')::uuid, (private.qr_verify(p_token)->>'id')::uuid);
  perform private.log_scan('barra', 'consulta', v_id, v, null, null, now(), p_token);
  return v;
end $$;

revoke all on function public.pass_check(text, text, text, int), public.pass_admit(uuid, int, text, text), public.door_admit(uuid, text, text),
  public.door_sync(jsonb, text, text), public.bar_lookup_v2(text) from public, anon;
grant execute on function public.pass_check(text, text, text, int), public.pass_admit(uuid, int, text, text), public.door_admit(uuid, text, text),
  public.door_sync(jsonb, text, text), public.bar_lookup_v2(text) to authenticated, service_role;

-- ─── Lo que ve el dueño ─────────────────────────────────────────────────────
-- p_place: 'puerta' | 'barra' | null. p_result: 'validos' | 'invalidos' | null. p_ticket: el historial de una entrada.
create function public.qr_scans_overview(p_event uuid, p_place text default null, p_result text default null, p_q text default null,
  p_ticket uuid default null, p_from timestamptz default null, p_to timestamptz default null, p_limit int default 200, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb; v_q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  p_limit := least(greatest(coalesce(p_limit, 200), 1), 500); p_offset := greatest(coalesce(p_offset, 0), 0);
  with base as (
    select s.*, coalesce(u.name, 'Sin nombre') as who
      from qr_scans s left join profiles u on u.id = s.scanned_by
     where s.event_id = p_event and (p_place is null or s.place = p_place) and (p_ticket is null or s.ticket_id = p_ticket)
       and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
       and (v_q is null or s.holder_name ilike '%' || v_q || '%' or s.holder_dni ilike '%' || v_q || '%' or s.ticket_type ilike '%' || v_q || '%'
            or coalesce(s.gate, '') ilike '%' || v_q || '%' or coalesce(u.name, '') ilike '%' || v_q || '%' or s.ticket_id::text ilike v_q || '%')
  ), tx as (
    select * from base where p_result is null or (p_result = 'validos' and ok) or (p_result = 'invalidos' and not ok)
  )
  select jsonb_build_object(
    'filas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'hora', t.at, 'subido', t.logged_at, 'lugar', t.place, 'accion', t.action, 'ok', t.ok,
        'motivo', t.reason, 'entrada', t.ticket_id, 'nombre', t.holder_name, 'dni', t.holder_dni, 'tipo', t.ticket_type, 'vip', t.vip,
        'saldo', t.balance, 'debe', t.balance_due, 'grupo', t.group_size, 'entraron', t.admitted, 'fijo', t.fixed_qr,
        'puesto', t.gate, 'equipo', t.device, 'quien', t.who, 'qr', t.token_hint) order by t.at desc, t.id desc)
      from (select * from tx order by at desc, id desc limit p_limit offset p_offset) t), '[]'::jsonb),
    'totales', (select jsonb_build_object('total', count(*), 'validos', count(*) filter (where ok), 'invalidos', count(*) filter (where not ok),
        'puerta', count(*) filter (where place = 'puerta'), 'barra', count(*) filter (where place = 'barra'),
        'sin_senal', count(*) filter (where action = 'sin_senal'), 'manual', count(*) filter (where action = 'manual'),
        'filas', (select count(*) from tx),
        'motivos', coalesce((select jsonb_object_agg(reason, n) from (select reason, count(*) n from base where not ok group by reason) m), '{}'::jsonb))
      from base)) into v_out;
  return v_out;
end $$;
revoke all on function public.qr_scans_overview(uuid, text, text, text, uuid, timestamptz, timestamptz, int, int) from public, anon;
grant execute on function public.qr_scans_overview(uuid, text, text, text, uuid, timestamptz, timestamptz, int, int) to authenticated;
