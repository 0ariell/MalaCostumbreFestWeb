-- PENDIENTE (no aplicada en Supabase). Rol invitado: interruptores más específicos (pedido del dueño, 23/11/2026).
-- Requiere 20261123184020_invitado.sql.
--
-- Los 4 bloques (ventas, ingreso, barra, compradores) siguen siendo el interruptor principal. Cada bloque suma
-- detalles que se prenden aparte, en una columna nueva (guest_access.details). Un detalle cuenta SOLO si su bloque
-- está prendido (y barra_pagos, además, solo con barra_plata: son montos). Lo que no está prendido no se envía:
-- ni la clave ni un null que delate que existe.
--   ventas      → cantidades (compras, vendidas, cupo, última, por día/tipo/pública con cantidad y personas);
--                 ventas_plata suma todos los montos (recaudado, por_fuera, devuelto y "monto" en cada lista).
--   ingreso     → el total (vendidas, adentro, capacidad, entraron, últimos 15 min, primera y última);
--                 ingreso_hora el gráfico por hora (con rechazos solo si además está ingreso_puertas);
--                 ingreso_puertas por puesto, rechazos, lecturas y sin señal.
--   barra       → cuántas ventas y anuladas; barra_plata el total y los montos de cada detalle;
--                 barra_pagos efectivo/transferencia/saldo/beneficios (exige barra_plata);
--                 barra_productos lo más vendido; barra_detalle por barra y por hora.
--   compradores → código, cantidad de entradas, tipos y fecha; comp_nombre, comp_dni, comp_mail y comp_tel suman
--                 cada dato personal. La búsqueda solo mira esos campos (si están prendidos) y el código de compra.
--
-- Compatibilidad: a las filas que ya existían con un bloque prendido se les prenden todos los detalles de ese bloque
-- (nadie pierde lo que ya veía). owner_guest_set_scopes sigue andando: cambia solo los bloques y conserva los detalles.
--
-- Volver atrás: las versiones anteriores de guest_view, guest_buyers, owner_guest_list, owner_guest_set_scopes y
-- private.guest_reset_scopes están en 20261123184020_invitado.sql (la columna details queda y no molesta).

-- 1. Detalles por persona y por fecha ------------------------------------------------------------------------------
do $do$
declare v_new boolean := not exists (select 1 from information_schema.columns
                                      where table_schema = 'public' and table_name = 'guest_access' and column_name = 'details');
begin
  alter table public.guest_access add column if not exists details text[] not null default '{}'
    check (details <@ array['ventas_plata', 'ingreso_hora', 'ingreso_puertas', 'barra_plata', 'barra_pagos', 'barra_productos',
                            'barra_detalle', 'comp_nombre', 'comp_dni', 'comp_mail', 'comp_tel']::text[]);
  -- Solo la primera vez (al crear la columna): lo que ya veía cada invitado sigue igual.
  if v_new then
    update public.guest_access g
       set details = array(select d from unnest(array['ventas_plata', 'ingreso_hora', 'ingreso_puertas', 'barra_plata', 'barra_pagos',
                                                      'barra_productos', 'barra_detalle', 'comp_nombre', 'comp_dni', 'comp_mail', 'comp_tel'])
                                         with ordinality a(d, i)
                            where (case when d like 'comp\_%' then 'compradores' else split_part(d, '_', 1) end) = any(g.scopes)
                            order by i)
     where g.scopes <> '{}';
  end if;
end $do$;

-- Todos los detalles, en el orden en que se guardan.
create or replace function private.guest_details_all() returns text[]
language sql immutable set search_path = public as $$
  select array['ventas_plata', 'ingreso_hora', 'ingreso_puertas', 'barra_plata', 'barra_pagos', 'barra_productos',
               'barra_detalle', 'comp_nombre', 'comp_dni', 'comp_mail', 'comp_tel']::text[]
$$;
-- A qué bloque pertenece cada detalle.
create or replace function private.guest_detail_scope(p_detail text) returns text
language sql immutable set search_path = public as $$
  select case when p_detail like 'comp\_%' then 'compradores' else split_part(p_detail, '_', 1) end
$$;
revoke all on function private.guest_details_all() from public, anon;
revoke all on function private.guest_detail_scope(text) from public, anon;
grant execute on function private.guest_details_all() to authenticated;
grant execute on function private.guest_detail_scope(text) to authenticated;

-- Lo que ve el invitado activo en esta fecha: bloques y detalles EFECTIVOS (el detalle sin su bloque no cuenta, y
-- barra_pagos sin barra_plata tampoco). Ambos null si no es un invitado activo de la fecha.
create or replace function private.guest_access_of(p_event uuid, out scopes text[], out details text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from event_roles r
                  where r.event_id = p_event and r.user_id = (select auth.uid()) and r.role = 'invitado' and r.active) then
    return;
  end if;
  select g.scopes, g.details into scopes, details
    from guest_access g where g.event_id = p_event and g.user_id = (select auth.uid());
  scopes := coalesce(scopes, '{}');
  details := array(select d from unnest(private.guest_details_all()) with ordinality a(d, i)
                    where d = any(coalesce(details, '{}'))
                      and private.guest_detail_scope(d) = any(scopes)
                      and (d <> 'barra_pagos' or 'barra_plata' = any(coalesce(details, '{}')))
                    order by i);
end $$;
revoke all on function private.guest_access_of(uuid) from public, anon;
grant execute on function private.guest_access_of(uuid) to authenticated;

-- 2. Dueños: lista (con detalles) y cambio de bloques y detalles juntos ----------------------------------------------
create or replace function public.owner_guest_list(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede ver los invitados.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', r.user_id, 'name', p.name, 'email', p.email, 'active', r.active,
             'scopes', to_jsonb(coalesce(g.scopes, '{}'::text[])), 'details', to_jsonb(coalesce(g.details, '{}'::text[])),
             'updated_at', g.updated_at)
           order by r.active desc, p.name)
      from event_roles r
      join profiles p on p.id = r.user_id
      left join guest_access g on g.event_id = r.event_id and g.user_id = r.user_id
     where r.event_id = p_event and r.role = 'invitado'), '[]'::jsonb);
end $$;
revoke all on function public.owner_guest_list(uuid) from public, anon;
grant execute on function public.owner_guest_list(uuid) to authenticated;

-- Guarda el estado completo (bloques y detalles) de un invitado. Solo dueños; queda auditado con antes y después.
create or replace function public.owner_guest_set_access(p_event uuid, p_user uuid, p_scopes text[], p_details text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_all_scopes constant text[] := array['ventas', 'ingreso', 'barra', 'compradores'];
  v_before guest_access%rowtype;
  v_scopes text[]; v_details text[];
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede cambiar lo que ve un invitado.' using errcode = '42501';
  end if;
  if not exists (select 1 from event_roles where event_id = p_event and user_id = p_user and role = 'invitado') then
    raise exception 'Esa persona no es invitada en esta fecha.' using errcode = '22023';
  end if;
  if p_scopes is null or not (p_scopes <@ v_all_scopes) or p_details is null or not (p_details <@ private.guest_details_all()) then
    raise exception 'Permiso desconocido.' using errcode = '22023';
  end if;
  -- Sin repetidos y siempre en el mismo orden.
  v_scopes := array(select s from unnest(v_all_scopes) with ordinality a(s, i) where s = any(p_scopes) order by i);
  v_details := array(select d from unnest(private.guest_details_all()) with ordinality a(d, i) where d = any(p_details) order by i);
  select * into v_before from guest_access where event_id = p_event and user_id = p_user for update;
  insert into guest_access (event_id, user_id, scopes, details, updated_at, updated_by)
  values (p_event, p_user, v_scopes, v_details, now(), auth.uid())
  on conflict (event_id, user_id) do update
    set scopes = excluded.scopes, details = excluded.details, updated_at = now(), updated_by = auth.uid();
  perform private.audit(p_event, 'invitado.permisos', 'guest_access', p_user::text, jsonb_build_object(
    'antes', jsonb_build_object('scopes', to_jsonb(coalesce(v_before.scopes, '{}'::text[])), 'details', to_jsonb(coalesce(v_before.details, '{}'::text[]))),
    'despues', jsonb_build_object('scopes', to_jsonb(v_scopes), 'details', to_jsonb(v_details))));
  return jsonb_build_object('scopes', to_jsonb(v_scopes), 'details', to_jsonb(v_details));
end $$;
revoke all on function public.owner_guest_set_access(uuid, uuid, text[], text[]) from public, anon;
grant execute on function public.owner_guest_set_access(uuid, uuid, text[], text[]) to authenticated;

-- Compatible con la versión anterior: cambia solo los bloques y conserva los detalles guardados.
create or replace function public.owner_guest_set_scopes(p_event uuid, p_user uuid, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_details text[];
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede cambiar lo que ve un invitado.' using errcode = '42501';
  end if;
  select details into v_details from guest_access where event_id = p_event and user_id = p_user;
  return public.owner_guest_set_access(p_event, p_user, p_scopes, coalesce(v_details, '{}'))->'scopes';
end $$;
revoke all on function public.owner_guest_set_scopes(uuid, uuid, text[]) from public, anon;
grant execute on function public.owner_guest_set_scopes(uuid, uuid, text[]) to authenticated;

-- 3. Lo que ve el invitado -----------------------------------------------------------------------------------------
-- Mismas cuentas que el panel del dueño (ver 20261123184020): cambia solo QUÉ se envía según los interruptores.
-- Sin plata, las listas se ordenan por cantidad (ordenar por monto delataría quién recaudó más).
create or replace function public.guest_view(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
               where i.order_id = o.id) as people
        from orders o where o.event_id = p_event and o.status = 'pagada'
    ), items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(i.quantity * t.people_per_unit) as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    ), outside as (select coalesce(sum(amount), 0) as amount from outside_sales where event_id = p_event)
    select jsonb_build_object(
      'compras', (select count(*) from paid),
      'vendidas', (select count(*) from tickets where event_id = p_event and status <> 'anulada'),
      'cupo', (select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
                where t.event_id = p_event and t.archived_at is null),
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
        from qr_scans s where s.event_id = p_event and s.place = 'puerta'
    ), tk as (
      select count(*) filter (where k.status in ('valida', 'usada')) as sold,
             count(*) filter (where k.status = 'usada' or (k.status = 'valida' and k.used_at is not null)) as inside
        from tickets k where k.event_id = p_event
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
end $$;
revoke all on function public.guest_view(uuid) from public, anon;
grant execute on function public.guest_view(uuid) to authenticated;

-- Compradores (compras pagadas de esta fecha): código, entradas, tipos y fecha; cada dato personal solo si está
-- prendido. La búsqueda mira el código de compra y, de lo personal, solo lo que puede ver.
create or replace function public.guest_buyers(p_event uuid, p_q text default '', p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_scopes text[]; v_det text[];
  v_name boolean; v_dni boolean; v_mail boolean; v_tel boolean;
  v_q text := lower(btrim(coalesce(p_q, '')));
  v_like text;
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  select a.scopes, coalesce(a.details, '{}') into v_scopes, v_det from private.guest_access_of(p_event) a;
  if auth.uid() is null or v_scopes is null or not ('compradores' = any(v_scopes)) then
    raise exception 'No tenés acceso a los compradores de esta fecha.' using errcode = '42501';
  end if;
  v_name := 'comp_nombre' = any(v_det); v_dni := 'comp_dni' = any(v_det);
  v_mail := 'comp_mail' = any(v_det); v_tel := 'comp_tel' = any(v_det);
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  with o as (
    select o.id, o.short_code, o.buyer_name, o.buyer_dni, o.buyer_email, pr.phone, coalesce(o.paid_at, o.created_at) as at
      from orders o left join profiles pr on pr.id = o.buyer_id
     where o.event_id = p_event and o.status = 'pagada'
       and (v_q = '' or lower(coalesce(o.short_code, '')) like v_like
            or (v_name and lower(o.buyer_name) like v_like)
            or (v_dni and o.buyer_dni like v_like)
            or (v_mail and lower(o.buyer_email) like v_like)
            or (v_tel and coalesce(pr.phone, '') like v_like))
  ), page as (select * from o order by at desc, id limit v_limit offset v_offset)
  select jsonb_build_object(
    'total', (select count(*) from o),
    'fields', to_jsonb(array(select f from unnest(array['name', 'dni', 'email', 'phone']) with ordinality a(f, i)
                              where (f = 'name' and v_name) or (f = 'dni' and v_dni) or (f = 'email' and v_mail) or (f = 'phone' and v_tel)
                              order by i)),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'code', p.short_code, 'at', p.at,
        'entradas', (select coalesce(sum(i.quantity), 0) from order_items i where i.order_id = p.id),
        'tipos', (select coalesce(string_agg(distinct t.name, ', '), '') from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = p.id))
        || case when v_name then jsonb_build_object('name', p.buyer_name) else '{}'::jsonb end
        || case when v_dni then jsonb_build_object('dni', p.buyer_dni) else '{}'::jsonb end
        || case when v_mail then jsonb_build_object('email', p.buyer_email) else '{}'::jsonb end
        || case when v_tel then jsonb_build_object('phone', p.phone) else '{}'::jsonb end
      order by p.at desc, p.id) from page p), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;
revoke all on function public.guest_buyers(uuid, text, int, int) from public, anon;
grant execute on function public.guest_buyers(uuid, text, int, int) to authenticated;

-- 4. Volver a dar acceso a un invitado arranca con todo apagado: bloques y detalles (el disparador ya existe).
create or replace function private.guest_reset_scopes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'invitado' and new.active and (tg_op = 'INSERT' or not old.active) then
    update guest_access set scopes = '{}', details = '{}', updated_at = now(), updated_by = auth.uid()
     where event_id = new.event_id and user_id = new.user_id and (scopes <> '{}' or details <> '{}');
  end if;
  return new;
end $$;
revoke all on function private.guest_reset_scopes() from public, anon, authenticated;
