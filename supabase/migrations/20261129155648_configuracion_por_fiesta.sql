-- Los planos históricos se eligen por configuración. Los nombres son contenido.
update public.events
set settings = jsonb_set(settings, '{venue_plan}',
  jsonb_build_object('layout', case lower(trim(venue)) when 'sucht' then 'legacy_sucht' else 'legacy_vinicius' end))
where lower(trim(venue)) in ('sucht', 'vinicius') and not (settings ? 'venue_plan');

-- La función de creación ya valida permisos y copia entidades mediante IDs nuevos.
-- El plano y la visibilidad pública siempre se preparan para la nueva fecha.
do $$
declare
  definition text := pg_get_functiondef('public.owner_create_event(uuid,jsonb,jsonb)'::regprocedure);
  anchor text := '- ''bar_enabled'' - ''door_enabled''';
begin
  if length(definition) - length(replace(definition, anchor, '')) <> length(anchor) then
    raise exception 'Cambió owner_create_event, revisar los ajustes que se heredan.';
  end if;
  definition := replace(definition, anchor, anchor || ' - ''venue_plan'' - ''web_hidden''');
  if position('return v_ev;' in definition) = 0 then
    raise exception 'Cambió owner_create_event, revisar la hora de fin.';
  end if;
  execute replace(definition, 'return v_ev;', $update$
  update public.events set
    ends_at = nullif(p_data->>'ends_at', '')::timestamptz,
    settings = settings || jsonb_build_object(
      'web_hidden', coalesce((p_data->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((p_data->>'show_remaining')::boolean, false)
    )
    where id = v_ev;
  return v_ev;
$update$);
end $$;

create function public.public_promoter_ref(p_event uuid, p_slug text) returns text
language sql stable security definer set search_path = '' as $$
  select lower(p.slug)
  from public.promoters p
  join public.events e on e.id = p.event_id
  where p.event_id = p_event and lower(p.slug) = lower(trim(p_slug)) and p.can_sell
    and not e.is_sandbox and e.status in ('en_venta', 'pausada', 'agotado')
    and (e.settings->>'web_hidden') is distinct from 'true'
    and private.event_end(e.starts_at, e.ends_at) > now()
    and coalesce(private.public_wait_until(e.settings) <= now(), true)
    and exists (select 1 from public.event_roles r where r.event_id = p_event and r.user_id = p.user_id
      and r.role in ('rrpp', 'organizador', 'owner') and r.active)
  limit 1
$$;
revoke all on function public.public_promoter_ref(uuid, text) from public;
grant execute on function public.public_promoter_ref(uuid, text) to anon, authenticated;

-- El calendario del equipo usa el mismo fin que la portada.
do $$
declare definition text := pg_get_functiondef('public.my_events()'::regprocedure);
begin
  execute replace(definition, '''starts_at'', e.starts_at, ''venue''', '''starts_at'', e.starts_at, ''ends_at'', e.ends_at, ''venue''');
end $$;
