-- Adicionales y elecciones (decisión 023). El bus deja de ser un caso especial: es un ADICIONAL, como un vaso, una remera o un
-- lugar de estacionamiento. Y una entrada puede pedir que se elija uno ("Elegí tu prenda: remera o pantalón").
--  · ticket_types.sector = 'extra' (antes 'bus') + extra_kind: dónde se controla su QR ('bus' al subir, 'estacionamiento' al
--    entrar con el auto, 'retiro' cuando se entrega: vaso, remera, merchandising). No ocupa aforo, no suma premios, no pasa la puerta.
--  · ticket_types.choices: lo que hay que elegir sí o sí con esa entrada. Lista de reglas
--    {id, title, pick, per: 'entrada'|'persona', included, options: [id de adicional]}. Incluido = va a $0 pero gasta cupo.
--  · order_items.included: el renglón incluido va separado del mismo adicional comprado suelto (entra en la clave).
--
-- Vuelta atrás, en este orden (3 a 5 en UNA sola transacción: en el medio no se puede comprar y el bus contaría como entrada):
--   1. Publicar la web anterior y redesplegar crear-pago y enviar-mails de ese momento (las de ahora usan columnas y funciones nuevas).
--   2. Sacar las reglas (update ticket_types set choices = '[]') y archivar los adicionales que no son bus: el código viejo los
--      trataría como entradas. Si alguno que no es bus tiene filas en order_items o benefits (también
--      pendientes, vencidas o regalos sin canjear), NO volver atrás la base: su QR pasaría la puerta como entrada. Dejar solo el paso 1 con las reglas sacadas.
--   3. drop function create_extra_with_batch(uuid, text, text, integer, integer, integer, boolean, boolean, text, text[]);  drop trigger ticket_types_guard_extra on ticket_types;  alter table ticket_types drop constraint ticket_types_sector_check,
--      drop constraint ticket_types_extra_check;  update ticket_types set sector = 'bus' where extra_kind = 'bus'; y volver a crear la
--      restricción de sector (con 'extra' también permitido, por los archivados), guard_bus_sector, su disparador y create_bus_with_batch desde 20261222040000_bus.sql.
--   4. drop function create_sales_link_order_for(uuid, uuid, jsonb, jsonb); recrear la de 3 datos y, en la misma transacción,
--      revoke all ... from public, anon, authenticated; grant execute ... to service_role (si no, queda abierta a cualquiera).
--   5. Redefinir las demás con su versión anterior. Alguna tiene parches encima (migraciones con pg_get_functiondef): lo seguro es
--      levantar una base local con las migraciones hasta 20261222040000_bus.sql y copiar pg_get_functiondef. Dónde nace cada una:
--       20261210120000_lugares: owner_apply_venue, owner_save_venue.
--       20261213170000_codigos_de_error: create_sales_link, create_sales_link_order_for.
--       20261222040000_bus: check_in (acá solo se le suma el nombre del producto), door_list, door_list_v2, door_list_v3, door_list_v4, door_offline_list, enforce_capacity, event_sale_offer, expire_reservations, guest_view, mail_pass, my_events, owner_dashboard, promoter_board, push_test, push_worker_batch, qr_scans_summary, redeem_benefit, transactions_summary, wrong_place.
--       linea-base: cash_sale, catalog_batches, confirm_mp_payment (acá solo se le cambia la revisión de cupo), create_order_for, owner_create_event, owner_delete_ticket_type, sandbox_reset, start_checkout_attempt.
--   Los lugares guardados después de esta migración traen sector 'extra' en su plantilla: guardarlos de nuevo antes de usarlos.
--   Las columnas nuevas (extra_kind, choices, included, chosen) y la clave de order_items pueden quedar.

drop trigger ticket_types_guard_bus on public.ticket_types;
drop function private.guard_bus_sector();
drop function public.create_bus_with_batch(uuid, text, public.ticket_kind, text, integer, integer, integer, text, integer, integer, integer, boolean, integer, text);

alter table public.ticket_types drop constraint ticket_types_sector_check;
alter table public.ticket_types add column extra_kind text, add column choices jsonb not null default '[]'::jsonb;
update public.ticket_types set sector = 'extra', extra_kind = 'bus' where sector = 'bus';
alter table public.ticket_types
  add constraint ticket_types_sector_check check (sector in ('comun', 'vip', 'extra')),
  add constraint ticket_types_extra_check check ((sector = 'extra') = (extra_kind is not null) and (extra_kind is null or extra_kind in ('bus', 'estacionamiento', 'retiro')));

-- `chosen`: de `quantity`, cuántas se eligieron con una entrada; el resto se compró suelto y es lo único que gasta el máximo por persona.
alter table public.order_items add column included boolean not null default false, add column chosen integer not null default 0;
alter table public.order_items drop constraint order_items_pkey, add constraint order_items_pkey primary key (order_id, batch_id, included);

-- Nombre de puesto -> qué controla ese celular. Cualquier otro nombre es la puerta.
create function private.gate_place(p_gate text) returns text language sql immutable set search_path = '' as $$
  select case when lower(btrim(coalesce(p_gate, ''))) in ('bus', 'estacionamiento', 'retiro') then lower(btrim(p_gate)) else 'puerta' end
$$;

create or replace function private.wrong_place(p_type uuid, p_gate text) returns text language sql stable security definer set search_path = '' as $$
  select case when coalesce(t.extra_kind, 'puerta') = private.gate_place(p_gate) then null
              when t.extra_kind is not null then 'es_' || t.extra_kind
              else 'no_es_' || private.gate_place(p_gate) end
    from public.ticket_types t where t.id = p_type
$$;

-- ¿Qué entrada vigente pide elegir este adicional? null = ninguna.
create function private.choice_used_by(p_type uuid) returns text language sql stable security definer set search_path = '' as $$
  select e.name from public.ticket_types t join public.ticket_types e on e.event_id = t.event_id and e.archived_at is null
   where t.id = p_type and e.choices @> jsonb_build_array(jsonb_build_object('options', jsonb_build_array(t.id)))
   order by e.sort_order limit 1
$$;

-- Al copiar una fecha o cargar un lugar: mismos textos, adicionales nuevos. Lo que no se copió se saca de la lista.
create function private.remap_choices(p_choices jsonb, p_map jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(r || jsonb_build_object('options', o.list) order by n), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p_choices, '[]'::jsonb)) with ordinality a(r, n)
    cross join lateral (select jsonb_agg(p_map->>x order by i) as list from jsonb_array_elements_text(r->'options') with ordinality b(x, i) where p_map ? x) o
   where o.list is not null
$$;

create function private.guard_extra() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_clean jsonb := '[]'::jsonb; v_opts uuid[]; v_ids text[] := '{}'; v_by text; v_pick int;
begin
  if new.sector = 'extra' then new.extra_kind := coalesce(new.extra_kind, 'retiro'); else new.extra_kind := null; end if;
  if tg_op = 'UPDATE' then
    if new.extra_kind is distinct from old.extra_kind
       and (exists (select 1 from public.batches b where b.ticket_type_id = new.id and b.sold + b.reserved > 0)
         -- Una reserva vencida puede revivir si el pago llega tarde, y un regalo sin canjear todavía no figura vendido.
         or exists (select 1 from public.order_items i where i.ticket_type_id = new.id)
         or exists (select 1 from public.benefits b where b.ticket_type_id = new.id)) then
      raise exception 'Ya tiene ventas: no se puede cambiar qué es. Creá uno nuevo.' using errcode = '22023';
    end if;
    -- Un adicional que una entrada obliga a elegir no puede desaparecer: dejaría esa entrada sin poder venderse.
    if old.sector = 'extra' and (new.sector <> 'extra' or (new.archived_at is not null and old.archived_at is null)) then
      v_by := private.choice_used_by(new.id);
      if v_by is not null then raise exception '% se elige con %: sacalo de ahí primero.', old.name, v_by using errcode = '22023'; end if;
    end if;
  end if;
  -- Un adicional no lleva sello, consumo, comisión, seña ni elecciones: si venía de una mesa o un voucher, se limpian.
  if new.sector = 'extra' then
    new.kind := 'general'; new.vip := false; new.bar_credit := 0; new.commission_pct := null; new.allow_deposit := false; new.people_per_unit := 1; new.choices := '[]'::jsonb;
    if tg_op = 'UPDATE' and old.sector <> 'extra' then update public.batches set bar_credit = null where ticket_type_id = new.id and bar_credit is not null; end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.choices is not distinct from old.choices then return new; end if;
  if jsonb_typeof(new.choices) is distinct from 'array' or jsonb_array_length(new.choices) > 5 then raise exception 'Una entrada puede pedir hasta 5 elecciones.' using errcode = '22023'; end if;
  for r in select value from jsonb_array_elements(new.choices) loop
    if jsonb_typeof(r) <> 'object' or coalesce(r->>'id', '') !~ '^[a-z0-9-]{1,40}$' or r->>'id' = any(v_ids) then raise exception 'Elección inválida. Recargá la página.' using errcode = '22023'; end if;
    v_ids := v_ids || (r->>'id');
    if length(btrim(coalesce(r->>'title', ''))) not between 2 and 60 then raise exception 'Ponele un título a la elección (ej. Elegí tu prenda).' using errcode = '22023'; end if;
    v_pick := case when r->>'pick' ~ '^[0-9]{1,2}$' then (r->>'pick')::int end;
    if v_pick is null or v_pick not between 1 and 10 then raise exception 'Se eligen entre 1 y 10 por entrada.' using errcode = '22023'; end if;
    if jsonb_typeof(r->'options') is distinct from 'array' then raise exception 'Elegí al menos un adicional para "%".', r->>'title' using errcode = '22023'; end if;
    select array_agg(distinct t.id) into v_opts from jsonb_array_elements_text(r->'options') x
      join public.ticket_types t on t.id::text = x and t.event_id = new.event_id and t.sector = 'extra' and t.archived_at is null;
    if v_opts is null then raise exception 'Elegí al menos un adicional para "%".', r->>'title' using errcode = '22023'; end if;
    if cardinality(v_opts) <> jsonb_array_length(r->'options') or cardinality(v_opts) > 20 then raise exception 'Hay un adicional de "%" que ya no está. Recargá la página.', r->>'title' using errcode = '22023'; end if;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object('id', r->>'id', 'title', btrim(r->>'title'), 'pick', v_pick,
      'per', case when r->>'per' = 'persona' then 'persona' else 'entrada' end, 'included', coalesce(r->'included' = 'true'::jsonb, false), 'options', r->'options'));
  end loop;
  new.choices := v_clean;
  return new;
end $$;
create trigger ticket_types_guard_extra before insert or update of sector, extra_kind, choices, archived_at on public.ticket_types
  for each row execute function private.guard_extra();

-- Lo elegido con cada entrada, ya revisado: cuántos hacen falta, que sean de esa regla y que no falte ninguno.
-- p_items: [{ticket_type_id, quantity, choices: [{rule, ticket_type_id, quantity}]}]. Con una sola opción se completa solo.
create function private.choice_lines(p_event uuid, p_items jsonb) returns table (type_id uuid, qty integer, included boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_t record; r jsonb; v_need int; v_got int; v_opts uuid[]; v_picks jsonb;
begin
  for v_t in
    select t.id, t.name, t.people_per_unit, t.choices, i.q::int as q, i.picks
      from (select (x->>'ticket_type_id')::uuid as id, sum((x->>'quantity')::numeric) as q,
                   jsonb_path_query_array(jsonb_agg(case when jsonb_typeof(x->'choices') = 'array' then x->'choices' else '[]'::jsonb end), '$[*][*]') as picks
              from jsonb_array_elements(p_items) x group by 1) i
      join public.ticket_types t on t.id = i.id and t.event_id = p_event
     where t.choices <> '[]'::jsonb and i.q >= 1
  loop
    for r in select value from jsonb_array_elements(v_t.choices) loop
      v_need := v_t.q * (r->>'pick')::int * case when r->>'per' = 'persona' then v_t.people_per_unit else 1 end;
      select array_agg(t.id) into v_opts from public.ticket_types t
       where t.event_id = p_event and t.sector = 'extra' and t.archived_at is null and t.active and r->'options' ? t.id::text;
      if v_opts is null then raise exception '% no se puede comprar ahora: falta "%".', v_t.name, r->>'title' using errcode = '22023'; end if;
      select coalesce(jsonb_agg(p), '[]'::jsonb) into v_picks from jsonb_array_elements(v_t.picks) p where p->>'rule' = r->>'id' and p->>'quantity' <> '0';
      if v_picks = '[]'::jsonb and cardinality(v_opts) = 1 then
        return query select v_opts[1], v_need, (r->>'included')::boolean;
        continue;
      end if;
      if exists (select 1 from jsonb_array_elements(v_picks) p where coalesce(p->>'quantity', '') !~ '^[1-9][0-9]{0,3}$' or not coalesce((p->>'ticket_type_id') = any(v_opts::text[]), false)) then
        raise exception 'Lo que elegiste en "%" ya no está disponible. Elegí de nuevo.', r->>'title' using errcode = 'MC111';
      end if;
      select coalesce(sum((p->>'quantity')::int), 0) into v_got from jsonb_array_elements(v_picks) p;
      if v_got <> v_need then
        raise exception 'Te falta elegir en "%" (%): son % y elegiste %.', r->>'title', v_t.name, v_need, v_got using errcode = 'MC111';
      end if;
      return query select (p->>'ticket_type_id')::uuid, (p->>'quantity')::int, (r->>'included')::boolean from jsonb_array_elements(v_picks) p;
    end loop;
  end loop;
end $$;

-- Crear un adicional en un solo paso: si naciera como entrada y después se cambiara, un corte de señal lo dejaría a la venta como
-- entrada. Con variantes (talles, colores) crea uno por variante, cada uno con su cupo; o todos, o ninguno. Permisos: los de quien llama (RLS).
create function public.create_extra_with_batch(p_event uuid, p_extra_kind text, p_name text, p_max_per_order integer, p_price integer, p_quota integer,
  p_free boolean default false, p_sellable boolean default true, p_description text default '', p_variants text[] default '{}') returns uuid[]
language plpgsql set search_path = '' as $$
declare v_id uuid; v_ids uuid[] := '{}'; v_name text;
begin
  if cardinality(p_variants) > 20 then raise exception 'Hasta 20 variantes por vez.' using errcode = '22023'; end if;
  foreach v_name in array case when cardinality(p_variants) > 0 then p_variants else array[''] end loop
    v_name := btrim(btrim(p_name) || ' ' || btrim(v_name));
    v_id := public.create_ticket_type_with_batch(p_event, v_name, 'general'::public.ticket_kind, '', 1, 0, p_max_per_order,
      v_name, case when p_free then 1 else p_price end, p_quota, 0, p_free, case when p_free then 1 end, coalesce(p_description, ''));
    update public.ticket_types set sector = 'extra', extra_kind = p_extra_kind, sellable = p_sellable where id = v_id;
    if not found then raise exception 'Sin permiso' using errcode = '42501'; end if;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end $$;
revoke all on function public.create_extra_with_batch(uuid, text, text, integer, integer, integer, boolean, boolean, text, text[]) from public, anon;
grant execute on function public.create_extra_with_batch(uuid, text, text, integer, integer, integer, boolean, boolean, text, text[]) to authenticated, service_role;
revoke all on function private.gate_place(text), private.choice_used_by(uuid), private.remap_choices(jsonb, jsonb), private.guard_extra(), private.choice_lines(uuid, jsonb) from public, anon, authenticated;

-- ── Funciones que ya existían ──

CREATE OR REPLACE FUNCTION private.enforce_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_event uuid; v_sector text; v_cap int; v_sector_cap int; v_used int; v_sector_used int; v_settings jsonb;
begin
  if new.sold + new.reserved <= old.sold + old.reserved then return new; end if;
  select t.event_id, t.sector into v_event, v_sector from ticket_types t where t.id = new.ticket_type_id;
  -- El bus no ocupa lugar en la fiesta: su único tope es el cupo de asientos de la tanda.
  if v_sector = 'extra' then return new; end if;
  select capacity, settings into v_cap, v_settings from events where id = v_event for update;
  select coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit), 0),
         coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit) filter (where t.sector = v_sector), 0)
    into v_used, v_sector_used
    from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_event and t.sector <> 'extra';
  if v_used > v_cap then raise exception 'No quedan lugares: se llegó al aforo del evento.' using errcode = '22023'; end if;
  v_sector_cap := nullif(v_settings->'sector_capacity'->>v_sector, '')::int;
  if v_sector_cap is not null and v_sector_used > v_sector_cap then
    raise exception 'No quedan lugares en %.', case v_sector when 'vip' then 'el VIP' else 'la sala' end using errcode = '22023';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.door_list(p_event uuid)
 RETURNS TABLE(ticket_id uuid, holder_name text, holder_dni text, type_name text, status ticket_status, blocked boolean, verify_key text, used_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select t.id, t.holder_name, t.holder_dni, tt.name, t.status,
         exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni),
         private.qr_key(s.secret), t.used_at
    from tickets t
    join ticket_secrets s on s.ticket_id = t.id
    join ticket_types tt on tt.id = t.ticket_type_id
   where t.event_id = p_event and tt.sector <> 'extra' and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$function$;

CREATE OR REPLACE FUNCTION public.door_list_v2(p_event uuid)
 RETURNS TABLE(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status ticket_status, blocked boolean, verify_key text, used_at timestamp with time zone, vip boolean, deadline timestamp with time zone, balance_due integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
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
  where t.event_id=p_event and tt.sector <> 'extra' and (private.has_role(p_event,'puerta') or private.is_owner(p_event));
$function$;

CREATE OR REPLACE FUNCTION public.door_list_v3(p_event uuid)
 RETURNS TABLE(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status ticket_status, blocked boolean, verify_key text, qr_gen text, qr_check text, used_at timestamp with time zone, vip boolean, deadline timestamp with time zone, balance_due integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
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
  where t.event_id = p_event and tt.sector <> 'extra' and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$function$;

CREATE OR REPLACE FUNCTION public.door_offline_list(p_event uuid)
 RETURNS TABLE(ticket_id uuid, holder_name text, holder_dni text, status ticket_status, secret_hash text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select t.id, t.holder_name, t.holder_dni, t.status, encode(extensions.digest(s.secret, 'sha256'), 'hex')
    from tickets t join ticket_secrets s on s.ticket_id = t.id
    join ticket_types tt on tt.id = t.ticket_type_id and tt.sector <> 'extra'
   where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$function$;

CREATE OR REPLACE FUNCTION public.event_sale_offer(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with event as (
    select e.* from public.events e
    where e.id = p_event and not e.is_sandbox
      and e.status in ('en_venta', 'pausada', 'agotado')
      and (e.settings->>'web_hidden') is distinct from 'true'
      and coalesce(private.public_wait_until(e.settings) <= now(), true)
  ), occupancy as (
    select coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit), 0) as total,
      coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit) filter (where t.sector = 'vip'), 0) as vip,
      coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit) filter (where t.sector = 'comun'), 0) as common
    from event e join public.ticket_types t on t.event_id = e.id join public.batches b on b.ticket_type_id = t.id
    where t.sector <> 'extra'
  ), rows as (
    select t.id as type_id, b.id as batch_id, b.price, b.service_fee, b.free,
      case when b.id is null or e.status <> 'en_venta' or now() >= private.event_end(e.starts_at, e.ends_at) then 0
      else greatest(0, least(t.max_per_order, b.quota - b.sold - b.reserved,
        case when t.sector = 'extra' then t.max_per_order else floor((e.capacity - o.total) / greatest(1, t.people_per_unit)) end,
        case when t.sector = 'extra' then t.max_per_order else floor((coalesce(nullif(e.settings->'sector_capacity'->>t.sector, '')::numeric, e.capacity)
          - case when t.sector = 'vip' then o.vip else o.common end) / greatest(1, t.people_per_unit)) end,
        case when b.free then coalesce(b.max_per_dni, 1) else t.max_per_order end)) end as max_units,
      case when now() >= private.event_end(e.starts_at, e.ends_at) then 'finalizada'
        when e.status = 'pausada' then 'pausada'
        when e.status = 'agotado' or t.sold_outside then 'agotada'
        when b.id is null then 'sin_tanda' end as reason
    from event e cross join occupancy o join public.ticket_types t on t.event_id = e.id
    left join lateral (
      select * from public.batches b
      where b.ticket_type_id = t.id and not t.sold_outside
        and b.quota > b.sold + b.reserved
        and (b.opens_at is null or b.opens_at <= now())
        and (b.closes_at is null or b.closes_at > now())
      order by b.sort_order, b.id limit 1
    ) b on true
    where t.active and t.sellable and t.archived_at is null
  )
  select case when not exists (select 1 from event) then null
    else coalesce((select jsonb_agg(jsonb_build_object(
      'typeId', type_id, 'batchId', batch_id, 'maxUnits', max_units,
      'price', case when free then 0 else price end,
      'fee', case when free then 0 else service_fee end,
      'reason', coalesce(reason, case when max_units = 0 then 'sin_cupo' end)
    ) order by type_id) from rows), '[]'::jsonb)
  end
$function$;

CREATE OR REPLACE FUNCTION public.expire_reservations()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_o record; n int:=0;
begin
  for v_o in select id from orders where status='pendiente' and reserved_until<now()
    and not(pay_method='transferencia' and transfer_reported_at is not null and transfer_reported_at > now() - interval '48 hours') for update skip locked loop
    perform confirm_payment(v_o.id,null,false); n:=n+1;
  end loop;
  for v_o in select id,event_id from orders where status='pagada' and contract_total>total+balance_paid
    and balance_due_at<now() and not exists(select 1 from tickets k join ticket_types tt on tt.id=k.ticket_type_id
      where k.order_id=orders.id and k.status='usada' and tt.sector<>'extra')
    for update skip locked loop
    -- Lo que ya se entregó o se usó (un vaso, un pasaje) no vuelve al cupo.
    update batches b set sold=greatest(0,b.sold-i.q+i.used)
      from (select x.batch_id, sum(x.quantity)::int as q,
              (select count(*) from tickets k where k.order_id=v_o.id and k.batch_id=x.batch_id and k.status='usada')::int as used
              from order_items x where x.order_id=v_o.id group by x.batch_id) i where b.id=i.batch_id;
    update tickets set status='anulada' where order_id=v_o.id and status='valida';
    update orders set status='expirada' where id=v_o.id;
    perform private.audit(v_o.event_id,'seña.vencida','orders',v_o.id::text,jsonb_build_object('seña_no_reintegrada',true));
    n:=n+1;
  end loop;
  update event_roles r set active = false
   where r.active and r.role in ('puerta','barra')
     and exists (select 1 from events e where e.id = r.event_id and e.status = 'finalizado')
     and exists (select 1 from audit_log a where a.event_id = r.event_id and a.action = 'evento.finalizado' and a.at < now() - interval '12 hours');
  update events set status='en_venta',settings=settings-'sale_opens_at'
    where status::text in ('borrador','pausada') and (settings->>'sale_opens_at')::timestamptz<=now();
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.my_events()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(x order by x->>'starts_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'venue', e.venue, 'status', e.status,
      'cover', e.settings->>'cover', 'capacity', e.capacity,
      'bar', coalesce((e.settings->>'bar_enabled')::boolean, true), 'door', coalesce((e.settings->>'door_enabled')::boolean, true),
      'web', not coalesce((e.settings->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((e.settings->>'show_remaining')::boolean, false),
      'roles', (select jsonb_agg(distinct r.role) from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active),
      'sold', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null and t.sector <> 'extra') end,
      'quota', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null and t.sector <> 'extra') end,
      'revenue', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(o.total + coalesce(o.balance_paid, 0)), 0) from orders o where o.event_id = e.id and o.status = 'pagada') end,
      'inside', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select count(*) from tickets t join ticket_types tt on tt.id = t.ticket_type_id where t.event_id = e.id and t.used_at is not null and tt.sector <> 'extra') end,
      'deletable', d.owner and d.block is null,
      'delete_block', case when d.owner then d.block end,
      'retire_block', case when d.owner and d.block is not null then private.event_retire_block(e.id) end
    ) x
    from events e
    cross join lateral (select private.is_owner(e.id) as owner) o
    cross join lateral (select o.owner, case when o.owner then private.event_delete_block(e.id) end as block) d
   where not e.is_sandbox and not private.is_retired(e.id)
     and exists (select 1 from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active and r.role <> 'cliente')
  ) s
$function$;

CREATE OR REPLACE FUNCTION public.owner_dashboard(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_capacity integer;
  v_fee numeric;
  v jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede ver el resumen.' using errcode = '42501';
  end if;
  select e.capacity, coalesce(nullif(e.settings->>'mp_fee_pct', '')::numeric, 0) into v_capacity, v_fee
  from events e where e.id = p_event;

  with paid as (
    select o.* from orders o where o.event_id = p_event and o.status = 'pagada'
  ), outside as (
    select s.amount, s.pay_method from outside_sales s where s.event_id = p_event
  ), live as (
    select t.* from tickets t join ticket_types tt on tt.id = t.ticket_type_id
    where t.event_id = p_event and t.status <> 'anulada' and tt.sector <> 'extra'
  ), live_wallets as (
    select w.* from wallets w
    where w.event_id = p_event
      and not exists (select 1 from tickets t where t.event_id = p_event and t.status = 'anulada' and t.wallet_id = w.id)
  ), money as (
    select
      coalesce(sum(p.total + coalesce(p.balance_paid, 0)), 0) as orders_gross,
      coalesce(sum(case when p.pay_method = 'transferencia' then p.total else 0 end)
             + sum(case when p.balance_pay_method = 'transferencia' then coalesce(p.balance_paid, 0) else 0 end), 0) as transfer,
      coalesce(sum(case when coalesce(p.pay_method, 'mp') = 'mp'
                         and coalesce(p.pay_method, '') not in ('gratis', 'beneficio') and p.total <> 0
                        then p.total else 0 end), 0) as mp,
      coalesce(sum(case when p.balance_pay_method = 'efectivo' then coalesce(p.balance_paid, 0) else 0 end), 0) as cash
    from paid p
  ), out_money as (
    select
      coalesce(sum(amount), 0) as gross,
      coalesce(sum(amount) filter (where pay_method = 'transferencia'), 0) as transfer,
      coalesce(sum(amount) filter (where pay_method = 'efectivo'), 0) as cash,
      coalesce(sum(amount) filter (where pay_method = 'otro'), 0) as other
    from outside
  ), promoters_rows as (
    select x.promoter_id,
           coalesce(pr.name, '—') as name,
           x.people, x.checked_in,
           coalesce((select sum(p.subtotal + coalesce(p.balance_paid, 0)) from paid p where p.promoter_id = x.promoter_id), 0) as revenue
    from (
      select l.promoter_id, count(*) as people, count(*) filter (where l.status = 'usada') as checked_in
      from live l where l.promoter_id is not null group by l.promoter_id
    ) x
    left join profiles pr on pr.id = x.promoter_id
  ), hourly as (
    select date_trunc('hour', o.paid_at) as h, count(*) as people
    from live l join orders o on o.id = l.order_id
    where o.status = 'pagada' and o.paid_at >= now() - interval '24 hours'
    group by 1
  )
  select jsonb_build_object(
    'people', (select count(*) from live),
    'inside', (select count(*) from live where status = 'usada'),
    'capacity', coalesce(v_capacity, 0),
    'gross', m.orders_gross + om.gross,
    'mp', m.mp,
    'transfer', m.transfer + om.transfer,
    'cash', m.cash + om.cash,
    'other', om.other,
    'outsideGross', om.gross,
    'mpFees', round(m.mp * v_fee / 100),
    'barCreditSold', (select coalesce(sum(initial), 0) from live_wallets),
    'barCreditUsed', (select coalesce(sum(initial - balance), 0) from live_wallets),
    'byPromoter', coalesce((select jsonb_agg(jsonb_build_object('userId', r.promoter_id, 'name', r.name, 'people', r.people,
        'checkedIn', r.checked_in, 'revenue', r.revenue) order by r.people desc, r.revenue desc) from promoters_rows r), '[]'::jsonb),
    'hourly', coalesce((select jsonb_agg(jsonb_build_object('t', h.h, 'people', h.people) order by h.h) from hourly h), '[]'::jsonb),
    'at', now()
  ) into v
  from money m, out_money om;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.promoter_board(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_owner boolean := private.is_owner(p_event); v_mode text; v_basis text; v_rows jsonb;
begin
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select coalesce(settings->>'goal_mode', 'mayor'), coalesce(settings->>'goal_basis', 'pagadas') into v_mode, v_basis from events where id = p_event;
  with prom as (
    select r.user_id, p.name from event_roles r join profiles p on p.id = r.user_id
     where r.event_id = p_event and r.role = 'rrpp' and (v_owner or r.user_id in (select private.visible_promoters(p_event))) and (r.active or exists (select 1 from tickets tk where tk.event_id = p_event and tk.promoter_id = r.user_id) or exists (select 1 from promoter_payouts po where po.event_id = p_event and po.promoter_id = r.user_id))
  ), sold as (
    select t.promoter_id,
           count(*) filter (where tt.commission_pct is null and not b.free) as entries,
           count(*) filter (where tt.commission_pct is null and not b.free and t.status = 'usada') as checked_in
      from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
      join orders o on o.id = t.order_id
     where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada' and tt.sector <> 'extra'
     group by 1
  ), puntos as (
    -- Para los premios de entrada: cada entrada individual vale 1 y cada promo de grupo vale 2, sea de 2 o de 5
    -- (por compra; alcanza con que quede válida, o haya ingresado, al menos una de sus personas).
    select x.promoter_id, sum(case when x.per_unit > 1 then 2 * ceil(x.n::numeric / x.per_unit) else x.n end)::int as points
      from (
        select t.promoter_id, greatest(1, tt.people_per_unit) as per_unit, count(*) as n
          from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
          join orders o on o.id = t.order_id
         where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
           and tt.commission_pct is null and tt.sector <> 'extra' and not b.free and (v_basis <> 'ingresadas' or t.status = 'usada')
         group by t.promoter_id, t.order_id, tt.id, tt.people_per_unit
      ) x group by 1
  ), vip as (
    select o.promoter_id, coalesce(sum(i.quantity) filter (where tt.sector <> 'extra'), 0) as units,
           sum(round(i.quantity * i.unit_price * net.factor * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total))))) as amount,
           sum(round(i.quantity * i.unit_price * net.factor * tt.commission_pct / 100.0 * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total)))))::int as commission
      from orders o join order_items i on i.order_id = o.id join ticket_types tt on tt.id = i.ticket_type_id
      -- subtotal ya descuenta el cupón, sin los cargos. El denominador incluye
      -- TODAS las líneas, también generales, para repartir proporcionalmente.
      -- En señas subtotal es el primer cobro menos cargos: no es un descuento;
      -- se conserva su proporción cobrada/contrato, incluido balance_paid.
      cross join lateral (
        select case when o.contract_total is null then
          o.subtotal::numeric / greatest(1, (select sum(oi.quantity::numeric * oi.unit_price) from order_items oi where oi.order_id = o.id))
          else 1::numeric end as factor
      ) net
     where o.event_id = p_event and o.status = 'pagada' and o.promoter_id is not null and tt.commission_pct is not null
     group by 1
  ), base as (
    select pr.user_id, pr.name, coalesce(s.entries, 0) as entries, coalesce(s.checked_in, 0) as checked_in, coalesce(pt.points, 0) as reward_points,
           coalesce(v.units, 0) as vip_units, coalesce(v.amount, 0) as vip_amount, coalesce(v.commission, 0) as vip_commission,
           coalesce((select sum(amount) from promoter_payouts po where po.event_id = p_event and po.promoter_id = pr.user_id), 0) as paid
      from prom pr left join sold s on s.promoter_id = pr.user_id left join puntos pt on pt.promoter_id = pr.user_id left join vip v on v.promoter_id = pr.user_id
  ), goals as (
    select b.*,
      (select case when v_mode = 'acumulado' then coalesce(sum(g.reward), 0)
              else coalesce((array_agg(g.reward order by g.min_count desc, g.reward desc))[1], 0) end
         from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0 and (g.promoter_id is null or g.promoter_id = b.user_id)
          and g.min_count <= case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as goal_reward,
      (select min(g.min_count) from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as next_goal,
      (select g.reward from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end order by g.min_count limit 1) as next_reward
    from base b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'promoter_id', g.user_id, 'name', g.name, 'entries', g.entries, 'checked_in', g.checked_in, 'vip_units', g.vip_units,
      'next_goal', g.next_goal, 'reward_points', g.reward_points, 'me', g.user_id = auth.uid())
    || case when v_owner or g.user_id = auth.uid() then jsonb_build_object(
      'next_reward', g.next_reward,
      'vip_amount', g.vip_amount, 'vip_commission', g.vip_commission, 'goal_reward', g.goal_reward,
      'earned', g.vip_commission + g.goal_reward, 'paid', g.paid, 'owed', g.vip_commission + g.goal_reward - g.paid) else '{}'::jsonb end
    order by g.entries desc, g.vip_units desc, g.name), '[]'::jsonb)
    into v_rows from goals g;
  return jsonb_build_object('mode', v_mode, 'basis', v_basis, 'rows', v_rows);
end $function$;

CREATE OR REPLACE FUNCTION public.push_test()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_ev events; v_count int;
begin
  if auth.uid() is null or not private.is_any_owner() then raise exception 'Solo los dueños reciben avisos.' using errcode = '42501'; end if;
  if not exists (select 1 from push_subscriptions where user_id = auth.uid() and disabled_at is null) then
    raise exception 'Primero activá los avisos en este celular.' using errcode = '22023';
  end if;
  -- La próxima fecha abierta de la que soy dueño (para la imagen y el total).
  select e.* into v_ev from events e
   where e.id in (select private.open_events()) and private.is_owner(e.id)
   order by e.starts_at limit 1;
  if v_ev.id is not null then
    select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) into v_count
      from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_ev.id and t.archived_at is null and t.sector <> 'extra';
  end if;
  insert into push_outbox (only_user, event_id, title, body, url) values (
    auth.uid(), v_ev.id, '💸 Venta · $20.000 (prueba)',
    '2× ENTRADA GENERAL · Lucía Fernández · pública Tomi' || E'\n' ||
      coalesce(v_ev.venue || ' ' || to_char(v_ev.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ' · llevás ' || v_count || ' entradas',
               'Así te va a llegar cada entrada vendida o QR entregado.'),
    '/panel/ventas');
  perform private.push_kick();
end $function$;

CREATE OR REPLACE FUNCTION public.push_worker_batch()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select q.id,
      coalesce(q.title, case
        when o.pay_method = 'beneficio' then '🎁 Regalo entregado'
        when o.total <= 0 then '🎟️ QR gratis entregado'
        else '💸 Venta · $' || replace(to_char(o.total, 'FM999,999,999'), ',', '.') end) as title,
      coalesce(q.body, concat_ws(E'\n',
        concat_ws(' · ',
          (select string_agg(i.q || '× ' || btrim(t.name), ', ' order by t.sort_order) from (select ticket_type_id, sum(quantity) as q from order_items where order_id = o.id group by 1) i join ticket_types t on t.id = i.ticket_type_id),
          nullif(btrim(o.buyer_name), ''),
          (select 'pública ' || split_part(p.name, ' ', 1) from profiles p where p.id = o.promoter_id)),
        e.venue || ' ' || to_char(e.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ' · llevás ' ||
          (select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
            where t.event_id = e.id and t.archived_at is null and t.sector <> 'extra') || ' entradas')) as body,
      coalesce(q.url, '/panel/ventas') as url,
      case when e.settings->>'cover' ~ '^https://' then e.settings->>'cover' end as image,
      'mc-' || coalesce(q.order_id::text, q.id::text) as tag,
      (select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
         from push_subscriptions s
        where s.disabled_at is null
          and (case when q.only_user is not null then s.user_id = q.only_user
                    else exists (select 1 from event_roles r where r.event_id = q.event_id and r.user_id = s.user_id and r.role = 'owner' and r.active) end)
      ) as subs
    from push_outbox q
    left join orders o on o.id = q.order_id
    left join events e on e.id = coalesce(q.event_id, o.event_id)
   where q.sent_at is null and q.attempts < 5 and q.created_at > now() - interval '1 day'
   order by q.id
   limit 50
  ) x
$function$;

CREATE OR REPLACE FUNCTION public.transactions_summary(p_event uuid, p_scope text, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_bucket text DEFAULT 'hora'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_out jsonb; v_recon jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_scope not in ('entradas', 'barra') then raise exception 'Sección inválida' using errcode = '22023'; end if;
  if coalesce(p_bucket, '') not in ('15min', 'hora', 'dia') then p_bucket := 'hora'; end if;
  -- La conciliación sale de la misma cuenta que la lista, para que los números coincidan siempre.
  v_recon := public.transactions_overview(p_event, p_scope, null, null, null, p_from, p_to, 1, 0)->'totales';

  if p_scope = 'entradas' then
    with o as (
      select o.*, coalesce(o.paid_at, o.created_at) as at,
        coalesce(o.pay_method, case when o.channel = 'efectivo' then 'efectivo' end, 'mp') as method,
        mp.fee as mp_fee
      from orders o
      left join recon_items ri on ri.kind = 'orden' and ri.ref_id = o.id
      left join mp_payments mp on mp.id = coalesce(ri.payment_id, o.mp_payment_id)
      where o.event_id = p_event and o.status in ('pagada', 'reembolsada')
        and (p_from is null or coalesce(o.paid_at, o.created_at) >= p_from) and (p_to is null or coalesce(o.paid_at, o.created_at) < p_to)
    ), paid as (select * from o where status = 'pagada'),
    items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(i.quantity * t.people_per_unit) filter (where t.sector <> 'extra') as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    )
    select jsonb_build_object(
      'bruto', coalesce((select sum(total) from paid), 0),
      'cantidad', (select count(*) from paid),
      'cargos', coalesce((select sum(fees) from paid), 0),
      'comision', coalesce((select sum(mp_fee) from paid), 0),
      'devuelto', coalesce((select sum(total) from o where status = 'reembolsada'), 0),
      'cantidad_devuelta', (select count(*) from o where status = 'reembolsada'),
      'unidades', coalesce((select sum(qty) from items), 0),
      'personas', coalesce((select sum(people) from items), 0),
      'ultima', (select max(at) from paid),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, p_bucket) b, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'medios', coalesce((select jsonb_agg(jsonb_build_object('id', method, 'monto', m, 'cantidad', c) order by m desc)
          from (select method, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'cantidad', qty, 'monto', amount) order by amount desc, name) from items), '[]'::jsonb),
      'por_publica', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'monto', m, 'cantidad', c) order by m desc)
          from (select coalesce(pr.name, case when p.promoter_id is null then 'Directo (sin pública)' else 'Pública' end) n, sum(p.total) m, count(*) c
                  from paid p left join profiles pr on pr.id = p.promoter_id group by 1) s), '[]'::jsonb),
      'conciliacion', v_recon
    ) into v_out;
  else
    with s as (
      select s.*, coalesce(sh.station, s.station) as bar, coalesce(u.name, 'Sin nombre') as who, mp.fee as mp_fee
        from bar_sales s
        left join bar_shifts sh on sh.id = s.shift_id
        left join profiles u on u.id = s.by
        left join recon_items ri on ri.kind = 'barra' and ri.ref_id = s.id
        left join mp_payments mp on mp.id = ri.payment_id
       where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
    ), ok as (select * from s where voided_at is null),
    lines as (
      select coalesce(bp.name, 'Producto') as name, sum((i->>'quantity')::int) as qty,
             sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, bp.price, 0)) as amount
        from ok, jsonb_array_elements(ok.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid
       group by 1
    )
    select jsonb_build_object(
      'bruto', coalesce((select sum(total) from ok), 0),
      'cantidad', (select count(*) from ok),
      'cargos', 0,
      'comision', coalesce((select sum(mp_fee) from ok), 0),
      'devuelto', coalesce((select sum(total) from s where voided_at is not null), 0),
      'cantidad_devuelta', (select count(*) from s where voided_at is not null),
      'unidades', coalesce((select sum(qty) from lines), 0),
      'personas', (select count(distinct wallet_id) from ok where wallet_id is not null),
      'ultima', (select max(at) from ok),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, p_bucket) b, sum(total) m, count(*) c from ok group by 1) x), '[]'::jsonb),
      -- Cómo entró la plata: una venta puede pagarse parte con saldo y parte en efectivo o transferencia.
      'medios', (select coalesce(jsonb_agg(x order by (x->>'monto')::int desc), '[]'::jsonb) from (
          select jsonb_build_object('id', 'efectivo', 'monto', coalesce(sum(paid_extra) filter (where extra_method = 'efectivo'), 0), 'cantidad', count(*) filter (where extra_method = 'efectivo' and paid_extra > 0)) x from ok
          union all select jsonb_build_object('id', 'transferencia', 'monto', coalesce(sum(paid_extra) filter (where extra_method = 'qr_mp'), 0), 'cantidad', count(*) filter (where extra_method = 'qr_mp' and paid_extra > 0)) from ok
          union all select jsonb_build_object('id', 'saldo', 'monto', coalesce(sum(from_wallet), 0), 'cantidad', count(*) filter (where from_wallet > 0)) from ok
        ) m where (x->>'monto')::int > 0),
      'beneficios', coalesce((select sum(discount) from ok), 0),
      'por_producto', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'cantidad', qty, 'monto', amount) order by amount desc, name) from lines), '[]'::jsonb),
      'por_barra', coalesce((select jsonb_agg(jsonb_build_object('nombre', bar, 'monto', m, 'cantidad', c) order by m desc)
          from (select coalesce(bar, 'Barra') bar, sum(total) m, count(*) c from ok group by 1) x), '[]'::jsonb),
      'por_barman', coalesce((select jsonb_agg(jsonb_build_object('nombre', who, 'monto', m, 'cantidad', c, 'anuladas', v) order by m desc)
          from (select who, coalesce(sum(total) filter (where voided_at is null), 0) m, count(*) filter (where voided_at is null) c, count(*) filter (where voided_at is not null) v from s group by 1) x), '[]'::jsonb),
      'conciliacion', v_recon
    ) into v_out;
  end if;
  return v_out;
end $function$;

CREATE OR REPLACE FUNCTION public.redeem_benefit(p_link uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_l benefit_links; v_b benefits; v_p profiles; v_t ticket_types; v_batch batches; v_order uuid; v_ticket tickets; v_w uuid;
begin
  select * into v_l from benefit_links where id = p_link and claimed_by = auth.uid() for update;
  if not found then raise exception 'Este beneficio no es tuyo.' using errcode = '42501'; end if;
  if v_l.revoked then raise exception 'Este beneficio fue anulado.' using errcode = '22023'; end if;
  if v_l.redeemed_at is not null then return jsonb_build_object('ok', true, 'repetido', true, 'order_id', v_l.order_id); end if;
  select * into v_b from benefits where id = v_l.benefit_id;
  select * into v_p from profiles where id = auth.uid();

  if v_b.kind = 'entrada' then
    if regexp_replace(coalesce(v_p.dni, ''), '[^0-9]', '', 'g') !~ '^[0-9]{7,8}$' then
      raise exception 'Completá tu DNI en tu cuenta para sacar la entrada.' using errcode = '22023'; end if;
    select * into v_t from ticket_types where id = v_b.ticket_type_id;
    if v_b.batch_id is not null then
      -- Tanda elegida al regalar: vale aunque todavía no esté a la venta; solo hace falta lugar.
      select * into v_batch from batches where id = v_b.batch_id and sold + reserved + v_b.quantity <= quota for update;
    else
      select * into v_batch from batches where ticket_type_id = v_t.id and sold + reserved + v_b.quantity <= quota order by sort_order limit 1 for update;
    end if;
    if not found then raise exception 'No quedan lugares de % para canjear. Escribinos.', v_t.name using errcode = '22023'; end if;
    v_order := gen_random_uuid();
    insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, fees, total,
                        reserved_until, created_by, short_code, pay_method)
    values (v_order, v_l.event_id, auth.uid(), v_p.name, regexp_replace(v_p.dni, '[^0-9]', '', 'g'), v_p.email, 'online', 'pendiente', 0, 0, 0,
            now() + interval '5 minutes', auth.uid(), private.new_short_code(), 'beneficio');
    update batches set reserved = reserved + v_b.quantity where id = v_batch.id;
    insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee) values (v_order, v_batch.id, v_t.id, v_b.quantity, 0, 0);
    perform confirm_payment(v_order, 'BENEFICIO-' || v_l.token, true);
    update benefit_links set redeemed_at = now(), order_id = v_order where id = v_l.id;
  elsif v_b.kind = 'saldo' then
    select * into v_ticket from tickets where owner_id = auth.uid() and event_id = v_l.event_id and status = 'valida'
       and not exists (select 1 from ticket_types tt where tt.id = tickets.ticket_type_id and tt.sector = 'extra')
     order by (wallet_id is not null) desc, (pass_id = id) desc limit 1;
    if not found then raise exception 'Primero necesitás una entrada: el saldo se carga en su QR.' using errcode = '22023'; end if;
    v_w := v_ticket.wallet_id;
    if v_w is null then
      insert into wallets (event_id, label, initial, balance) values (v_l.event_id, v_p.name, 0, 0) returning id into v_w;
      update tickets set wallet_id = v_w where pass_id = coalesce(v_ticket.pass_id, v_ticket.id) and wallet_id is null;
    end if;
    update wallets set balance = balance + v_b.amount, initial = initial + v_b.amount where id = v_w;
    insert into wallet_txns (wallet_id, amount, reason, by) values (v_w, v_b.amount, 'ajuste', auth.uid());
    update benefit_links set redeemed_at = now() where id = v_l.id;
  else
    update benefit_links set redeemed_at = now() where id = v_l.id;
  end if;
  perform private.audit(v_l.event_id, 'beneficio.canjear', 'benefit_link', v_l.id::text, jsonb_build_object('tipo', v_b.kind));
  return jsonb_build_object('ok', true, 'kind', v_b.kind, 'order_id', v_order);
end $function$;

CREATE OR REPLACE FUNCTION public.guest_view(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_scopes text[]; v_det text[];
  v_plata boolean; v_out jsonb; v_block jsonb;
  v_none constant jsonb := '{}'::jsonb;
begin
  select a.scopes, a.details into v_scopes, v_det from private.guest_access_of(p_event) a;
  if auth.uid() is null or v_scopes is null then
    raise exception 'No tenés acceso a esta fecha.' using errcode = '42501';
  end if;
  select jsonb_build_object('event', jsonb_build_object('id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue,
           'status', e.status, 'capacity', e.capacity), 'scopes', to_jsonb(v_scopes), 'details', to_jsonb(v_det))
    into v_out from events e where e.id = p_event;

  if 'ventas' = any(v_scopes) then
    v_plata := 'ventas_plata' = any(v_det);
    with paid as (
      select o.*, coalesce(o.paid_at, o.created_at) as at,
             (select coalesce(sum(i.quantity * t.people_per_unit), 0) from order_items i join ticket_types t on t.id = i.ticket_type_id
               where i.order_id = o.id and t.sector <> 'extra') as people
        from orders o where o.event_id = p_event and o.status = 'pagada'
    ), items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(case when t.sector = 'extra' then 0 else i.quantity * t.people_per_unit end) as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    ), outside as (select coalesce(sum(amount), 0) as amount from outside_sales where event_id = p_event)
    select jsonb_build_object(
      'compras', (select count(*) from paid),
      'vendidas', (select count(*) from tickets k join ticket_types t on t.id = k.ticket_type_id where k.event_id = p_event and k.status <> 'anulada' and t.sector <> 'extra'),
      'cupo', (select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
                where t.event_id = p_event and t.archived_at is null and t.sector <> 'extra'),
      'ultima', (select max(at) from paid),
      'por_dia', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'cantidad', c) || case when v_plata then jsonb_build_object('monto', m) else v_none end order by b)
          from (select private.bucket_of(at, 'dia') b, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'cantidad', qty, 'personas', people)
                                             || case when v_plata then jsonb_build_object('monto', amount) else v_none end
          order by case when v_plata then amount end desc, qty desc, name) from items), '[]'::jsonb),
      'por_publica', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'cantidad', c, 'personas', pp)
                                                || case when v_plata then jsonb_build_object('monto', m) else v_none end
          order by case when v_plata then m end desc, c desc, n)
          from (select coalesce(pr.name, case when p.promoter_id is null then 'Directo (sin pública)' else 'Pública' end) n,
                       sum(p.total) m, count(*) c, sum(p.people) pp
                  from paid p left join profiles pr on pr.id = p.promoter_id group by 1) s), '[]'::jsonb)
    ) || case when v_plata then jsonb_build_object(
      'recaudado', coalesce((select sum(total + coalesce(balance_paid, 0)) from paid), 0) + (select amount from outside),
      'por_fuera', (select amount from outside),
      'devuelto', coalesce((select sum(total) from orders where event_id = p_event and status = 'reembolsada'), 0)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('ventas', v_block);
  end if;

  if 'ingreso' = any(v_scopes) then
    with door as (
      select s.*,
        case when not s.ok or s.action in ('grupo', 'consulta') then 0
             when s.action = 'grupo_ingreso' then coalesce(s.admitted, 1) else 1 end as people
        from qr_scans s where s.event_id = p_event and s.place = 'puerta' and private.gate_place(s.gate) = 'puerta'
    ), tk as (
      select count(*) filter (where k.status in ('valida', 'usada')) as sold,
             count(*) filter (where k.status = 'usada' or (k.status = 'valida' and k.used_at is not null)) as inside
        from tickets k join ticket_types t on t.id = k.ticket_type_id where k.event_id = p_event and t.sector <> 'extra'
    )
    select jsonb_build_object(
      'vendidas', (select sold from tk),
      'adentro', (select inside from tk),
      'capacidad', (select capacity from events where id = p_event),
      'entraron', (select coalesce(sum(people), 0) from door),
      'ultimos_15', (select coalesce(sum(people), 0) from door where at >= now() - interval '15 minutes'),
      'primera', (select min(at) from door where people > 0),
      'ultima', (select max(at) from door where people > 0)
    ) || case when 'ingreso_hora' = any(v_det) then jsonb_build_object(
      'por_hora', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e)
                                             || case when 'ingreso_puertas' = any(v_det) then jsonb_build_object('rechazos', r) else v_none end order by b)
          from (select private.bucket_of(at, 'hora') b, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb)
    ) else v_none end
      || case when 'ingreso_puertas' = any(v_det) then jsonb_build_object(
      'rechazos', (select count(*) from door where not ok),
      'lecturas', (select count(*) from door),
      'sin_senal', (select count(*) from door where action = 'sin_senal'),
      'por_puesto', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'entraron', e, 'rechazos', r) order by e desc, n)
          from (select coalesce(gate, 'Puerta') n, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('ingreso', v_block);
  end if;

  if 'barra' = any(v_scopes) then
    v_plata := 'barra_plata' = any(v_det);
    with s as (select * from bar_sales where event_id = p_event and voided_at is null)
    select jsonb_build_object(
      'ventas', (select count(*) from s),
      'anuladas', (select count(*) from bar_sales where event_id = p_event and voided_at is not null)
    ) || case when v_plata then jsonb_build_object('total', coalesce((select sum(total) from s), 0)) else v_none end
      -- guest_access_of ya saca barra_pagos si no está barra_plata.
      || case when 'barra_pagos' = any(v_det) then jsonb_build_object(
      'efectivo', coalesce((select sum(paid_extra) from s where extra_method = 'efectivo'), 0),
      'transferencia', coalesce((select sum(paid_extra) from s where extra_method = 'qr_mp'), 0),
      'saldo', coalesce((select sum(from_wallet) from s), 0),
      'beneficios', coalesce((select sum(discount) from s), 0)
    ) else v_none end
      || case when 'barra_productos' = any(v_det) then jsonb_build_object(
      'por_producto', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'cantidad', qty)
                                                 || case when v_plata then jsonb_build_object('monto', amount) else v_none end
          order by qty desc, name) from (
          select p.name, sum((i->>'quantity')::int) qty, sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, p.price)) amount
            from s, jsonb_array_elements(s.items) i join bar_products p on p.id = (i->>'product_id')::uuid
           group by i->>'product_id', p.name) q), '[]'::jsonb)
    ) else v_none end
      || case when 'barra_detalle' = any(v_det) then jsonb_build_object(
      'por_barra', coalesce((select jsonb_agg(jsonb_build_object('nombre', station, 'cantidad', c)
                                              || case when v_plata then jsonb_build_object('monto', m) else v_none end
          order by case when v_plata then m end desc, c desc, station)
          from (select coalesce(station, 'Barra') station, sum(total) m, count(*) c from s group by 1) x), '[]'::jsonb),
      'por_hora', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'cantidad', c)
                                             || case when v_plata then jsonb_build_object('monto', m) else v_none end order by b)
          from (select private.bucket_of(at, 'hora') b, sum(total) m, count(*) c from s group by 1) x), '[]'::jsonb)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('barra', v_block);
  end if;

  return v_out;
end $function$;

CREATE OR REPLACE FUNCTION public.qr_scans_summary(p_event uuid, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_bucket text DEFAULT '15min'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_out jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if coalesce(p_bucket, '') not in ('15min', 'hora', 'dia') then p_bucket := 'hora'; end if;
  with sc as (
    select s.*, coalesce(u.name, 'Sin nombre') as who,
      -- Personas que pasaron con esta lectura (un QR de grupo puede hacer entrar a varias).
      case when not s.ok or s.place <> 'puerta' or s.action in ('grupo', 'consulta') then 0
           when s.action = 'grupo_ingreso' then coalesce(s.admitted, 1) else 1 end as people
      from qr_scans s left join profiles u on u.id = s.scanned_by
     where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
  ), door as (select * from sc where place = 'puerta' and private.gate_place(gate) = 'puerta'), bar as (select * from sc where place = 'barra'),
  tk as (
    select t.name, t.vip, count(*) filter (where k.status in ('valida', 'usada')) as sold, count(*) filter (where k.status = 'usada' or (k.status = 'valida' and k.used_at is not null)) as inside
      from tickets k join ticket_types t on t.id = k.ticket_type_id
     where k.event_id = p_event and t.sector <> 'extra' group by t.name, t.vip
  ), qr as (
    -- Un QR por entrada suelta y uno por grupo o mesa (todo el grupo comparte el QR del titular).
    select coalesce(k.pass_id, k.id) as qr, bool_or(k.status = 'usada' or k.used_at is not null) as scanned
      from tickets k join ticket_types t on t.id = k.ticket_type_id
     where k.event_id = p_event and k.status in ('valida', 'usada') and t.sector <> 'extra' group by 1
  )
  select jsonb_build_object(
    'qr_total', (select count(*) from qr),
    'qr_escaneados', (select count(*) from qr where scanned),
    'vendidas', coalesce((select sum(sold) from tk), 0),
    'adentro', coalesce((select sum(inside) from tk), 0),
    'capacidad', (select capacity from events where id = p_event),
    'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'vendidas', sold, 'adentro', inside) order by sold desc, name) from tk where sold > 0), '[]'::jsonb),
    -- Un renglón por adicional (bus, vaso, remera…): cuántos se vendieron y cuántos ya se usaron o entregaron.
    'adicionales', coalesce((select jsonb_agg(jsonb_build_object('nombre', x.name, 'clase', x.extra_kind, 'vendidos', x.sold, 'usados', x.used) order by x.sort_order)
              from (select t.name, t.extra_kind, t.sort_order, count(*) sold, count(*) filter (where k.status = 'usada') used
                      from tickets k join ticket_types t on t.id = k.ticket_type_id
                     where k.event_id = p_event and t.sector = 'extra' and k.status in ('valida', 'usada') group by t.id) x), '[]'::jsonb),
    'ultimos_15', (select coalesce(sum(people), 0) from door where at >= now() - interval '15 minutes'),
    'entraron', (select coalesce(sum(people), 0) from door),
    'rechazos', (select count(*) from door where not ok),
    'lecturas', (select count(*) from door),
    'primera', (select min(at) from door where people > 0),
    'ultima', (select max(at) from door where people > 0),
    'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
        from (select private.bucket_of(at, p_bucket) b, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
    'por_puesto', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'entraron', e, 'rechazos', r) order by e desc, n)
        from (select coalesce(gate, 'Puerta') n, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
    'por_quien', coalesce((select jsonb_agg(jsonb_build_object('nombre', who, 'entraron', e, 'rechazos', r, 'lecturas', c) order by c desc, who)
        from (select who, sum(people) e, count(*) filter (where not ok) r, count(*) c from door group by 1) x), '[]'::jsonb),
    'motivos', coalesce((select jsonb_object_agg(reason, n) from (select coalesce(reason, 'desconocido') reason, count(*) n from door where not ok group by 1) m), '{}'::jsonb),
    'sin_senal', (select count(*) from door where action = 'sin_senal'),
    'sin_senal_demora_max', (select coalesce(max(extract(epoch from logged_at - at))::int, 0) from door where action = 'sin_senal'),
    'a_mano', (select count(*) from door where action = 'manual'),
    'barra', jsonb_build_object(
      'consultas', (select count(*) from bar),
      'validas', (select count(*) from bar where ok),
      'rechazos', (select count(*) from bar where not ok),
      'personas', (select count(distinct ticket_id) from bar where ok),
      'saldo_promedio', (select coalesce(round(avg(balance))::int, 0) from bar where ok and balance is not null),
      'motivos', coalesce((select jsonb_object_agg(reason, n) from (select coalesce(reason, 'desconocido') reason, count(*) n from bar where not ok group by 1) m), '{}'::jsonb),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
          from (select private.bucket_of(at, p_bucket) b, count(*) filter (where ok) e, count(*) filter (where not ok) r from bar group by 1) x), '[]'::jsonb))
  ) into v_out;
  return v_out;
end $function$;

CREATE OR REPLACE FUNCTION private.mail_pass(p_lead uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select jsonb_build_object('holder',l.holder_name,'type',tt.name,'vip',tt.vip,'kind',tt.kind::text,'extra',tt.extra_kind,'detail',coalesce(tt.detail,''),
    'people',(select count(*) from tickets m where coalesce(m.pass_id,m.id)=l.id and m.status='valida'),
    'until',b.entry_until,'credit',coalesce(w.balance,0),'token',private.qr_display(l.id))
  from tickets l join ticket_types tt on tt.id=l.ticket_type_id left join batches b on b.id=l.batch_id
    left join wallets w on w.id=l.wallet_id
  where l.id=p_lead and l.id=coalesce(l.pass_id,l.id) and l.status='valida'
$function$;

CREATE OR REPLACE FUNCTION public.door_list_v4(p_event uuid)
 RETURNS TABLE(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status ticket_status, blocked boolean, verify_key text, qr_gen text, qr_check text, used_at timestamp with time zone, vip boolean, deadline timestamp with time zone, balance_due integer, bus boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select t.id, coalesce(t.pass_id, t.id), t.holder_name, t.holder_dni, tt.name, t.status,
    exists(select 1 from blacklist bl where bl.event_id = t.event_id and bl.dni = t.holder_dni),
    case when private.qr_mode(p_event) = 'solo' then null else private.qr_key(s.secret) end,
    private.qr_gen(s.secret),
    -- Para celulares que no saben comprobar Ed25519: 16 hex del sha256 de la firma vigente (sirve para comparar, no
    -- para fabricar un QR).
    case when q.gen = private.qr_gen(s.secret) then left(encode(extensions.digest(q.sig, 'sha256'), 'hex'), 16) end,
    t.used_at, tt.vip, private.night_deadline(e.starts_at, bt.entry_until),
    greatest(0, coalesce(o.contract_total, o.total) - o.total - o.balance_paid), tt.extra_kind is not distinct from 'bus'
  from tickets t
  join ticket_secrets s on s.ticket_id = t.id
  join ticket_types tt on tt.id = t.ticket_type_id
  join batches bt on bt.id = t.batch_id
  join events e on e.id = t.event_id
  join orders o on o.id = t.order_id
  left join private.qr_signatures q on q.ticket_id = t.id
  where t.event_id = p_event and (tt.sector <> 'extra' or tt.extra_kind = 'bus') and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$function$;

-- La lista de los celulares: además de las entradas, los adicionales con el lugar donde se controlan.
create FUNCTION public.door_list_v5(p_event uuid)
 RETURNS TABLE(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status ticket_status, blocked boolean, verify_key text, qr_gen text, qr_check text, used_at timestamp with time zone, vip boolean, deadline timestamp with time zone, balance_due integer, place text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select t.id, coalesce(t.pass_id, t.id), t.holder_name, t.holder_dni, tt.name, t.status,
    exists(select 1 from blacklist bl where bl.event_id = t.event_id and bl.dni = t.holder_dni),
    case when private.qr_mode(p_event) = 'solo' then null else private.qr_key(s.secret) end,
    private.qr_gen(s.secret),
    -- Para celulares que no saben comprobar Ed25519: 16 hex del sha256 de la firma vigente (sirve para comparar, no
    -- para fabricar un QR).
    case when q.gen = private.qr_gen(s.secret) then left(encode(extensions.digest(q.sig, 'sha256'), 'hex'), 16) end,
    t.used_at, tt.vip, private.night_deadline(e.starts_at, bt.entry_until),
    greatest(0, coalesce(o.contract_total, o.total) - o.total - o.balance_paid), coalesce(tt.extra_kind, 'puerta')
  from tickets t
  join ticket_secrets s on s.ticket_id = t.id
  join ticket_types tt on tt.id = t.ticket_type_id
  join batches bt on bt.id = t.batch_id
  join events e on e.id = t.event_id
  join orders o on o.id = t.order_id
  left join private.qr_signatures q on q.ticket_id = t.id
  where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$function$;

CREATE OR REPLACE FUNCTION public.create_order_for(p_user uuid, p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text DEFAULT NULL::text, p_coupon text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_chosen int;
  v_order uuid := gen_random_uuid();
  v_uid uuid := p_user;
  v_owner boolean;
  v_ev events;
  v_line record; v_type ticket_types; v_batch batches;
  v_sub int := 0; v_fees int := 0; v_disc int := 0; v_all_free boolean := true; v_need int; v_take int;
  v_promoter uuid; v_coupon coupons;
  v_name text := btrim(coalesce(p_buyer->>'name', ''));
  v_dni text := regexp_replace(coalesce(p_buyer->>'dni', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_buyer->>'email', '')));
  v_vibe text := nullif(p_buyer->>'vibe', '');
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión para comprar.' using errcode = '28000'; end if;
  if length(v_name) < 3 then raise exception 'Escribí tu nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if v_vibe is not null and v_vibe not in ('cornudo', 'infiel') then v_vibe := null; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Elegí al menos una entrada.' using errcode = '22023'; end if;

  select * into v_ev from events where id = p_event for update;
  if found and (v_ev.status = 'finalizado' or (not v_ev.is_sandbox and private.event_end(v_ev.starts_at, v_ev.ends_at) <= clock_timestamp())) then
    raise exception 'La fecha ya terminó.' using errcode = '22023';
  end if;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  -- El rol sale de la base y del usuario verificado por crear-pago, no del navegador.
  select exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.role = 'owner' and r.active) into v_owner;
  -- El owner puede probar la compra aunque la venta no esté abierta.
  if not v_owner and v_ev.status::text <> 'en_venta' and not (v_ev.status::text in ('borrador', 'pausada') and exists (
       select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.active and r.role not in ('cliente', 'invitado'))) then
    raise exception 'La venta no está abierta.' using errcode = '22023';
  end if;
  if not v_owner and exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No podemos procesar esta compra. Escribinos si creés que es un error.' using errcode = '42501';
  end if;
  if not v_owner and (select count(*) from orders where event_id = p_event and buyer_id = v_uid and status = 'pendiente') >= 3 then
    raise exception 'Ya tenés compras sin terminar. Pagalas o esperá a que se liberen.' using errcode = '22023';
  end if;

  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active and r.role in ('rrpp', 'organizador')) for share of p;
  if nullif(btrim(p_promoter_code), '') is not null and v_promoter is null and nullif(p_buyer->>'sales_link_token', '') is null then
    raise exception 'Este código de pública no está disponible. Podés continuar sin código.' using errcode='MC101';
  end if;
  if v_promoter is not null and not (select p.can_sell from promoters p where p.user_id=v_promoter and p.event_id=p_event) then
    raise exception 'Este código de pública tiene las ventas deshabilitadas. Podés continuar sin código.' using errcode='MC101';
  end if;

  insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status,
                      subtotal, fees, total, reserved_until, created_by, short_code, vibe)
  values (v_order, p_event, v_uid, v_name, v_dni, v_email, v_promoter, 'online', 'pendiente',
          0, 0, 0, now() + make_interval(mins => coalesce((v_ev.settings->>'reservation_minutes')::int, 15)), v_uid,
          private.new_short_code(), v_vibe);

  -- Renglón por renglón: después se suma lo suelto con lo elegido, y una cantidad negativa restaría adicionales obligatorios.
  if exists (select 1 from jsonb_array_elements(p_items) x where coalesce(x->>'quantity', '') !~ '^[1-9][0-9]{0,3}$') then
    raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
  for v_line in
    -- `loose`: unidades compradas sueltas. El resto son las elegidas en "Elegí tu…" (decisión 023): las que vienen incluidas
    -- van en su propio renglón a $0. En esta compra solo lo suelto se compara con el máximo por persona del adicional.
    select l.type_id, l.included, sum(l.qty) as qty, coalesce(sum(l.qty) filter (where not l.chosen), 0) as loose
      from (select (x->>'ticket_type_id')::uuid as type_id, (x->>'quantity')::numeric as qty, false as included, false as chosen
              from jsonb_array_elements(p_items) x
            union all
            select c.type_id, c.qty, c.included, true from private.choice_lines(p_event, p_items) c) l
     group by 1, 2 order by 2, 1
  loop
    if v_line.qty is null or v_line.qty <> trunc(v_line.qty) or v_line.qty < 1 then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_type from ticket_types where id = v_line.type_id and event_id = p_event and archived_at is null and (v_line.loose = 0 or sellable) and (v_line.loose = 0 or active or exists(
    select 1 from sales_links sl where sl.token::text=p_buyer->>'sales_link_token' and sl.event_id=p_event and sl.order_id is null and sl.expires_at>now()
      and exists(select 1 from jsonb_array_elements(sl.items) z where (z->>'ticketTypeId')::uuid=v_line.type_id)
  ));
    if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
    perform 1 from public.ticket_types where id = v_type.id for share;
    if not v_owner and v_line.loose > v_type.max_per_order then raise exception 'Podés comprar hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;
    if not v_owner and v_line.loose > 0 and nullif(p_buyer->>'sales_link_token', '') is null and coalesce((
         select sum(i.quantity - i.chosen) from order_items i join orders o on o.id = i.order_id
          where i.ticket_type_id = v_type.id and o.status in ('pendiente', 'pagada')
            and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + v_line.loose > v_type.max_per_order then
      raise exception 'El máximo por persona de % es %, y ya tenés %.', v_type.name, v_type.max_per_order, coalesce((
         select sum(i.quantity - i.chosen) from order_items i join orders o on o.id = i.order_id
          where i.ticket_type_id = v_type.id and o.status in ('pendiente', 'pagada')
            and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) using errcode = '22023';
    end if;

    -- Se toma de la tanda actual y, si no alcanza, se completa con las siguientes (las gratis no se mezclan).
    v_need := v_line.qty::int;
    v_chosen := (v_line.qty - v_line.loose)::int;
    for v_batch in select * from batches
       where ticket_type_id = v_type.id and sold + reserved < quota
         and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
       order by sort_order for update
    loop
      exit when v_need = 0;
      if v_batch.free and v_line.loose > 0 then
        -- Tanda gratis: tope por persona (DNI y cuenta), contando compras pendientes y pagadas.
        if not v_owner and (least(v_need, v_line.loose) > least(v_type.max_per_order, coalesce(v_batch.max_per_dni, v_type.max_per_order)) or coalesce((
             select sum(i.quantity - i.chosen) from order_items i join orders o on o.id = i.order_id
              where i.batch_id = v_batch.id and o.status in ('pendiente', 'pagada')
                and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + least(v_need, v_line.loose) > least(v_type.max_per_order, coalesce(v_batch.max_per_dni, v_type.max_per_order))) then
          raise exception 'El QR gratis es uno por persona y ya tenés el tuyo.' using errcode = '22023';
        end if;
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        if v_take < v_need then raise exception 'Quedan % QR gratis.', v_take using errcode = '22023'; end if;
      else
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        if not v_line.included and not v_batch.free then v_all_free := false; end if;
      end if;
      update batches set reserved = reserved + v_take where id = v_batch.id;
      insert into order_items (order_id, batch_id, ticket_type_id, quantity, included, chosen, unit_price, unit_fee)
      values (v_order, v_batch.id, v_type.id, v_take, v_line.included, least(v_take, v_chosen),
              case when v_batch.free or v_line.included then 0 else v_batch.price end, case when v_batch.free or v_line.included then 0 else v_batch.service_fee end);
      if not v_batch.free and not v_line.included then
        v_sub  := v_sub  + v_batch.price * v_take;
        v_fees := v_fees + v_batch.service_fee * v_take;
      end if;
      v_chosen := v_chosen - least(v_take, v_chosen);
      v_need := v_need - v_take;
      exit when v_batch.free and v_line.loose > 0;
    end loop;
    if v_need = v_line.qty then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;
    if v_need > 0 then raise exception 'Quedan % de %.', v_line.qty - v_need, v_type.name using errcode = '22023'; end if;
  end loop;

  if p_coupon is not null and btrim(p_coupon) <> '' then
    select * into v_coupon from coupons where event_id = p_event and lower(code) = lower(btrim(p_coupon)) and active and uses + (select count(*) from orders oc where oc.event_id = p_event and oc.status = 'pendiente' and oc.reserved_until > now() and lower(oc.coupon_code) = lower(coupons.code)) < max_uses for update;
    if not found then raise exception 'El cupón no es válido o ya se usó.' using errcode = '22023'; end if;
    v_disc := case when v_coupon.kind = 'porcentaje' then (v_sub * least(v_coupon.value, 100)) / 100 else least(v_coupon.value, v_sub) end;
    update orders set coupon_code = v_coupon.code where id = v_order;
  end if;

  update orders set subtotal = v_sub - v_disc, fees = v_fees, total = v_sub - v_disc + v_fees,
                    pay_method = case when v_all_free then 'gratis' else pay_method end
   where id = v_order;
  if (select total from orders where id = v_order) <= 0 and not v_all_free then raise exception 'El total tiene que ser mayor a 0.' using errcode = '22023'; end if;
  return v_order;
end $function$;

CREATE OR REPLACE FUNCTION public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_uid uuid := auth.uid(); v_t ticket_types; v_b batches; v_i jsonb; v_q int; v_deposit int;
  v_total int := 0; v_now int := 0; v_items jsonb := '[]'; v_token uuid; v_seen uuid[] := '{}';
begin
  if v_uid is null or not (
    private.is_owner(p_event)
    or (p_promoter = v_uid and (private.has_role(p_event,'rrpp') or private.has_role(p_event,'organizador')))
    or (private.has_role(p_event,'organizador') and exists(select 1 from event_roles where event_id=p_event and user_id=p_promoter and parent_id=v_uid and role='rrpp' and active))
  ) then raise exception 'No podés crear links para esta pública.' using errcode='42501'; end if;
  perform 1 from promoters p where p.user_id=p_promoter and p.event_id=p_event and p.can_sell for share;
  if not found then raise exception 'Esta publica tiene las ventas deshabilitadas' using errcode='42501'; end if;
  if not exists(select 1 from promoters p join event_roles r on r.event_id=p.event_id and r.user_id=p.user_id
    where p.event_id=p_event and p.user_id=p_promoter and r.active and r.role in ('rrpp','organizador')) then
    raise exception 'La pública no tiene un código activo.' using errcode = 'MC108'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Elegí entre 1 y 20 productos.' using errcode = '22023'; end if;
  for v_i in select value from jsonb_array_elements(p_items) loop
    select * into v_t from ticket_types where id=(v_i->>'ticketTypeId')::uuid and event_id=p_event and archived_at is null and sellable;
    if not found then raise exception 'Producto no disponible.' using errcode = 'MC106'; end if;
    -- La seña guarda un total fijo: con un adicional que se paga aparte el total depende de lo que se elija.
    if exists(select 1 from jsonb_array_elements(v_t.choices) r where not (r->>'included')::boolean) then
      raise exception '% lleva un adicional que se paga aparte: por ahora se vende desde la web, no por link de reserva.', v_t.name using errcode = 'MC112'; end if;
    if v_t.id=any(v_seen) then raise exception 'Producto repetido.' using errcode = '22023'; end if;
    v_seen := array_append(v_seen,v_t.id);
    v_q := (v_i->>'quantity')::int;
    if v_q is null or v_q < 1 or v_q > least(100,v_t.max_per_order) then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_b from batches where ticket_type_id=v_t.id and quota-sold-reserved >= v_q
      and (opens_at is null or opens_at<=now()) and (closes_at is null or closes_at>now()) order by sort_order limit 1;
    if not found or v_b.free then raise exception 'La seña requiere un producto con precio y cupo disponible.' using errcode = '22023'; end if;
    v_deposit := coalesce((v_i->>'deposit')::int,v_b.price+v_b.service_fee);
    if v_deposit < v_b.price+v_b.service_fee and (v_t.kind not in ('mesa','vip') or not v_t.allow_deposit) then raise exception '% se paga completo: no admite seña.', v_t.name using errcode = 'MC107'; end if;
    if v_deposit <= v_b.service_fee or v_deposit > v_b.price+v_b.service_fee then raise exception 'La seña debe superar el cargo de servicio y no exceder el precio.' using errcode = '22023'; end if;
    v_total := v_total+(v_b.price+v_b.service_fee)*v_q;
    v_now := v_now+v_deposit*v_q;
    v_items := v_items || jsonb_build_array(jsonb_build_object('ticketTypeId',v_t.id,'quantity',v_q,'name',v_t.name,'fullAmount',(v_b.price+v_b.service_fee)*v_q));
  end loop;
  insert into sales_links(event_id,promoter_id,created_by,items,full_total,pay_now)
    values(p_event,p_promoter,v_uid,v_items,v_total,v_now) returning token into v_token;
  perform private.audit(p_event,'seña.link','sales_link',v_token::text,jsonb_build_object('total',v_total,'ahora',v_now));
  return v_token;
end $function$;

drop function public.create_sales_link_order_for(uuid, uuid, jsonb);
create FUNCTION public.create_sales_link_order_for(p_user uuid, p_token uuid, p_buyer jsonb, p_items jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_l sales_links; v_id uuid; v_full int; v_items jsonb; v_slug text;
begin
  select * into v_l from sales_links where token=p_token for update;
  if not found or v_l.expires_at<=now() then raise exception 'Este link venció.' using errcode = 'MC104'; end if;
  if v_l.order_id is not null then raise exception 'Este link ya tiene una compra. Revisá Mis entradas o pedí uno nuevo.' using errcode = 'MC105'; end if;
  if v_l.pay_now < v_l.full_total and exists (select 1 from jsonb_array_elements(v_l.items) x join ticket_types t on t.id = (x->>'ticketTypeId')::uuid where not t.allow_deposit) then
    raise exception 'Este link era con seña y ahora la mesa se paga completa. Pedí un link nuevo.' using errcode = 'MC102';
  end if;
  perform 1 from promoters p where p.event_id=v_l.event_id and p.user_id=v_l.promoter_id and p.can_sell for share;
  if not found then raise exception 'Esta publica tiene las ventas deshabilitadas' using errcode='42501'; end if;
  select slug into v_slug from promoters where event_id=v_l.event_id and user_id=v_l.promoter_id;
  select jsonb_agg(jsonb_build_object('ticket_type_id',x->>'ticketTypeId','quantity',(x->>'quantity')::int,
    -- Qué lleva lo dice el link; qué eligió ('Elegí tu…'), el comprador al pagar.
    'choices',(select z->'choices' from jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) z where z->>'ticket_type_id'=x->>'ticketTypeId' limit 1))) into v_items from jsonb_array_elements(v_l.items) x;
  v_id := create_order_for(p_user,v_l.event_id,v_items,p_buyer || jsonb_build_object('sales_link_token',v_l.token),v_slug,null);
  select total into v_full from orders where id=v_id for update;
  if v_full<>v_l.full_total then raise exception 'Cambió el precio. Pedí un nuevo link antes de pagar.' using errcode = 'MC103'; end if;
  update orders set contract_total=v_full, subtotal=v_l.pay_now-fees,total=v_l.pay_now, balance_due_at=case when v_full>v_l.pay_now then private.deposit_due_at(v_l.event_id) end where id=v_id;
  update sales_links set order_id=v_id where token=p_token;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.start_checkout_attempt(p_user uuid, p_attempt uuid, p_request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  existing private.checkout_attempts;
  fingerprint text := encode(sha256(convert_to(p_request::text, 'UTF8')), 'hex');
  order_id uuid;
  order_row public.orders;
  init_result jsonb;
begin
  if p_user is null or p_attempt is null or jsonb_typeof(p_request) is distinct from 'object' then
    raise exception 'Intento de compra inválido.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('checkout:' || p_user || ':' || p_attempt, 0));
  select * into existing from private.checkout_attempts
    where buyer_id = p_user and attempt_id = p_attempt;
  if found then
    if existing.request_hash <> fingerprint then
      raise exception 'El carrito cambió. Iniciá un nuevo pedido.' using errcode = '22023';
    end if;
    return existing.result;
  end if;

  if p_request->>'sales_link_token' is not null then
    order_id := public.create_sales_link_order_for(p_user, (p_request->>'sales_link_token')::uuid, p_request->'buyer', p_request->'items');
  else
    order_id := public.create_order_for(p_user, (p_request->>'event_id')::uuid, p_request->'items',
      p_request->'buyer', p_request->>'promoter_code', p_request->>'coupon');
  end if;
  select * into strict order_row from public.orders where id = order_id;
  if p_request->>'expected_total' is not null
      and order_row.total <> (p_request->>'expected_total')::numeric then
    raise exception 'Cambió el total. Revisá el carrito y volvé a intentar.' using errcode = '22023';
  end if;
  init_result := jsonb_build_object('orderId', order_id);

  if order_row.total = 0 and order_row.pay_method = 'gratis' then
    perform public.confirm_free_order(order_id);
    init_result := init_result || jsonb_build_object('free', true, 'total', 0);
  elsif p_request->>'method' = 'transferencia' then
    init_result := init_result || jsonb_build_object('transfer', public.set_order_transfer(order_id), 'total', order_row.total);
  end if;

  insert into private.checkout_attempts (buyer_id, attempt_id, request_hash, result)
    values (p_user, p_attempt, fingerprint, init_result);
  return init_result;
end $function$;

CREATE OR REPLACE FUNCTION public.cash_sale(p_event uuid, p_ticket_type uuid, p_quantity integer, p_buyer jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_uid uuid := auth.uid(); v_p promoters; v_batch batches; v_type ticket_types;
  v_owed int; v_amount int; v_order uuid; v_buyer uuid; v_parent uuid; v_owner boolean;
  v_name text := btrim(coalesce(p_buyer->>'name', ''));
  v_dni text := regexp_replace(coalesce(p_buyer->>'dni', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_buyer->>'email', '')));
begin
  v_owner := private.is_owner(p_event);
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido del comprador.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  select * into v_p from promoters where user_id = v_uid and event_id = p_event for update;   -- serializa sus ventas
  if not found and not v_owner then raise exception 'No tenés código de pública. Pedile a un dueño que te lo active.' using errcode = '22023'; end if;
  if exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'Esa persona está bloqueada: no se le puede vender.' using errcode = '42501';
  end if;

  select * into v_type from ticket_types where id = p_ticket_type and event_id = p_event;
  if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
  if v_type.choices <> '[]'::jsonb then raise exception '% lleva una elección: se vende desde la web.', v_type.name using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > v_type.max_per_order then raise exception 'Podés vender hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;
  if not v_owner and coalesce((select sum(i.quantity - i.chosen) from order_items i join orders o on o.id = i.order_id
      where i.ticket_type_id = p_ticket_type and o.status in ('pendiente', 'pagada') and o.buyer_dni = v_dni), 0) + p_quantity > v_type.max_per_order then
    raise exception 'El máximo por persona de % es %: ese DNI ya tiene entradas.', v_type.name, v_type.max_per_order using errcode = '22023';
  end if;
  select * into v_batch from batches
   where ticket_type_id = p_ticket_type and sold + reserved < quota
     and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
   order by sort_order limit 1 for update;
  if not found or v_batch.quota - v_batch.sold - v_batch.reserved < p_quantity then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;

  v_amount := v_batch.price * p_quantity;
  if v_p.user_id is not null then
    select coalesce(sum(amount) filter (where kind in ('venta', 'ajuste')), 0) - coalesce(sum(amount) filter (where kind = 'rendicion'), 0)
      into v_owed from cash_ledger where event_id = p_event and promoter_id = v_uid;
    if v_owed + v_amount > v_p.cash_limit then
      raise exception 'Superás tu tope de efectivo sin rendir (%). Rendile a tu organizador primero.', v_p.cash_limit using errcode = '22023';
    end if;
  end if;

  -- Comprador: si ya tiene cuenta, la entrada es suya ya; si no, la reclama al registrarse con ese mail.
  select id into v_buyer from profiles where lower(email) = v_email;
  insert into orders (event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status, subtotal, total, created_by, paid_at)
  values (p_event, coalesce(v_buyer, v_uid), v_name, v_dni, v_email, case when v_p.user_id is not null then v_uid end, 'efectivo', 'pendiente', v_amount, v_amount, v_uid, now())
  returning id into v_order;
  insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee) values (v_order, v_batch.id, p_ticket_type, p_quantity, v_batch.price, 0);
  update batches set reserved = reserved + p_quantity where id = v_batch.id;
  perform confirm_payment(v_order, null, true);
  if v_buyer is null then
    update tickets set owner_id = null, holder_email = v_email where order_id = v_order;
  end if;

  select parent_id into v_parent from event_roles where user_id = v_uid and event_id = p_event and role = 'rrpp';
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, order_id, by)
  values (p_event, 'venta', v_amount, v_uid, coalesce(v_parent, v_uid), v_order, v_uid);
  perform private.audit(p_event, 'venta.efectivo', 'order', v_order::text, jsonb_build_object('monto', v_amount, 'comprador', v_name));
  return v_order;
end $function$;

CREATE OR REPLACE FUNCTION public.catalog_batches(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,'ticket_type_id',b.ticket_type_id,'name',b.name,'sort_order',b.sort_order,
    'price',b.price,'service_fee',b.service_fee,'opens_at',b.opens_at,'closes_at',b.closes_at,
    'updated_at',b.updated_at,'free',b.free,'bar_credit',b.bar_credit,'entry_until',b.entry_until,
    'max_per_dni',b.max_per_dni,'description',b.description,
    'available_units',least(greatest(0,b.quota-b.sold-b.reserved),case
      -- Un adicional: su máximo suelto más todo lo que pueden pedir las entradas que lo llevan (un grupo de 5, 5 remeras).
      when t.sector = 'extra' then greatest(1,t.max_per_order+coalesce((
        select sum(x.max_per_order * (r->>'pick')::int * case when r->>'per' = 'persona' then x.people_per_unit else 1 end)
          from public.ticket_types x cross join lateral jsonb_array_elements(x.choices) r
         where x.event_id = p_event and x.archived_at is null and r->'options' ? t.id::text),0))
      else greatest(1,t.max_per_order) end),
    'remaining',case when coalesce((e.settings->>'show_remaining')::boolean,false) then greatest(0,b.quota-b.sold-b.reserved) end,
    'has_capacity',b.quota>0,'has_sales',b.sold>0,
    'low_stock',greatest(0,b.quota-b.sold-b.reserved)<=greatest(15,round(b.quota*0.2))) order by b.sort_order),'[]'::jsonb)
  from public.batches b join public.ticket_types t on t.id=b.ticket_type_id join public.events e on e.id=t.event_id
  where t.event_id=p_event and (select private.catalog_visible(p_event));
$function$;

CREATE OR REPLACE FUNCTION public.owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_src events; v_ev uuid := gen_random_uuid(); t ticket_types; b batches; p bar_products; v_new uuid;
  m_type jsonb := '{}'; m_batch jsonb := '{}'; m_prod jsonb := '{}';
  v_name text := nullif(btrim(p_data->>'name'), '');
  v_starts timestamptz;
  v_cover text := nullif(btrim(p_data->>'cover'), '');
  c_types boolean := coalesce((p_copy->>'entradas')::boolean, true);
  c_bar boolean := coalesce((p_copy->>'barra')::boolean, true);
  c_team boolean := coalesce((p_copy->>'equipo')::boolean, true);
  c_rules boolean := coalesce((p_copy->>'comisiones')::boolean, true);
  c_block boolean := coalesce((p_copy->>'bloqueados')::boolean, true);
  -- ¿Manejamos barra y puerta en esta fecha? (si el lugar maneja la barra, no se copia la carta)
  c_bar_on boolean := coalesce((p_data->>'bar_enabled')::boolean, true);
  c_door_on boolean := coalesce((p_data->>'door_enabled')::boolean, true);
begin
  if auth.uid() is null or not private.is_owner(p_from) then raise exception 'Solo un dueño puede crear una fecha.' using errcode = '42501'; end if;
  select * into v_src from events where id = p_from;
  if v_src.is_sandbox then raise exception 'Creala desde una fecha real, no desde la prueba.' using errcode = '22023'; end if;
  begin v_starts := (p_data->>'starts_at')::timestamptz; exception when others then v_starts := null; end;
  if v_starts is null then raise exception 'Falta el día y la hora.' using errcode = '22023'; end if;
  if v_starts < now() then raise exception 'La fecha ya pasó.' using errcode = '22023'; end if;
  if v_cover is not null and v_cover !~ '^https://' then raise exception 'La imagen de portada no es válida.' using errcode = '22023'; end if;
  -- Lo que se copia a la fecha nueva no se reparte a las otras fechas (el equipo compartido ya está en ellas, y la
  -- fecha de origen puede estar desactualizada si ya terminó).
  perform set_config('mc.copiando_fecha', '1', true);

  insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings)
  values (v_ev, coalesce(v_name, v_src.name), v_starts,
          coalesce(nullif(btrim(p_data->>'venue'), ''), v_src.venue),
          coalesce(nullif(btrim(p_data->>'address'), ''), v_src.address),
          coalesce(nullif(p_data->>'capacity', '')::int, v_src.capacity),
          coalesce(nullif(btrim(p_data->>'doors_open'), ''), v_src.doors_open),
          coalesce(nullif(p_data->>'min_age', '')::int, v_src.min_age),
          'borrador',
          (coalesce(v_src.settings, '{}'::jsonb) - 'site_gate_enabled' - 'site_gate_until' - 'sale_opens_at' - 'archived_types' - 'cover'
             - 'bar_enabled' - 'door_enabled' - 'venue_plan' - 'web_hidden')
            || case when v_cover is null then '{}'::jsonb else jsonb_build_object('cover', v_cover) end
            || jsonb_build_object('bar_enabled', c_bar_on, 'door_enabled', c_door_on));

  -- Dueños siempre (el que crea, y los demás dueños de la fecha de origen).
  insert into event_roles (user_id, event_id, role, active)
    select distinct r.user_id, v_ev, 'owner'::app_role, true from event_roles r where r.event_id = p_from and r.role = 'owner' and r.active
  on conflict (user_id, event_id, role) do nothing;
  insert into event_roles (user_id, event_id, role, active) values (auth.uid(), v_ev, 'owner', true)
  on conflict (user_id, event_id, role) do update set active = true;

  if c_types then
    for t in select * from ticket_types where event_id = p_from and archived_at is null order by sort_order loop
      v_new := gen_random_uuid(); m_type := m_type || jsonb_build_object(t.id, v_new);
      insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false, 'choices', '[]'::jsonb))).*;
      for b in select * from batches where ticket_type_id = t.id loop
        m_batch := m_batch || jsonb_build_object(b.id, gen_random_uuid());
        insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0,
          -- Las tandas con apertura o cierre programados se corren a la fecha nueva (mismo tiempo antes de la fiesta).
          'opens_at', b.opens_at + (v_starts - v_src.starts_at), 'closes_at', b.closes_at + (v_starts - v_src.starts_at)))).*;
      end loop;
    end loop;
    -- Las elecciones apuntan a los adicionales nuevos (recién ahora existen todos).
    update ticket_types n set choices = private.remap_choices(o.choices, m_type) from ticket_types o
     where o.event_id = p_from and o.choices <> '[]'::jsonb and m_type ? o.id::text and n.id = (m_type->>o.id::text)::uuid;
  end if;

  if c_bar and c_bar_on then
    for p in select * from bar_products where event_id = p_from loop
      m_prod := m_prod || jsonb_build_object(p.id, gen_random_uuid());
      insert into bar_products select (jsonb_populate_record(null::bar_products, to_jsonb(p) || jsonb_build_object('id', m_prod->>p.id::text, 'event_id', v_ev))).*;
    end loop;
    insert into bar_product_costs (product_id, event_id, unit_cost)
      select (m_prod->>c.product_id::text)::uuid, v_ev, c.unit_cost from bar_product_costs c where c.event_id = p_from and m_prod ? c.product_id::text;
  end if;

  if c_team then
    insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
      select r.user_id, v_ev, r.role, r.parent_id, true, r.bar_lead from event_roles r
       where r.event_id = p_from and r.active and r.role not in ('cliente', 'invitado')
    on conflict (user_id, event_id, role) do nothing;
    insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
      select p2.user_id, v_ev, p2.code, p2.slug, p2.guest_quota, p2.cash_limit, p2.can_sell from promoters p2
       where p2.event_id = p_from
         and exists (select 1 from event_roles r where r.event_id = p_from and r.user_id = p2.user_id and r.active and r.role in ('rrpp', 'organizador', 'owner'))
    on conflict do nothing;
    -- El equipo vigente es el de las fechas abiertas: si después de la fecha de origen hubo altas, bajas o cambios de link,
    -- manda eso (la de origen puede haber terminado y quedado vieja).
    insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
      select distinct on (r.user_id, r.role) r.user_id, v_ev, r.role, r.parent_id, r.active, r.bar_lead
        from event_roles r join events e on e.id = r.event_id
       where e.id in (select private.open_events()) and e.id <> v_ev and r.role not in ('cliente', 'invitado')
       order by r.user_id, r.role, e.starts_at
    on conflict (user_id, event_id, role) do update set parent_id = excluded.parent_id, active = excluded.active, bar_lead = excluded.bar_lead;
    insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
      select distinct on (p2.user_id) p2.user_id, v_ev, p2.code, p2.slug, p2.guest_quota, p2.cash_limit, p2.can_sell
        from promoters p2 join events e on e.id = p2.event_id
       where e.id in (select private.open_events()) and e.id <> v_ev
         and not exists (select 1 from promoters x where x.event_id = v_ev and x.user_id <> p2.user_id and (x.code = p2.code or x.slug = p2.slug))
       order by p2.user_id, e.starts_at
    on conflict (user_id, event_id) do update set code = excluded.code, slug = excluded.slug, guest_quota = excluded.guest_quota,
      cash_limit = excluded.cash_limit, can_sell = excluded.can_sell;
    -- Invitaciones que todavía no se aceptaron: siguen valiendo para la fecha nueva.
    insert into event_invitations (event_id, email, name, role, parent_id, created_by)
      select v_ev, i.email, i.name, i.role, i.parent_id, auth.uid() from event_invitations i
       where i.event_id = p_from and i.accepted_at is null and i.revoked_at is null and i.role <> 'invitado'
    on conflict (event_id, email, role) do nothing;
  end if;

  if c_rules then
    insert into commission_rules select (jsonb_populate_record(null::commission_rules, to_jsonb(r) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'ticket_type_id', m_type->>r.ticket_type_id::text, 'batch_id', m_batch->>r.batch_id::text))).*
      from commission_rules r where r.event_id = p_from and r.active
        and (r.ticket_type_id is null or m_type ? r.ticket_type_id::text) and (r.batch_id is null or m_batch ? r.batch_id::text)
        and (r.promoter_id is null or (c_team and exists (select 1 from promoters x where x.event_id = v_ev and x.user_id = r.promoter_id)));
    insert into promoter_goals select (jsonb_populate_record(null::promoter_goals, to_jsonb(g) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'reward_ticket_type_id', m_type->>g.reward_ticket_type_id::text))).*
      from promoter_goals g where g.event_id = p_from and g.active
        and (g.reward_ticket_type_id is null or m_type ? g.reward_ticket_type_id::text)
        and (g.promoter_id is null or (c_team and exists (select 1 from promoters x where x.event_id = v_ev and x.user_id = g.promoter_id)));
  end if;

  if c_block then
    insert into blacklist (event_id, dni, name, reason, at, "by")
      select v_ev, dni, name, reason, at, "by" from blacklist where event_id = p_from
    on conflict (event_id, dni) do nothing;
  end if;

  perform set_config('mc.copiando_fecha', '', true);
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_ev, auth.uid(), 'evento.creado', 'events', v_ev::text,
          jsonb_build_object('desde', p_from, 'copia', p_copy, 'nombre', coalesce(v_name, v_src.name), 'fecha', v_starts));
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_from, auth.uid(), 'evento.creado', 'events', v_ev::text, jsonb_build_object('fecha_nueva', v_ev, 'fecha', v_starts));
  
  update public.events set
    ends_at = nullif(p_data->>'ends_at', '')::timestamptz,
    settings = settings || jsonb_build_object(
      'web_hidden', coalesce((p_data->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((p_data->>'show_remaining')::boolean, false)
    )
    where id = v_ev;
  return v_ev;

end $function$;

CREATE OR REPLACE FUNCTION public.sandbox_reset(p_from uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_src events; v_ev uuid := gen_random_uuid(); t ticket_types; b batches; p bar_products; v_new uuid;
  m_type jsonb := '{}'; m_batch jsonb := '{}'; m_prod jsonb := '{}';
  v_benefit benefits; v_bid uuid; v_type uuid; v_product uuid; i int;
begin
  if auth.uid() is null or not private.is_owner(p_from) then raise exception 'Solo un dueño puede armar la fiesta de prueba.' using errcode = '42501'; end if;
  select * into v_src from events where id = p_from;
  if v_src.is_sandbox then raise exception 'Reiniciala desde la fiesta real.' using errcode = '22023'; end if;
  update events set sandbox_closed_at = now() where is_sandbox and sandbox_closed_at is null;
  insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings, is_sandbox)
  values (v_ev, 'PRUEBA · ' || v_src.name, v_src.starts_at, v_src.venue, v_src.address, v_src.capacity, v_src.doors_open, v_src.min_age, 'en_venta',
          coalesce(v_src.settings, '{}'::jsonb) - 'site_gate_enabled' - 'site_gate_until' - 'sale_opens_at' - 'archived_types', true);

  -- Catálogo (cupos en cero) y carta, anotando qué id nuevo corresponde a cada viejo.
  for t in select * from ticket_types where event_id = p_from and archived_at is null order by sort_order loop
    v_new := gen_random_uuid(); m_type := m_type || jsonb_build_object(t.id, v_new);
    insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false, 'choices', '[]'::jsonb))).*;
    for b in select * from batches where ticket_type_id = t.id loop
      m_batch := m_batch || jsonb_build_object(b.id, gen_random_uuid());
      insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0))).*;
    end loop;
  end loop;
  -- Las elecciones apuntan a los adicionales nuevos (recién ahora existen todos).
  update ticket_types n set choices = private.remap_choices(o.choices, m_type) from ticket_types o
   where o.event_id = p_from and o.choices <> '[]'::jsonb and m_type ? o.id::text and n.id = (m_type->>o.id::text)::uuid;
  for p in select * from bar_products where event_id = p_from loop
    m_prod := m_prod || jsonb_build_object(p.id, gen_random_uuid());
    insert into bar_products select (jsonb_populate_record(null::bar_products, to_jsonb(p) || jsonb_build_object('id', m_prod->>p.id::text, 'event_id', v_ev))).*;
  end loop;
  -- Lo que nos sale cada bebida cerrada, para ver la ganancia también en la prueba.
  insert into bar_product_costs (product_id, event_id, unit_cost)
    select (m_prod->>c.product_id::text)::uuid, v_ev, c.unit_cost from bar_product_costs c where c.event_id = p_from and m_prod ? c.product_id::text;
  insert into event_roles (user_id, event_id, role, active)
    select distinct r.user_id, v_ev, 'owner'::app_role, true from event_roles r where r.event_id = p_from and r.role = 'owner' and r.active;

  -- Códigos de descuento reales (sin usos) y comisiones/objetivos generales (no los de cada pública real).
  insert into coupons select (jsonb_populate_record(null::coupons, to_jsonb(c) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev, 'uses', 0, 'promoter_id', null))).*
    from coupons c where c.event_id = p_from;
  insert into commission_rules select (jsonb_populate_record(null::commission_rules, to_jsonb(r) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
      'ticket_type_id', m_type->>r.ticket_type_id::text, 'batch_id', m_batch->>r.batch_id::text))).*
    from commission_rules r where r.event_id = p_from and r.promoter_id is null
      and (r.ticket_type_id is null or m_type ? r.ticket_type_id::text) and (r.batch_id is null or m_batch ? r.batch_id::text);
  insert into promoter_goals select (jsonb_populate_record(null::promoter_goals, to_jsonb(g) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
      'reward_ticket_type_id', m_type->>g.reward_ticket_type_id::text))).*
    from promoter_goals g where g.event_id = p_from and g.promoter_id is null
      and (g.reward_ticket_type_id is null or m_type ? g.reward_ticket_type_id::text);
  insert into blacklist (event_id, dni, name, reason, at, "by")
    select v_ev, dni, name, reason, at, auth.uid() from blacklist where event_id = p_from;

  -- Regalos reales: los mismos, con 3 links nuevos sin usar cada uno.
  for v_benefit in select * from benefits where event_id = p_from
      and (ticket_type_id is null or m_type ? ticket_type_id::text) and (product_id is null or m_prod ? product_id::text) loop
    insert into benefits select (jsonb_populate_record(null::benefits, to_jsonb(v_benefit) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'ticket_type_id', m_type->>v_benefit.ticket_type_id::text, 'product_id', m_prod->>v_benefit.product_id::text, 'claim_until', null))).*
      returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end loop;

  -- Ejemplos para probar.
  insert into coupons (event_id, code, kind, value, max_uses, uses) values
    (v_ev, 'PRUEBA10', 'porcentaje', 10, 100, 0),
    (v_ev, 'PRUEBA50', 'porcentaje', 50, 5, 0),
    (v_ev, 'MENOS5000', 'monto', 5000, 50, 0),
    (v_ev, 'AGOTADO', 'porcentaje', 20, 1, 1),
    (v_ev, 'MALA' || upper(substr(md5(gen_random_uuid()::text), 1, 4)), 'porcentaje', 15, 20, 0)
  on conflict (event_id, code) do nothing;
  select id into v_type from ticket_types where event_id = v_ev and active and coalesce(sector, 'comun') = 'comun' order by sort_order limit 1;
  select id into v_product from bar_products where event_id = v_ev order by name limit 1;
  if v_type is not null then
    insert into benefits (event_id, title, kind, ticket_type_id, quantity, note) values (v_ev, 'Prueba · entrada de regalo', 'entrada', v_type, 1, 'Ejemplo del entorno de pruebas') returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end if;
  insert into benefits (event_id, title, kind, amount, note) values (v_ev, 'Prueba · $10.000 de saldo en la barra', 'saldo', 10000, 'Ejemplo del entorno de pruebas') returning id into v_bid;
  for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  if v_product is not null then
    insert into benefits (event_id, title, kind, product_id, quantity, note) values (v_ev, 'Prueba · producto de la barra', 'producto', v_product, 1, 'Ejemplo del entorno de pruebas') returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end if;
  insert into benefits (event_id, title, kind, pct, note) values (v_ev, 'Prueba · 20% de descuento en la barra', 'descuento', 20, 'Ejemplo del entorno de pruebas') returning id into v_bid;
  for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  insert into blacklist (event_id, dni, name, reason, "by") values (v_ev, '11111111', 'Persona bloqueada (ejemplo)', 'Ejemplo para probar la puerta y la compra', auth.uid())
    on conflict (event_id, dni) do nothing;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_from, auth.uid(), 'prueba.reiniciar', 'events', v_ev::text, jsonb_build_object('fiesta_de_prueba', v_ev));
  return v_ev;
end $function$;

CREATE OR REPLACE FUNCTION public.owner_apply_venue(p_event uuid, p_venue uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      vip, active, sellable, group_pass, detail, commission_pct, card_icon, allow_deposit, extra_kind)
    values (p_event, t->>'name', (t->>'kind')::public.ticket_kind, coalesce(t->>'description', ''),
      coalesce((t->>'people_per_unit')::int, 1), coalesce((t->>'bar_credit')::int, 0), coalesce((t->>'max_per_order')::int, 10),
      case when t->>'sector' = 'bus' then 'extra' else coalesce(t->>'sector', 'comun') end, coalesce((t->>'vip')::boolean, false), coalesce((t->>'active')::boolean, true),
      coalesce((t->>'sellable')::boolean, true), coalesce((t->>'group_pass')::boolean, true), coalesce(t->>'detail', ''),
      (t->>'commission_pct')::numeric, t->>'card_icon', coalesce((t->>'allow_deposit')::boolean, false),
      case when t->>'sector' = 'bus' then 'bus' else t->>'extra_kind' end)
    returning id into v_type;
    m := m || jsonb_build_object(t->>'key', v_type);
    for b in select x from jsonb_array_elements(coalesce(t->'batches', '[]'::jsonb)) x loop
      insert into public.batches (ticket_type_id, name, price, service_fee, quota, free, bar_credit, entry_until, max_per_dni, description)
      values (v_type, b->>'name', (b->>'price')::int, coalesce((b->>'service_fee')::int, 0), (b->>'quota')::int,
        coalesce((b->>'free')::boolean, false), (b->>'bar_credit')::int, b->>'entry_until', (b->>'max_per_dni')::int,
        coalesce(b->>'description', ''));
    end loop;
  end loop;

  for t in select x from jsonb_array_elements(coalesce(v_venue.template->'types', '[]'::jsonb)) x loop
    if jsonb_typeof(t->'choices') = 'array' and t->'choices' <> '[]'::jsonb then
      update public.ticket_types set choices = private.remap_choices(t->'choices', m) where id = (m->>(t->>'key'))::uuid;
    end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.owner_save_venue(p_event uuid, p_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      'card_icon', t.card_icon, 'allow_deposit', t.allow_deposit, 'extra_kind', t.extra_kind, 'choices', t.choices,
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
end $function$;

CREATE OR REPLACE FUNCTION public.owner_delete_ticket_type(p_type uuid, p_confirm_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_t ticket_types; n bigint; v_batches int;
begin
  select * into v_t from ticket_types where id = p_type for update;
  if auth.uid() is null or v_t.id is null or not private.is_owner(v_t.event_id) then
    raise exception 'Solo un dueño puede borrar una entrada.' using errcode = '42501';
  end if;
  if private.norm_name(p_confirm_name) <> private.norm_name(v_t.name) then
    raise exception 'El nombre no coincide: escribilo igual que la entrada (%).', v_t.name using errcode = '22023';
  end if;
  perform 1 from batches where ticket_type_id = p_type for update;
  select count(*) into n from tickets where ticket_type_id = p_type;
  if n > 0 then raise exception 'Tiene % %: no se puede borrar. Archivala para sacarla de la venta.', n, case when n = 1 then 'entrada emitida' else 'entradas emitidas' end using errcode = '22023'; end if;
  select count(*) into n from order_items where ticket_type_id = p_type or batch_id in (select id from batches where ticket_type_id = p_type);
  if n > 0 or exists (select 1 from batches where ticket_type_id = p_type and (sold > 0 or reserved > 0)) then
    raise exception 'Ya tiene ventas o reservas: no se puede borrar. Archivala para sacarla de la venta.' using errcode = '22023';
  end if;
  if v_t.sold_outside or exists (select 1 from outside_sales where ticket_type_id = p_type) then
    raise exception 'Está vendida por fuera: no se puede borrar. Archivala para sacarla de la vista.' using errcode = '22023';
  end if;
  if exists (select 1 from benefits where ticket_type_id = p_type or batch_id in (select id from batches where ticket_type_id = p_type)) then
    raise exception 'Hay regalos de esta entrada en Beneficios: no se puede borrar. Archivala para sacarla de la venta.' using errcode = '22023';
  end if;
  if private.choice_used_by(p_type) is not null then
    raise exception 'Se elige con %: sacalo de ahí antes de borrarlo.', private.choice_used_by(p_type) using errcode = '22023';
  end if;
  if exists (select 1 from promoter_goals where reward_ticket_type_id = p_type) then
    raise exception 'Es el premio de un objetivo de públicas: no se puede borrar. Archivala para sacarla de la venta.' using errcode = '22023';
  end if;
  if exists (select 1 from commission_rules where ticket_type_id = p_type or batch_id in (select id from batches where ticket_type_id = p_type)) then
    raise exception 'Tiene una comisión propia en Públicas: no se puede borrar. Archivala para sacarla de la venta.' using errcode = '22023';
  end if;
  select count(*) into v_batches from batches where ticket_type_id = p_type;
  delete from ticket_types where id = p_type;   -- sus tandas se van por cascade
  perform private.audit(v_t.event_id, 'entrada.borrar', 'ticket_types', p_type::text,
    jsonb_build_object('nombre', v_t.name, 'tandas', v_batches));
end $function$;

-- Pago tardío de una compra vencida: el cupo se revisa sumado por tanda (el mismo adicional puede venir incluido y además suelto: dos
-- renglones, un solo cupo). Sin esto saltaba el tope de la tanda y el pago quedaba cobrado sin figurar para devolver.
do $patch$
declare v_def text; v_new text;
begin
  v_def := replace(pg_get_functiondef('public.confirm_mp_payment(uuid, text, text, numeric, text)'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$      for v_i in select * from order_items where order_id = p_order loop
        if not exists (select 1 from batches where id = v_i.batch_id and sold + reserved + v_i.quantity <= quota) then v_ok := false; end if;
      end loop;$a$, $a$      v_ok := not exists (select 1 from (select batch_id, sum(quantity) as q from order_items where order_id = p_order group by 1) i
        join batches b on b.id = i.batch_id where b.sold + b.reserved + i.q > b.quota);$a$);
  if v_new = v_def then raise exception 'confirm_mp_payment: no se encontró la revisión de cupo'; end if;
  v_def := v_new;
  v_new := replace(v_def, $a$exception when sqlstate '22023' then v_ok := false;$a$, $a$exception when sqlstate '22023' or check_violation then v_ok := false;$a$);
  if v_new = v_def then raise exception 'confirm_mp_payment: no se encontró el control de error'; end if;
  execute v_new;
end $patch$;

-- El QR suelto también dice qué es: si se compró después de bajar la lista, el puesto de retiro no sabría qué entregar.
do $patch$
declare v_def text; v_new text;
begin
  v_def := replace(pg_get_functiondef('public.check_in(uuid, text, text, boolean, timestamp with time zone)'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$'vip',coalesce(v_vip,false),'balance_due',coalesce(v_due,0));$a$,
    $a$'vip',coalesce(v_vip,false),'balance_due',coalesce(v_due,0),'type',(select name from ticket_types where id=v_t.ticket_type_id));$a$);
  if v_new = v_def then raise exception 'check_in: no se encontró la respuesta'; end if;
  execute v_new;
end $patch$;

revoke all on function public.door_list_v5(uuid) from public, anon;
grant execute on function public.door_list_v5(uuid) to authenticated, service_role;
revoke all on function public.create_sales_link_order_for(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_sales_link_order_for(uuid, uuid, jsonb, jsonb) to service_role;
