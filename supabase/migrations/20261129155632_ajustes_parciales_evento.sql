-- Mantiene los permisos por evento y la auditoría existentes.
create function public.patch_event_settings(p_event uuid, p_patch jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  current_settings jsonb;
  next_settings jsonb;
  entry record;
  gate_until timestamptz;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception 'Los ajustes tienen que ser un objeto.' using errcode = '22023';
  end if;

  for entry in select key, value from jsonb_each(p_patch) loop
    case
      when entry.key in ('mp_fee_pct', 'reservation_minutes', 'transfer_deadline_hours', 'transfer_reservation_minutes') then
        if jsonb_typeof(entry.value) <> 'number' or (entry.value #>> '{}')::numeric < 0
            or (entry.key <> 'mp_fee_pct' and (entry.value #>> '{}') !~ '^[0-9]+$') then
          raise exception 'Revisá los números de los ajustes de venta.' using errcode = '22023';
        end if;
      when entry.key in ('bar_enabled', 'door_enabled', 'site_gate_enabled') then
        if jsonb_typeof(entry.value) <> 'boolean' then
          raise exception 'El ajuste debe estar activado o desactivado.' using errcode = '22023';
        end if;
      when entry.key = 'sector_capacity' then
        if jsonb_typeof(entry.value) <> 'object' then
          raise exception 'Revisá los topes por sector.' using errcode = '22023';
        end if;
        if exists (select 1 from jsonb_each(entry.value) as sector
          where sector.key not in ('comun', 'vip') or jsonb_typeof(sector.value) <> 'number'
            or (sector.value #>> '{}') !~ '^[0-9]+$') then
          raise exception 'Los topes por sector tienen que ser números enteros no negativos.' using errcode = '22023';
        end if;
      when entry.key = 'deposit_due_time' then
        if jsonb_typeof(entry.value) <> 'string' or (entry.value #>> '{}') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          raise exception 'La hora límite de las señas no es válida.' using errcode = '22023';
        end if;
      when entry.key = 'venue_plan' then
        if entry.value = 'null'::jsonb then continue; end if;
        if entry.value->>'layout' is distinct from 'image'
            or coalesce(entry.value->>'image', '') !~ '^https://[^[:space:]]+$'
            or jsonb_typeof(coalesce(entry.value->'tables', '[]'::jsonb)) <> 'array' then
          raise exception 'El plano necesita una imagen HTTPS y posiciones válidas.' using errcode = '22023';
        end if;
        if exists (select 1 from jsonb_array_elements(coalesce(entry.value->'tables', '[]'::jsonb)) as spot
          where jsonb_typeof(spot->'x') is distinct from 'number'
             or jsonb_typeof(spot->'y') is distinct from 'number'
             or (spot->>'x')::numeric not between 0 and 100
             or (spot->>'y')::numeric not between 0 and 100
             or not exists (select 1 from public.ticket_types t where t.id::text = spot->>'ticketTypeId' and t.event_id = p_event and t.kind = 'mesa')) then
          raise exception 'Cada posición debe pertenecer a una mesa de esta fecha.' using errcode = '22023';
        end if;
      when entry.key = 'site_gate_until' then
        if jsonb_typeof(entry.value) not in ('string', 'null') then
          raise exception 'La fecha de reapertura no es válida.' using errcode = '22023';
        end if;
      when entry.key in ('transfer_alias', 'transfer_holder', 'transfer_bank', 'transfer_cbu', 'cover') then
        if jsonb_typeof(entry.value) <> 'string' then
          raise exception 'Revisá el formato de los ajustes.' using errcode = '22023';
        end if;
      when entry.key = 'goal_mode' and entry.value in ('"mayor"'::jsonb, '"acumulado"'::jsonb) then null;
      when entry.key = 'goal_basis' and entry.value in ('"pagadas"'::jsonb, '"ingresadas"'::jsonb) then null;
      else raise exception 'Ese ajuste no se puede editar desde este formulario.' using errcode = '22023';
    end case;
  end loop;

  -- SELECT FOR UPDATE aplica la política de UPDATE y lee lo último guardado al obtener el bloqueo.
  select settings into current_settings from public.events where id = p_event for update;
  if not found then raise exception 'Sin permiso.' using errcode = '42501'; end if;
  next_settings := current_settings || p_patch;
  if p_patch ? 'sector_capacity' then
    next_settings := jsonb_set(next_settings, '{sector_capacity}',
      (case when jsonb_typeof(current_settings->'sector_capacity') = 'object'
        then current_settings->'sector_capacity' else '{}'::jsonb end) || (p_patch->'sector_capacity'));
  end if;

  if p_patch ?| array['site_gate_enabled', 'site_gate_until'] then
    begin
      gate_until := (next_settings->>'site_gate_until')::timestamptz;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception 'La fecha de reapertura no es válida.' using errcode = '22023';
    end;
    if next_settings->'site_gate_enabled' = 'true'::jsonb
        and (gate_until is null or not isfinite(gate_until) or gate_until <= now()) then
      raise exception 'Elegí una fecha futura para reabrir la web.' using errcode = '22023';
    end if;
  end if;

  if next_settings is distinct from current_settings then
    update public.events set settings = next_settings where id = p_event;
  end if;
end $$;

revoke all on function public.patch_event_settings(uuid, jsonb) from public, anon;
grant execute on function public.patch_event_settings(uuid, jsonb) to authenticated;
