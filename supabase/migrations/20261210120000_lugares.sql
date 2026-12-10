-- F6.4: lugares guardados. Un lugar guarda lo que se repite cada vez que se hace una fiesta ahí: nombre, dirección,
-- aforo, las entradas con sus tandas, precios y cupos, los topes por sector y el plano con sus mesas. Se guarda desde una
-- fecha ("Guardar este lugar", en Datos del evento) y se carga en una fecha nueva sin entradas (al crearla).
--   · Solo dueños. La tabla no se lee directo (RLS sin políticas): todo pasa por estas funciones.
--   · En la plantilla cada entrada lleva una clave (el id de la entrada de la fecha de donde salió) y el plano apunta a
--     esas claves; al cargarlo en otra fecha, el plano pasa a apuntar a las entradas nuevas.
--   · No toca ventas, pagos ni personas. Cargar un lugar solo crea entradas nuevas (sin ventas) en una fecha sin entradas.
-- Volver atrás: drop function public.owner_venues(), public.owner_save_venue(uuid, text),
--   public.owner_apply_venue(uuid, uuid), public.owner_delete_venue(uuid); drop table public.venues;
--   (las fechas creadas desde un lugar quedan como están: sus entradas y su plano son de ellas).

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  address text not null default '',
  capacity integer check (capacity is null or capacity > 0),
  template jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index venues_name_key on public.venues (lower(btrim(name)));
alter table public.venues enable row level security;
revoke all on public.venues from public, anon, authenticated;

-- Lista de lugares guardados para el panel (cuántas entradas y mesas tiene cada uno y si trae plano).
create function public.owner_venues() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_any_owner() then
    raise exception 'Solo un dueño puede ver los lugares guardados.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', v.id, 'name', v.name, 'address', v.address, 'capacity', v.capacity, 'updated_at', v.updated_at,
      'types', jsonb_array_length(coalesce(v.template->'types', '[]'::jsonb)),
      'mesas', (select count(*) from jsonb_array_elements(coalesce(v.template->'types', '[]'::jsonb)) t where t->>'kind' = 'mesa'),
      'plan', jsonb_typeof(v.template->'plan') = 'object'
    ) order by lower(v.name))
    from public.venues v), '[]'::jsonb);
end $$;

-- Guarda (o actualiza, si ya hay uno con ese nombre) el lugar de una fecha.
create function public.owner_save_venue(p_event uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ev public.events;
  v_name text := btrim(coalesce(p_name, ''));
  v_types jsonb;
  v_plan jsonb;
  v_id uuid;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño de esta fecha puede guardar su lugar.' using errcode = '42501';
  end if;
  select * into v_ev from public.events where id = p_event;
  if v_ev.is_sandbox then raise exception 'Guardalo desde una fecha real, no desde la prueba.' using errcode = '22023'; end if;
  if char_length(v_name) not between 1 and 80 then raise exception 'Ponele un nombre al lugar.' using errcode = '22023'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'key', t.id, 'name', t.name, 'kind', t.kind, 'description', t.description, 'people_per_unit', t.people_per_unit,
      'bar_credit', t.bar_credit, 'max_per_order', t.max_per_order, 'sector', t.sector, 'vip', t.vip, 'active', t.active,
      'sellable', t.sellable, 'group_pass', t.group_pass, 'detail', t.detail, 'commission_pct', t.commission_pct,
      'card_icon', t.card_icon, 'allow_deposit', t.allow_deposit,
      'batches', (select coalesce(jsonb_agg(jsonb_build_object(
          'name', b.name, 'price', b.price, 'service_fee', b.service_fee, 'quota', b.quota, 'free', b.free,
          'bar_credit', b.bar_credit, 'entry_until', b.entry_until, 'max_per_dni', b.max_per_dni, 'description', b.description
        ) order by b.sort_order), '[]'::jsonb) from public.batches b where b.ticket_type_id = t.id)
    ) order by t.sort_order), '[]'::jsonb)
    into v_types
    from public.ticket_types t where t.event_id = p_event and t.archived_at is null;

  -- El plano: las mesas que apuntan a una entrada que no se guarda (archivada) quedan como dibujo.
  v_plan := v_ev.settings->'venue_plan';
  if jsonb_typeof(v_plan) = 'object' and v_plan->>'layout' = 'image' then
    v_plan := v_plan || jsonb_build_object('tables', coalesce((
      select jsonb_agg(case when exists (select 1 from jsonb_array_elements(v_types) x where x->>'key' = s->>'ticketTypeId')
        then s else s - 'ticketTypeId' end order by n)
      from jsonb_array_elements(case when jsonb_typeof(v_plan->'tables') = 'array' then v_plan->'tables' else '[]'::jsonb end)
        with ordinality as a(s, n)), '[]'::jsonb));
  else
    v_plan := null;
  end if;

  insert into public.venues (name, address, capacity, template, created_by)
  values (v_name, coalesce(v_ev.address, ''), v_ev.capacity,
          jsonb_build_object('types', v_types, 'plan', v_plan, 'sector_capacity', v_ev.settings->'sector_capacity'), auth.uid())
  on conflict (lower(btrim(name))) do update
    set address = excluded.address, capacity = excluded.capacity, template = excluded.template, updated_at = now()
  returning id into v_id;

  insert into public.audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), 'lugar.guardado', 'venues', v_id::text,
          jsonb_build_object('nombre', v_name, 'entradas', jsonb_array_length(v_types), 'plano', v_plan is not null));
  return v_id;
end $$;

-- Carga un lugar en una fecha que todavía no tiene entradas: crea sus entradas y tandas (sin ventas), los topes por
-- sector y el plano apuntando a las entradas nuevas.
create function public.owner_apply_venue(p_event uuid, p_venue uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ev public.events;
  v_venue public.venues;
  t jsonb; b jsonb;
  v_type uuid;
  m jsonb := '{}'::jsonb;
  v_plan jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño de esta fecha puede cargarle un lugar.' using errcode = '42501';
  end if;
  select * into v_ev from public.events where id = p_event for update;
  select * into v_venue from public.venues where id = p_venue;
  if v_venue.id is null then raise exception 'Ese lugar ya no está guardado. Recargá la página.' using errcode = '22023'; end if;
  if exists (select 1 from public.ticket_types where event_id = p_event and archived_at is null) then
    raise exception 'Esta fecha ya tiene entradas: un lugar solo se carga en una fecha sin entradas.' using errcode = '22023';
  end if;

  for t in select x from jsonb_array_elements(coalesce(v_venue.template->'types', '[]'::jsonb)) x loop
    insert into public.ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector,
      vip, active, sellable, group_pass, detail, commission_pct, card_icon, allow_deposit)
    values (p_event, t->>'name', (t->>'kind')::public.ticket_kind, coalesce(t->>'description', ''),
      coalesce((t->>'people_per_unit')::int, 1), coalesce((t->>'bar_credit')::int, 0), coalesce((t->>'max_per_order')::int, 10),
      coalesce(t->>'sector', 'comun'), coalesce((t->>'vip')::boolean, false), coalesce((t->>'active')::boolean, true),
      coalesce((t->>'sellable')::boolean, true), coalesce((t->>'group_pass')::boolean, true), coalesce(t->>'detail', ''),
      (t->>'commission_pct')::numeric, t->>'card_icon', coalesce((t->>'allow_deposit')::boolean, false))
    returning id into v_type;
    m := m || jsonb_build_object(t->>'key', v_type);
    for b in select x from jsonb_array_elements(coalesce(t->'batches', '[]'::jsonb)) x loop
      insert into public.batches (ticket_type_id, name, price, service_fee, quota, free, bar_credit, entry_until, max_per_dni, description)
      values (v_type, b->>'name', (b->>'price')::int, coalesce((b->>'service_fee')::int, 0), (b->>'quota')::int,
        coalesce((b->>'free')::boolean, false), (b->>'bar_credit')::int, b->>'entry_until', (b->>'max_per_dni')::int,
        coalesce(b->>'description', ''));
    end loop;
  end loop;

  -- El plano: cada mesa pasa a la entrada nueva que le corresponde (las que no tienen, quedan como dibujo).
  v_plan := v_venue.template->'plan';
  if jsonb_typeof(v_plan) = 'object' then
    v_plan := v_plan || jsonb_build_object('tables', coalesce((
      select jsonb_agg(case when m ? (s->>'ticketTypeId') then s || jsonb_build_object('ticketTypeId', m->>(s->>'ticketTypeId'))
        else s - 'ticketTypeId' end order by n)
      from jsonb_array_elements(case when jsonb_typeof(v_plan->'tables') = 'array' then v_plan->'tables' else '[]'::jsonb end)
        with ordinality as a(s, n)), '[]'::jsonb));
    update public.events set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('venue_plan', v_plan) where id = p_event;
  end if;
  if jsonb_typeof(v_venue.template->'sector_capacity') = 'object' then
    update public.events set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('sector_capacity', v_venue.template->'sector_capacity')
     where id = p_event;
  end if;

  insert into public.audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), 'lugar.cargado', 'venues', p_venue::text,
          jsonb_build_object('nombre', v_venue.name, 'entradas', jsonb_array_length(coalesce(v_venue.template->'types', '[]'::jsonb))));
end $$;

-- Borra un lugar guardado (solo la plantilla: las fechas que se hicieron ahí no cambian).
create function public.owner_delete_venue(p_venue uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if auth.uid() is null or not private.is_any_owner() then
    raise exception 'Solo un dueño puede borrar un lugar guardado.' using errcode = '42501';
  end if;
  delete from public.venues where id = p_venue returning name into v_name;
  if v_name is null then raise exception 'Ese lugar ya no está guardado. Recargá la página.' using errcode = '22023'; end if;
  insert into public.audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (null, auth.uid(), 'lugar.borrado', 'venues', p_venue::text, jsonb_build_object('nombre', v_name));
end $$;

revoke all on function public.owner_venues(), public.owner_save_venue(uuid, text), public.owner_apply_venue(uuid, uuid),
  public.owner_delete_venue(uuid) from public, anon;
grant execute on function public.owner_venues(), public.owner_save_venue(uuid, text), public.owner_apply_venue(uuid, uuid),
  public.owner_delete_venue(uuid) to authenticated, service_role;
