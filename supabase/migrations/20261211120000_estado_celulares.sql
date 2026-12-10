-- F7.3 · Estado de cada celular de puerta y barra: batería, señal, última vez con todo subido y lista bajada.
-- Volver atrás (las columnas nuevas no molestan a nada: se pueden dejar):
--   drop function public.report_event_device(uuid, text, text, text, integer, boolean, jsonb);
--   drop function public.owner_event_devices(uuid);
--   y recrear las dos como están en 00000000000000_baseline.sql (report_event_device con 6 parámetros y
--   owner_event_devices con 7 columnas), con sus permisos (revoke all from public; grant a authenticated y service_role).
--   La web vieja sigue andando con cualquiera de las dos versiones (llama con parámetros por nombre).

alter table private.event_devices
  add column if not exists battery smallint check (battery between 0 and 100),
  add column if not exists charging boolean,
  add column if not exists net text check (length(net) <= 20),
  add column if not exists synced_at timestamptz,
  add column if not exists list_at timestamptz;

drop function public.report_event_device(uuid, text, text, text, integer, boolean);

-- p_status (opcional, lo que el celular sepa): {"battery": 0-100, "charging": bool, "net": "wifi"|"4g"|…, "list_at": ms}.
-- Lo que no llegue o no tenga el formato esperado queda vacío; nunca hace fallar el reporte.
create function public.report_event_device(p_event uuid, p_device text, p_area text, p_station text, p_pending integer,
    p_confirm boolean default false, p_status jsonb default null) returns void
  language plpgsql security definer set search_path to ''
as $$
declare
  v_battery smallint;
  v_charging boolean;
  v_net text;
  v_list timestamptz;
  v_ms numeric;
begin
  if (select auth.uid()) is null or p_area is null or p_area not in ('puerta', 'barra')
      or not (private.is_owner(p_event) or private.has_role(p_event, p_area::public.app_role)) then
    raise exception 'Sin permiso.' using errcode = '42501';
  end if;
  if p_device is null or length(p_device) not between 1 and 80 or p_pending is null or p_pending < 0 or (p_confirm and p_pending <> 0) then
    raise exception 'La cola todavía requiere revisión.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_status) = 'object' then
    if jsonb_typeof(p_status->'battery') = 'number' and (p_status->>'battery')::numeric between 0 and 100 then
      v_battery := round((p_status->>'battery')::numeric);
    end if;
    if jsonb_typeof(p_status->'charging') = 'boolean' then v_charging := (p_status->>'charging')::boolean; end if;
    if jsonb_typeof(p_status->'net') = 'string' and p_status->>'net' ~ '^[a-z0-9-]{1,20}$' then v_net := p_status->>'net'; end if;
    if jsonb_typeof(p_status->'list_at') = 'number' then
      v_ms := (p_status->>'list_at')::numeric;
      -- Entre hace 30 días y ahora (un reloj del celular adelantado no deja una fecha futura).
      if v_ms between extract(epoch from now() - interval '30 days') * 1000 and extract(epoch from now() + interval '5 minutes') * 1000 then
        v_list := least(to_timestamp(v_ms / 1000), now());
      end if;
    end if;
  end if;
  insert into private.event_devices as d (event_id, user_id, device, area, station, pending, confirmed_at,
      battery, charging, net, synced_at, list_at)
    values (p_event, (select auth.uid()), p_device, p_area, left(coalesce(p_station, ''), 80), p_pending,
      case when p_confirm then now() end, v_battery, v_charging, v_net,
      case when p_pending = 0 then now() end, v_list)
  on conflict (event_id, user_id, device, area) do update set
    station = excluded.station, pending = excluded.pending, seen_at = now(),
    confirmed_at = case when excluded.pending > 0 then null else coalesce(excluded.confirmed_at, d.confirmed_at) end,
    battery = excluded.battery, charging = excluded.charging, net = excluded.net,
    -- "Todo subido": la última vez que reportó con la cola vacía.
    synced_at = coalesce(excluded.synced_at, d.synced_at),
    list_at = coalesce(excluded.list_at, d.list_at);
end $$;

revoke all on function public.report_event_device(uuid, text, text, text, integer, boolean, jsonb) from public, anon;
grant execute on function public.report_event_device(uuid, text, text, text, integer, boolean, jsonb) to authenticated, service_role;

drop function public.owner_event_devices(uuid);

create function public.owner_event_devices(p_event uuid)
  returns table(device text, area text, station text, operator_name text, pending integer, seen_at timestamptz,
    confirmed_at timestamptz, battery smallint, charging boolean, net text, synced_at timestamptz, list_at timestamptz)
  language plpgsql stable security definer set search_path to ''
as $$
begin
  if (select auth.uid()) is null or not private.is_owner(p_event) then
    raise exception 'Sin permiso.' using errcode = '42501';
  end if;
  return query select d.device, d.area, d.station, coalesce(p.name, ''), d.pending, d.seen_at, d.confirmed_at,
      d.battery, d.charging, d.net, d.synced_at, d.list_at
    from private.event_devices d left join public.profiles p on p.id = d.user_id
    where d.event_id = p_event order by d.area, d.station, d.seen_at desc;
end $$;

revoke all on function public.owner_event_devices(uuid) from public, anon;
grant execute on function public.owner_event_devices(uuid) to authenticated, service_role;
