-- F6.3: el plano del lugar es un dato de cada fecha. Cada mesa del plano guarda su número, posición, tamaño, forma y
-- (si se vende desde el mapa) la entrada de mesa que la vende. Esta migración solo amplía lo que valida
-- `patch_event_settings` para `venue_plan`; el resto de la función queda igual a la línea base.
--
-- Volver atrás: aplicar otra vez la definición de `public.patch_event_settings(uuid, jsonb)` de
-- `00000000000000_baseline.sql` (la que exige imagen HTTPS y una entrada de mesa en cada posición).
-- Los planos guardados con el formato nuevo siguen siendo válidos para la web aunque se vuelva atrás.

create or replace function public.patch_event_settings(p_event uuid, p_patch jsonb)
 returns void
 language plpgsql
 set search_path to ''
as $function$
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
        -- La imagen: subida desde el panel (HTTPS) o una de las que vienen con la web (/brand/...).
        -- Tope de tamaño: lo baja la web pública en cada visita (120 mesas completas ocupan unos 15 KB).
        if jsonb_typeof(entry.value) <> 'object' or octet_length(entry.value::text) > 65536 then
          raise exception 'El plano necesita una imagen válida y hasta 120 mesas.' using errcode = '22023';
        end if;
        if entry.value->>'layout' is distinct from 'image'
            or jsonb_typeof(entry.value->'image') is distinct from 'string'
            or not ((entry.value->>'image') ~ '^https://[^[:space:]]+$' or (entry.value->>'image') ~ '^/brand/[a-z0-9][a-z0-9._-]*$')
            or jsonb_typeof(coalesce(entry.value->'tables', '[]'::jsonb)) <> 'array'
            or jsonb_array_length(coalesce(entry.value->'tables', '[]'::jsonb)) > 120
            or not (case when not entry.value ? 'ratio' then true
                when jsonb_typeof(entry.value->'ratio') = 'number' then (entry.value->>'ratio')::numeric between 0.1 and 10
                else false end) then
          raise exception 'El plano necesita una imagen válida y hasta 120 mesas.' using errcode = '22023';
        end if;
        -- Cada mesa: posición dentro de la imagen (0 a 100 %), tamaño razonable, forma conocida y número corto.
        -- Con CASE para que un texto donde va un número dé este aviso y no un error de conversión.
        if exists (select 1 from jsonb_array_elements(coalesce(entry.value->'tables', '[]'::jsonb)) as spot
          where case when jsonb_typeof(spot) <> 'object' then true else
               not (case when jsonb_typeof(spot->'x') = 'number' then (spot->>'x')::numeric between 0 and 100 else false end)
            or not (case when jsonb_typeof(spot->'y') = 'number' then (spot->>'y')::numeric between 0 and 100 else false end)
            or not (case when not spot ? 'w' then true when jsonb_typeof(spot->'w') = 'number' then (spot->>'w')::numeric between 2 and 40 else false end)
            or not (case when not spot ? 'h' then true when jsonb_typeof(spot->'h') = 'number' then (spot->>'h')::numeric between 2 and 40 else false end)
            or (spot ? 'shape' and spot->'shape' not in ('"rect"'::jsonb, '"round"'::jsonb))
            or not (case when not spot ? 'n' then true when jsonb_typeof(spot->'n') = 'string' then char_length(spot->>'n') <= 12 else false end)
            or not (case when not spot ? 'id' then true when jsonb_typeof(spot->'id') = 'string' then char_length(spot->>'id') between 1 and 40 else false end)
          end) then
          raise exception 'Revisá las mesas del plano: posición, tamaño, forma o número.' using errcode = '22023';
        end if;
        -- La entrada que vende cada mesa (si tiene) tiene que ser una mesa de esta misma fecha.
        if exists (select 1 from jsonb_array_elements(coalesce(entry.value->'tables', '[]'::jsonb)) as spot
          where spot ? 'ticketTypeId' and spot->'ticketTypeId' <> 'null'::jsonb
            and not exists (select 1 from public.ticket_types t
              where t.id::text = spot->>'ticketTypeId' and t.event_id = p_event and t.kind = 'mesa')) then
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
end $function$;
