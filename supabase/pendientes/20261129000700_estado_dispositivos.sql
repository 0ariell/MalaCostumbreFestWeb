create table private.event_devices (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null,
  device text not null,
  area text not null check (area in ('puerta', 'barra')),
  station text not null,
  pending int not null check (pending >= 0),
  seen_at timestamptz not null default now(),
  confirmed_at timestamptz,
  primary key (event_id, user_id, device, area)
);
alter table private.event_devices enable row level security;

create function public.report_event_device(p_event uuid, p_device text, p_area text, p_station text, p_pending int, p_confirm boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or p_area is null or p_area not in ('puerta', 'barra')
      or not (private.is_owner(p_event) or private.has_role(p_event, p_area::public.app_role)) then
    raise exception 'Sin permiso.' using errcode = '42501';
  end if;
  if p_device is null or length(p_device) not between 1 and 80 or p_pending is null or p_pending < 0 or (p_confirm and p_pending <> 0) then
    raise exception 'La cola todavía requiere revisión.' using errcode = '22023';
  end if;
  insert into private.event_devices as d (event_id, user_id, device, area, station, pending, confirmed_at)
    values (p_event, (select auth.uid()), p_device, p_area, left(coalesce(p_station, ''), 80), p_pending,
      case when p_confirm then now() end)
  on conflict (event_id, user_id, device, area) do update set
    station = excluded.station, pending = excluded.pending, seen_at = now(),
    confirmed_at = case when excluded.pending > 0 then null else coalesce(excluded.confirmed_at, d.confirmed_at) end;
end $$;

create function public.owner_event_devices(p_event uuid)
returns table(device text, area text, station text, operator_name text, pending int, seen_at timestamptz, confirmed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_owner(p_event) then
    raise exception 'Sin permiso.' using errcode = '42501';
  end if;
  return query select d.device, d.area, d.station, coalesce(p.name, ''), d.pending, d.seen_at, d.confirmed_at
    from private.event_devices d left join public.profiles p on p.id = d.user_id
    where d.event_id = p_event order by d.area, d.station, d.seen_at desc;
end $$;
revoke all on function public.report_event_device(uuid,text,text,text,int,boolean), public.owner_event_devices(uuid) from public, anon;
grant execute on function public.report_event_device(uuid,text,text,text,int,boolean), public.owner_event_devices(uuid) to authenticated;
