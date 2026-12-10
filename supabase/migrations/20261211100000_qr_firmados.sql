-- F7.2: QR firmados. QR nuevo `MC2.<entrada>.<generación>.<firma>`:
--   · firma = Ed25519 (64 bytes en base64url) de "MC2.<entrada>.<generación>", hecha por el servidor (función qr-firmar).
--   · generación = 8 hex de sha256('gen.' || secreto de la entrada): cambia al transferir o repartir, y el QR viejo deja de
--     servir (igual que el MC1).
--   · La clave privada se guarda solo en la base (private.qr_signing, sin acceso desde la web); la usa la función que firma
--     con la clave de servicio. La clave pública la baja la puerta para validar sin señal.
--   · En línea no hace falta Ed25519 en la base: las firmas válidas quedan guardadas (private.qr_signatures) y se compara.
--   · Interruptor por fecha, settings.qr_firma: 'no' (como antes, solo MC1), 'ambos' (se muestra MC2 y la puerta acepta
--     también MC1; por omisión) o 'solo' (solo MC2: la lista de la puerta ya no trae la clave de cada entrada, que permitía
--     fabricar MC1). Volver atrás de una fecha: owner_set_qr_mode(fecha, 'no').
-- Volver atrás (todo). Orden seguro: 1) pasar todas las fechas a 'no' (owner_set_qr_mode): mails y Mis entradas vuelven
--   al MC1 y la puerta en línea sigue aceptando los MC2 que ya salieron; 2) dejar private.qr_verify como está (acepta
--   MC1 y MC2; revertirla haría que los mails ya enviados con MC2 den "formato"); 3) si igual hay que sacar todo:
--   private.verify_qr, private.mail_pass, public.my_ticket_secrets, public.sandbox_qr_list y public.door_list_v2 vuelven a
--   la línea base (00000000000000_baseline.sql); private.tick, a la versión de este archivo sin el bloque "QR firmados";
--   drop trigger qr_sign_on_secret on public.ticket_secrets; drop de door_list_v3, door_qr_config, owner_set_qr_mode,
--   qr_worker_*, qr_kick, qr_sign_on_secret y qr_display. NO borrar private.qr_gen, private.qr_mode, private.qr_signed
--   ni las tablas mientras qr_verify siga en esta versión (las usa: sin ellas ningún escaneo con señal anda).

create table private.qr_signing (
  id int primary key default 1 check (id = 1),
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{43}$'),
  private_key text not null,
  created_at timestamptz not null default now()
);
alter table private.qr_signing enable row level security;
revoke all on private.qr_signing from public, anon, authenticated;

create table private.qr_signatures (
  ticket_id uuid primary key references public.tickets(id) on delete cascade,
  gen text not null check (gen ~ '^[0-9a-f]{8}$'),
  sig text not null check (sig ~ '^[A-Za-z0-9_-]{86}$'),
  signed_at timestamptz not null default now()
);
alter table private.qr_signatures enable row level security;
revoke all on private.qr_signatures from public, anon, authenticated;

create table private.qr_state (
  id int primary key default 1 check (id = 1),
  function_url text,
  worker_token text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  last_kick_at timestamptz
);
alter table private.qr_state enable row level security;
revoke all on private.qr_state from public, anon, authenticated;
insert into private.qr_state (id, function_url)
values (1, 'https://tdjcdjnonufvieicazxz.supabase.co/functions/v1/qr-firmar') on conflict (id) do nothing;

create function private.qr_gen(p_secret text) returns text
language sql immutable set search_path = 'extensions' as $$
  select left(encode(extensions.digest('gen.' || p_secret, 'sha256'), 'hex'), 8)
$$;

-- Modo de la fecha: 'no', 'ambos' (por omisión) o 'solo'.
create function private.qr_mode(p_event uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when e.settings->>'qr_firma' in ('no', 'ambos', 'solo') then e.settings->>'qr_firma' else 'ambos' end
    from public.events e where e.id = p_event
$$;

-- QR firmado vigente de una entrada (null si todavía no se firmó o si la firma es de antes de una transferencia).
create function private.qr_signed(p_ticket uuid) returns text
language sql stable security definer set search_path = '' as $$
  select 'MC2.' || p_ticket::text || '.' || q.gen || '.' || q.sig
    from public.ticket_secrets s join private.qr_signatures q on q.ticket_id = s.ticket_id
   where s.ticket_id = p_ticket and q.gen = private.qr_gen(s.secret)
$$;

-- El QR que se muestra en el mail: firmado si la fecha lo usa y ya está; si no, el MC1 de siempre.
-- private.qr_static NO cambia (sigue siendo el MC1): el mail "recibida" lo usa para no repetirse (dedupe), y ese valor
-- tiene que ser el mismo antes y después de firmar.
create function private.qr_display(p_ticket uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(case when private.qr_mode(t.event_id) <> 'no' then private.qr_signed(p_ticket) end, private.qr_static(p_ticket))
    from public.tickets t where t.id = p_ticket
$$;

create or replace function private.mail_pass(p_lead uuid) returns jsonb
language sql stable security definer set search_path = 'public', 'extensions' as $$
  select jsonb_build_object('holder',l.holder_name,'type',tt.name,'vip',tt.vip,'kind',tt.kind::text,'detail',coalesce(tt.detail,''),
    'people',(select count(*) from tickets m where coalesce(m.pass_id,m.id)=l.id and m.status='valida'),
    'until',b.entry_until,'credit',coalesce(w.balance,0),'token',private.qr_display(l.id))
  from tickets l join ticket_types tt on tt.id=l.ticket_type_id left join batches b on b.id=l.batch_id
    left join wallets w on w.id=l.wallet_id
  where l.id=p_lead and l.id=coalesce(l.pass_id,l.id) and l.status='valida'
$$;

-- Verificación en línea (puerta: pass_check y pass_check_core; barra: bar_lookup_v2).
create or replace function private.qr_verify(p_token text) returns jsonb
language plpgsql stable security definer set search_path = 'public', 'extensions' as $$
declare parts text[] := string_to_array(btrim(coalesce(p_token, '')), '.'); v_id uuid; v_key text; v_event uuid; v_gen text; v_sig text; v_sgen text;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] not in ('MC1', 'MC2') then return jsonb_build_object('ok', false, 'reason', 'formato'); end if;
  begin v_id := parts[2]::uuid; exception when others then return jsonb_build_object('ok', false, 'reason', 'formato'); end;
  select t.event_id, private.qr_key(s.secret), private.qr_gen(s.secret), q.sig, q.gen
    into v_event, v_key, v_gen, v_sig, v_sgen
    from tickets t join ticket_secrets s on s.ticket_id = t.id left join private.qr_signatures q on q.ticket_id = t.id
   where t.id = v_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if parts[1] = 'MC2' then
    -- Solo se guardan firmas hechas con la clave privada: si coincide con la guardada y es de la generación vigente, es auténtico.
    if v_sig is null or v_sgen is distinct from v_gen or parts[3] <> v_gen or parts[4] <> v_sig then
      return jsonb_build_object('ok', false, 'reason', 'firma_invalida');
    end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'event', v_event, 'fijo', true);
  end if;
  if left(encode(extensions.hmac(v_id::text || '.' || parts[3], v_key, 'sha256'), 'hex'), 12) <> lower(parts[4]) then
    return jsonb_build_object('ok', false, 'reason', 'firma_invalida');
  end if;
  if private.qr_mode(v_event) = 'solo' then return jsonb_build_object('ok', false, 'reason', 'qr_viejo'); end if;
  if parts[3] <> 'S' and (parts[3] !~ '^[0-9]+$' or abs(parts[3]::bigint - floor(extract(epoch from now()) / 30)) > 1) then
    return jsonb_build_object('ok', false, 'reason', 'vencido');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'event', v_event, 'fijo', parts[3] = 'S');
end $$;

-- La barra (bar_lookup) usaba su propia verificación (solo MC1, sin mirar el modo): ahora usa la misma de la puerta.
create or replace function private.verify_qr(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := private.qr_verify(p_token);
begin
  if not coalesce((v->>'ok')::boolean, false) then return v; end if;
  return jsonb_build_object('ok', true, 'ticket_id', v->'id', 'event_id', v->'event', 'fijo', v->'fijo');
end $$;

-- La lista vieja (celulares con la web anterior en caché): en modo 'solo' ya no entrega la clave del QR de siempre.
create or replace function public.door_list_v2(p_event uuid)
returns table(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status public.ticket_status,
  blocked boolean, verify_key text, used_at timestamptz, vip boolean, deadline timestamptz, balance_due integer)
language sql stable security definer set search_path = 'public', 'extensions' as $$
  select t.id,coalesce(t.pass_id,t.id),t.holder_name,t.holder_dni,tt.name,t.status,
    exists(select 1 from blacklist bl where bl.event_id=t.event_id and bl.dni=t.holder_dni),
    case when private.qr_mode(p_event) = 'solo' then null else private.qr_key(s.secret) end,
    t.used_at,tt.vip,private.night_deadline(e.starts_at,bt.entry_until),
    greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid)
  from tickets t
  join ticket_secrets s on s.ticket_id=t.id
  join ticket_types tt on tt.id=t.ticket_type_id
  join batches bt on bt.id=t.batch_id
  join events e on e.id=t.event_id
  join orders o on o.id=t.order_id
  where t.event_id=p_event and (private.has_role(p_event,'puerta') or private.is_owner(p_event));
$$;

-- Mis entradas: por cada entrada propia, el QR firmado (empieza con "MC2.") o, si la fecha no lo usa o todavía no se
-- firmó, la clave para armar el MC1. En modo 'solo' sin firma todavía no se manda nada (la pantalla reintenta).
create or replace function public.my_ticket_secrets() returns table(ticket_id uuid, secret text)
language sql stable security definer set search_path = 'public', 'extensions' as $$
  select x.ticket_id, x.secret from (
    select s.ticket_id,
      coalesce(case when private.qr_mode(t.event_id) <> 'no' then private.qr_signed(s.ticket_id) end,
               case when private.qr_mode(t.event_id) <> 'solo' then private.qr_key(s.secret) end) as secret
      from ticket_secrets s join tickets t on t.id = s.ticket_id
     where t.owner_id = auth.uid() and t.status = 'valida') x
  where x.secret is not null;
$$;

-- Lista de la puerta para trabajar sin señal (reemplaza a door_list_v2): suma la generación del QR firmado; en modo
-- 'solo' no trae la clave de cada entrada (con ella se podía fabricar un MC1).
create function public.door_list_v3(p_event uuid)
returns table(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status public.ticket_status,
  blocked boolean, verify_key text, qr_gen text, qr_check text, used_at timestamptz, vip boolean, deadline timestamptz, balance_due integer)
language sql stable security definer set search_path = 'public', 'extensions' as $$
  select t.id, coalesce(t.pass_id, t.id), t.holder_name, t.holder_dni, tt.name, t.status,
    exists(select 1 from blacklist bl where bl.event_id = t.event_id and bl.dni = t.holder_dni),
    case when private.qr_mode(p_event) = 'solo' then null else private.qr_key(s.secret) end,
    private.qr_gen(s.secret),
    -- Para celulares que no saben comprobar Ed25519: 16 hex del sha256 de la firma vigente (sirve para comparar, no
    -- para fabricar un QR).
    case when q.gen = private.qr_gen(s.secret) then left(encode(extensions.digest(q.sig, 'sha256'), 'hex'), 16) end,
    t.used_at, tt.vip, private.night_deadline(e.starts_at, bt.entry_until),
    greatest(0, coalesce(o.contract_total, o.total) - o.total - o.balance_paid)
  from tickets t
  join ticket_secrets s on s.ticket_id = t.id
  join ticket_types tt on tt.id = t.ticket_type_id
  join batches bt on bt.id = t.batch_id
  join events e on e.id = t.event_id
  join orders o on o.id = t.order_id
  left join private.qr_signatures q on q.ticket_id = t.id
  where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;

-- Clave pública y modo para la puerta (la clave pública no es secreta: sirve solo para comprobar firmas).
create function public.door_qr_config(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (private.has_role(p_event, 'puerta') or private.is_owner(p_event)) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  return jsonb_build_object('mode', private.qr_mode(p_event), 'public_key', (select public_key from private.qr_signing where id = 1));
end $$;

-- Interruptor por fecha (dueños; auditado).
create function public.owner_set_qr_mode(p_event uuid, p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_before text;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_mode not in ('no', 'ambos', 'solo') then raise exception 'Elegí una opción válida.' using errcode = '22023'; end if;
  v_before := private.qr_mode(p_event);
  update public.events set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('qr_firma', p_mode) where id = p_event;
  insert into public.audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), 'qr.modo', 'events', p_event::text, jsonb_build_object('antes', v_before, 'ahora', p_mode));
end $$;

-- Lista de QR de la fecha de prueba: 'clave' trae el QR firmado si está (empieza con "MC2.").
create or replace function public.sandbox_qr_list(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = 'public', 'extensions' as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) or not private.is_sandbox(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'clave', coalesce(case when private.qr_mode(p_event) <> 'no' then private.qr_signed(t.id) end, private.qr_key(s.secret)),
        'nombre', t.holder_name, 'dni', t.holder_dni,
        'tipo', tt.name, 'clase', tt.kind, 'estado', t.status, 'entro', t.used_at,
        'personas', (select count(*) from tickets g where coalesce(g.pass_id, g.id) = t.id),
        'adentro', (select count(*) from tickets g where coalesce(g.pass_id, g.id) = t.id and g.status = 'usada'),
        'saldo', w.balance,
        'bloqueado', exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni))
      order by o.created_at, t.id)
      from tickets t
      join ticket_secrets s on s.ticket_id = t.id
      join ticket_types tt on tt.id = t.ticket_type_id
      join orders o on o.id = t.order_id
      left join wallets w on w.id = t.wallet_id
     where t.event_id = p_event and coalesce(t.pass_id, t.id) = t.id), '[]'::jsonb);
end $$;

-- ── Lo que usa la función que firma (solo service_role) ──

create function public.qr_worker_authorize(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_token is not null and length(p_token) = 64 and p_token = (select worker_token from private.qr_state where id = 1)
$$;

-- Entradas con el QR sin firmar o con una firma de antes de transferir/repartir (fechas que no terminaron hace más de 2 días).
-- p_solo: solo las de fechas "solo nuevos" (enviar-mails no manda mails de esas fechas si no pudo firmar).
create function public.qr_worker_pending(p_limit int default 500, p_solo boolean default false) returns table(ticket_id uuid, gen text)
language sql stable security definer set search_path = '' as $$
  select t.id, private.qr_gen(s.secret)
    from public.tickets t
    join public.ticket_secrets s on s.ticket_id = t.id
    join public.events e on e.id = t.event_id
    left join private.qr_signatures q on q.ticket_id = t.id
   where t.status in ('valida', 'usada')
     and coalesce(e.ends_at, e.starts_at + interval '18 hours') > now() - interval '2 days'
     and (q.ticket_id is null or q.gen <> private.qr_gen(s.secret))
     and (not coalesce(p_solo, false) or private.qr_mode(t.event_id) = 'solo')
   order by t.updated_at desc nulls last
   limit greatest(1, least(coalesce(p_limit, 500), 2000))
$$;

create function public.qr_worker_key() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('public_key', public_key, 'private_key', private_key) from private.qr_signing where id = 1
$$;

-- La primera vez la función genera el par y lo guarda; si dos corridas lo hacen a la vez, gana el primero (se devuelve ese).
create function public.qr_worker_init_key(p_public text, p_private text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.qr_signing (id, public_key, private_key) values (1, p_public, p_private) on conflict (id) do nothing;
  return public.qr_worker_key();
end $$;

-- Guarda firmas: solo si la generación sigue vigente (si se transfirió mientras tanto, se vuelve a firmar en la próxima).
create function public.qr_worker_save(p_items jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Formato inválido.' using errcode = '22023'; end if;
  with items as (
    select (x->>'ticket_id')::uuid as ticket_id, x->>'gen' as gen, x->>'sig' as sig from jsonb_array_elements(p_items) x
  ), ok as (
    select i.* from items i join public.ticket_secrets s on s.ticket_id = i.ticket_id where i.gen = private.qr_gen(s.secret)
  ), up as (
    insert into private.qr_signatures (ticket_id, gen, sig) select ticket_id, gen, sig from ok
    on conflict (ticket_id) do update set gen = excluded.gen, sig = excluded.sig, signed_at = now()
    returning 1
  ) select count(*) into n from up;
  return n;
end $$;

-- Despierta a la función que firma (solo si existe pg_net; en las pruebas locales no está).
create function private.qr_kick() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_token text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return; end if;
  -- Sin hacer fila en las compras: si otra transacción tiene la fila (o se avisó hace menos de 2 s), no se espera;
  -- esa ya despierta a la función, y lo que quede lo levanta la tarea de cada minuto.
  select function_url, worker_token into v_url, v_token from private.qr_state
   where id = 1 and function_url is not null and (last_kick_at is null or last_kick_at < clock_timestamp() - interval '2 seconds')
   for update skip locked;
  if v_url is null then return; end if;
  update private.qr_state set last_kick_at = clock_timestamp() where id = 1;
  perform net.http_post(url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_token), timeout_milliseconds := 30000);
exception when others then null;
end $$;

-- Entrada nueva, transferida o repartida: a firmar (una vez por operación, no por fila).
create function private.qr_sign_on_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.qr_kick();
  return null;
end $$;
create trigger qr_sign_on_secret after insert or update of secret on public.ticket_secrets
  for each statement execute function private.qr_sign_on_secret();

-- La tarea de cada minuto también firma lo que haya quedado pendiente (por si un aviso se perdió).
create or replace function private.tick() returns jsonb
language plpgsql security definer
set search_path = 'public', 'private', 'extensions', 'pg_temp' set statement_timeout = '0' as $$
declare v_fails jsonb := '[]'::jsonb; v_msg text;
begin
  begin perform private.mail_tick();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('mails', v_msg); v_fails := v_fails || to_jsonb('mails'::text); end;
  begin perform private.push_tick();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('avisos', v_msg); v_fails := v_fails || to_jsonb('avisos'::text); end;
  -- Conciliación: recon_tick decide el ritmo (1 min la noche de la fiesta, 10 min con movimiento o 2 min si el webhook
  -- falla, 6 h sin movimiento).
  if coalesce((select last_kick_at from private.recon_state where id = 1) < now() - interval '50 seconds', true) then
    begin perform private.recon_tick();
    exception when others then get stacked diagnostics v_msg = message_text;
      insert into private.tick_errors(part, error) values ('conciliacion', v_msg); v_fails := v_fails || to_jsonb('conciliacion'::text); end;
  end if;
  -- QR firmados (F7.2): si quedó algo sin firmar y no se pidió hace poco.
  begin
    if coalesce((select last_kick_at from private.qr_state where id = 1) < now() - interval '10 seconds', true)
       and exists (select 1 from public.qr_worker_pending(1)) then
      perform private.qr_kick();
    end if;
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('qr', v_msg); v_fails := v_fails || to_jsonb('qr'::text); end;
  -- Reservas al final: así las filas que traba quedan trabadas el menor tiempo posible.
  begin perform public.expire_reservations();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('reservas', v_msg); v_fails := v_fails || to_jsonb('reservas'::text); end;
  -- Registro técnico: se guarda una semana.
  if extract(minute from now())::int = 0 then delete from private.tick_errors where at < now() - interval '7 days'; end if;
  return jsonb_build_object('fallas', v_fails);
end $$;

revoke all on function private.qr_gen(text), private.qr_mode(uuid), private.qr_signed(uuid), private.qr_display(uuid), private.qr_kick(),
  private.qr_sign_on_secret() from public, anon, authenticated;
revoke all on function public.qr_worker_authorize(text), public.qr_worker_pending(int, boolean), public.qr_worker_key(),
  public.qr_worker_init_key(text, text), public.qr_worker_save(jsonb) from public, anon, authenticated;
grant execute on function public.qr_worker_authorize(text), public.qr_worker_pending(int, boolean), public.qr_worker_key(),
  public.qr_worker_init_key(text, text), public.qr_worker_save(jsonb) to service_role;
revoke all on function public.door_list_v3(uuid), public.door_qr_config(uuid), public.owner_set_qr_mode(uuid, text) from public, anon;
grant execute on function public.door_list_v3(uuid), public.door_qr_config(uuid), public.owner_set_qr_mode(uuid, text) to authenticated, service_role;
