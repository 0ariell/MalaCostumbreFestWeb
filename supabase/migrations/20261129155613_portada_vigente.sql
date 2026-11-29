-- La vigencia pública vence por horario. El cierre operativo sigue en owner_close_event.
alter table public.events add column ends_at timestamptz
  check (ends_at is null or ends_at > starts_at);
grant update (ends_at) on public.events to authenticated;

create function private.event_end(p_start timestamptz, p_end timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  select coalesce(p_end, p_start + interval '18 hours')
$$;

create function private.public_wait_until(p_settings jsonb)
returns timestamptz language plpgsql stable set search_path = '' as $$
begin
  if p_settings->'site_gate_enabled' = 'true'::jsonb then
    return (p_settings->>'site_gate_until')::timestamptz;
  end if;
  return null;
exception when invalid_datetime_format or datetime_field_overflow then
  return null;
end $$;

-- Solo datos aptos para publicación. El orden define la portada y el desempate entre noches simultáneas.
create function public.public_home(p_fecha text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select e.id, e.name, e.starts_at, e.venue, e.status, private.public_wait_until(e.settings) as wait_until,
      private.event_end(e.starts_at, e.ends_at) as ends_at,
      to_char((e.starts_at at time zone 'America/Argentina/Buenos_Aires') - interval '8 hours', 'DD-MM') as slug,
      jsonb_build_object('cover', e.settings->>'cover',
        'site_gate_enabled', e.settings->'site_gate_enabled',
        'site_gate_until', e.settings->'site_gate_until') as settings
    from public.events e
    where not e.is_sandbox
      and e.status in ('en_venta', 'pausada', 'agotado')
      and (e.settings->>'web_hidden') is distinct from 'true'
      and private.event_end(e.starts_at, e.ends_at) > now()
  ), chosen as (
    select *
    from eligible
    where nullif(trim(p_fecha), '') is null
       or lower(trim(p_fecha)) in (id::text, slug)
    order by starts_at, id
    limit 1
  )
  select jsonb_build_object(
    'brand', (select published from public.web_content where scope = 'marca'),
    'event', (select case when wait_until > now() then jsonb_build_object(
      'id', id, 'starts_at', starts_at, 'ends_at', ends_at, 'status', status,
      'settings', jsonb_build_object('site_gate_enabled', true, 'site_gate_until', wait_until))
      else to_jsonb(chosen) - 'wait_until' end from chosen),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'starts_at', starts_at, 'ends_at', ends_at,
      'venue', venue, 'status', status, 'slug', slug, 'cover', settings->>'cover'
    ) order by starts_at, id) from eligible
      where wait_until is null or wait_until <= now()), '[]'::jsonb),
    'server_now', now()
  )
$$;
revoke all on function public.public_home(text) from public;
grant execute on function public.public_home(text) to anon, authenticated;

-- El punto de entrada de compras online y enlaces de venta bloquea reservas nuevas.
-- La misma función obtiene el bloqueo de la fila antes de validar precio, cupo y estado.
do $$
declare
  definition text := pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure);
  anchor text := 'select * into v_ev from events where id = p_event for update;';
begin
  if length(definition) - length(replace(definition, anchor, '')) <> length(anchor) then
    raise exception 'Cambió create_order_for, revisar el control de vigencia.';
  end if;
  execute replace(definition, anchor, anchor || E'\n  if found and (v_ev.status = ''finalizado'' or (not v_ev.is_sandbox and private.event_end(v_ev.starts_at, v_ev.ends_at) <= clock_timestamp())) then\n    raise exception ''La fecha ya terminó.'' using errcode = ''22023'';\n  end if;');
end $$;
