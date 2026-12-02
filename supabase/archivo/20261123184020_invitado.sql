-- APLICADA en Supabase (versión 20261123184020). Rol "invitado" (pedido del dueño, 23/11/2026). Parte 2 de 2.
-- Requiere 20261123150000_invitado_rol.sql (agrega 'invitado' al enum app_role).
--
-- Un invitado solo MIRA datos de UNA fecha, y solo los bloques que un dueño le prendió:
--   ventas      → recaudado, vendidas, por día, por tipo de entrada y por pública;
--   ingreso     → cuánta gente entró, por hora, lecturas de la puerta;
--   barra       → ventas de la barra y lo cobrado;
--   compradores → nombre, DNI, mail y teléfono de quienes compraron (lo más delicado).
-- Por defecto todo apagado. No lee ninguna tabla: ve datos SOLO con guest_view y guest_buyers, que vuelven a
-- verificar el rol activo y el interruptor en cada llamada. Nunca escribe nada.
-- El acceso es por fecha: el invitado no se copia a otras fechas (ni al compartir el equipo ni al crear una fecha).
--
-- Volver atrás: las funciones nuevas no las usa nada más; para sacarle todo a alguien, apagarle el acceso
-- (event_roles.active = false). Las funciones existentes que se tocan acá solo suman 'invitado' a la exclusión
-- que ya tenían para 'cliente' (ver la lista abajo); sus versiones anteriores están en supabase/migrations.

-- 1. Permisos por persona y por fecha --------------------------------------------------------------------------
create table if not exists public.guest_access (
  event_id   uuid not null references public.events(id),
  user_id    uuid not null references public.profiles(id),
  scopes     text[] not null default '{}'
             check (scopes <@ array['ventas', 'ingreso', 'barra', 'compradores']::text[]),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (event_id, user_id)
);
alter table public.guest_access enable row level security;
-- Sin políticas: nadie la lee ni la escribe directo. Los dueños usan owner_guest_list / owner_guest_set_scopes.
revoke all on public.guest_access from anon, authenticated;

-- Interruptores del invitado activo en esta fecha (null si no es invitado activo; '{}' si no tiene nada prendido).
create or replace function private.guest_scopes(p_event uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from event_roles r
                            where r.event_id = p_event and r.user_id = (select auth.uid()) and r.role = 'invitado' and r.active)
    then coalesce((select g.scopes from guest_access g where g.event_id = p_event and g.user_id = (select auth.uid())), '{}'::text[])
  end
$$;
revoke all on function private.guest_scopes(uuid) from public, anon;
grant execute on function private.guest_scopes(uuid) to authenticated;

-- 2. Lo que el invitado NO hereda por "tener un rol en la fecha" -------------------------------------------------
-- Cambio quirúrgico: se reemplaza un texto exacto de la versión vigente de cada función. Si el texto no está
-- (la función cambió desde que se escribió esto), la migración falla en vez de pisar algo a ciegas.
create or replace function pg_temp.reemplazar(p_fn regprocedure, p_old text, p_new text, p_veces int) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn); v_n int;
begin
  -- Ya aplicado: el texto nuevo está y el viejo ya no queda.
  if position(p_new in v_def) > 0 and position(p_old in v_def) = 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_n <> p_veces then
    raise exception 'reemplazar %: se esperaban % apariciones de «%» y hay %', p_fn, p_veces, p_old, v_n;
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

do $do$ begin
  -- Catálogo de fechas en borrador (incluye vendidas y reservadas por tanda): solo el equipo que opera.
  perform pg_temp.reemplazar('private.catalog_visible(uuid)', $$r.role <> 'cliente'$$, $$r.role not in ('cliente', 'invitado')$$, 1);
  -- Avisos en vivo de qué tablas cambian (cambios:<fecha>): dejan ver actividad de ventas e ingresos.
  perform pg_temp.reemplazar('private.changes_ok(text)', $$r.role <> 'cliente'$$, $$r.role not in ('cliente', 'invitado')$$, 1);
  -- Marcadores de sincronización: devuelven cantidad de compras, entradas, ingresos y ventas de barra.
  perform pg_temp.reemplazar('public.data_version(uuid)', $$r.role <> 'cliente'$$, $$r.role not in ('cliente', 'invitado')$$, 1);
  perform pg_temp.reemplazar('public.sync_markers(uuid)', $$r.role <> 'cliente'$$, $$r.role not in ('cliente', 'invitado')$$, 1);
  -- Comprar con la venta cerrada o en borrador es una prueba del equipo: un invitado no vende ni compra antes.
  perform pg_temp.reemplazar('public.create_order_for(uuid, uuid, jsonb, jsonb, text, text)', $$r.role <> 'cliente'$$, $$r.role not in ('cliente', 'invitado')$$, 1);
  -- El equipo compartido entre fechas abiertas: el invitado es de una sola fecha.
  perform pg_temp.reemplazar('private.share_role()', $$new.role = 'cliente'$$, $$new.role in ('cliente', 'invitado')$$, 1);
  -- Nueva fecha: no copia invitados (ni de la fecha de origen, ni de las abiertas, ni sus invitaciones pendientes).
  perform pg_temp.reemplazar('public.owner_create_event(uuid, jsonb, jsonb)', $$r.role <> 'cliente'$$, $$r.role not in ('cliente', 'invitado')$$, 2);
  perform pg_temp.reemplazar('public.owner_create_event(uuid, jsonb, jsonb)',
  $$where i.event_id = p_from and i.accepted_at is null and i.revoked_at is null$$,
  $$where i.event_id = p_from and i.accepted_at is null and i.revoked_at is null and i.role <> 'invitado'$$, 1);
end $do$;

-- 3. Dueños: lista de invitados y sus interruptores ----------------------------------------------------------------
create or replace function public.owner_guest_list(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede ver los invitados.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', r.user_id, 'name', p.name, 'email', p.email, 'active', r.active,
             'scopes', to_jsonb(coalesce(g.scopes, '{}'::text[])), 'updated_at', g.updated_at)
           order by r.active desc, p.name)
      from event_roles r
      join profiles p on p.id = r.user_id
      left join guest_access g on g.event_id = r.event_id and g.user_id = r.user_id
     where r.event_id = p_event and r.role = 'invitado'), '[]'::jsonb);
end $$;
revoke all on function public.owner_guest_list(uuid) from public, anon;
grant execute on function public.owner_guest_list(uuid) to authenticated;

create or replace function public.owner_guest_set_scopes(p_event uuid, p_user uuid, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_before text[]; v_after text[];
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede cambiar lo que ve un invitado.' using errcode = '42501';
  end if;
  if not exists (select 1 from event_roles where event_id = p_event and user_id = p_user and role = 'invitado') then
    raise exception 'Esa persona no es invitada en esta fecha.' using errcode = '22023';
  end if;
  if p_scopes is null or not (p_scopes <@ array['ventas', 'ingreso', 'barra', 'compradores']::text[]) then
    raise exception 'Permiso desconocido.' using errcode = '22023';
  end if;
  -- Sin repetidos y siempre en el mismo orden.
  select coalesce(array_agg(s order by array_position(array['ventas', 'ingreso', 'barra', 'compradores'], s)), '{}')
    into v_after from (select distinct unnest(p_scopes) s) x;
  select scopes into v_before from guest_access where event_id = p_event and user_id = p_user for update;
  insert into guest_access (event_id, user_id, scopes, updated_at, updated_by)
  values (p_event, p_user, v_after, now(), auth.uid())
  on conflict (event_id, user_id) do update set scopes = excluded.scopes, updated_at = now(), updated_by = auth.uid();
  perform private.audit(p_event, 'invitado.permisos', 'guest_access', p_user::text,
    jsonb_build_object('antes', to_jsonb(coalesce(v_before, '{}'::text[])), 'despues', to_jsonb(v_after)));
  return to_jsonb(v_after);
end $$;
revoke all on function public.owner_guest_set_scopes(uuid, uuid, text[]) from public, anon;
grant execute on function public.owner_guest_set_scopes(uuid, uuid, text[]) to authenticated;

-- 4. Lo que ve el invitado ---------------------------------------------------------------------------------------
-- Mismas cuentas que el panel del dueño, para que los números coincidan:
--   ventas  → recaudado como el Inicio del dueño (compras pagadas: total + saldo cobrado, más cobros por fuera);
--             vendidas = entradas no anuladas (Inicio); por día, por tipo y por pública como transactions_summary;
--   ingreso → como qr_scans_summary (sin quién escaneó: son datos del equipo, no de la fiesta);
--   barra   → como bar_summary (sin cierres de caja ni diferencias: eso es control interno).
create or replace function public.guest_view(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_scopes text[] := private.guest_scopes(p_event); v_out jsonb; v_block jsonb;
begin
  if auth.uid() is null or v_scopes is null then
    raise exception 'No tenés acceso a esta fecha.' using errcode = '42501';
  end if;
  select jsonb_build_object('event', jsonb_build_object('id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue,
           'status', e.status, 'capacity', e.capacity), 'scopes', to_jsonb(v_scopes))
    into v_out from events e where e.id = p_event;

  if 'ventas' = any(v_scopes) then
    with paid as (
      select o.*, coalesce(o.paid_at, o.created_at) as at from orders o where o.event_id = p_event and o.status = 'pagada'
    ), items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(i.quantity * t.people_per_unit) as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    ), outside as (select coalesce(sum(amount), 0) as amount from outside_sales where event_id = p_event)
    select jsonb_build_object(
      'recaudado', coalesce((select sum(total + coalesce(balance_paid, 0)) from paid), 0) + (select amount from outside),
      'por_fuera', (select amount from outside),
      'compras', (select count(*) from paid),
      'vendidas', (select count(*) from tickets where event_id = p_event and status <> 'anulada'),
      'cupo', (select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
                where t.event_id = p_event and t.archived_at is null),
      'devuelto', coalesce((select sum(total) from orders where event_id = p_event and status = 'reembolsada'), 0),
      'ultima', (select max(at) from paid),
      'por_dia', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, 'dia') b, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'cantidad', qty, 'personas', people, 'monto', amount)
          order by amount desc, name) from items), '[]'::jsonb),
      'por_publica', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'monto', m, 'cantidad', c) order by m desc, n)
          from (select coalesce(pr.name, case when p.promoter_id is null then 'Directo (sin pública)' else 'Pública' end) n, sum(p.total) m, count(*) c
                  from paid p left join profiles pr on pr.id = p.promoter_id group by 1) s), '[]'::jsonb)
    ) into v_block;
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
      'rechazos', (select count(*) from door where not ok),
      'lecturas', (select count(*) from door),
      'sin_senal', (select count(*) from door where action = 'sin_senal'),
      'primera', (select min(at) from door where people > 0),
      'ultima', (select max(at) from door where people > 0),
      'por_hora', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
          from (select private.bucket_of(at, 'hora') b, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
      'por_puesto', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'entraron', e, 'rechazos', r) order by e desc, n)
          from (select coalesce(gate, 'Puerta') n, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb)
    ) into v_block;
    v_out := v_out || jsonb_build_object('ingreso', v_block);
  end if;

  if 'barra' = any(v_scopes) then
    with s as (select * from bar_sales where event_id = p_event and voided_at is null)
    select jsonb_build_object(
      'total', coalesce((select sum(total) from s), 0),
      'ventas', (select count(*) from s),
      'efectivo', coalesce((select sum(paid_extra) from s where extra_method = 'efectivo'), 0),
      'transferencia', coalesce((select sum(paid_extra) from s where extra_method = 'qr_mp'), 0),
      'saldo', coalesce((select sum(from_wallet) from s), 0),
      'beneficios', coalesce((select sum(discount) from s), 0),
      'anuladas', (select count(*) from bar_sales where event_id = p_event and voided_at is not null),
      'por_barra', coalesce((select jsonb_agg(jsonb_build_object('nombre', station, 'monto', m, 'cantidad', c) order by m desc, station)
          from (select coalesce(station, 'Barra') station, sum(total) m, count(*) c from s group by 1) x), '[]'::jsonb),
      'por_producto', coalesce((select jsonb_agg(x order by (x->>'cantidad')::int desc, x->>'nombre') from (
          select jsonb_build_object('nombre', p.name, 'cantidad', sum((i->>'quantity')::int),
                 'monto', sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, p.price))) x
            from s, jsonb_array_elements(s.items) i join bar_products p on p.id = (i->>'product_id')::uuid
           group by i->>'product_id', p.name) q), '[]'::jsonb),
      'por_hora', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, 'hora') b, sum(total) m, count(*) c from s group by 1) x), '[]'::jsonb)
    ) into v_block;
    v_out := v_out || jsonb_build_object('barra', v_block);
  end if;

  return v_out;
end $$;
revoke all on function public.guest_view(uuid) from public, anon;
grant execute on function public.guest_view(uuid) to authenticated;

-- Compradores (compras pagadas de esta fecha), con buscador por nombre, DNI o mail y paginado.
create or replace function public.guest_buyers(p_event uuid, p_q text default '', p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_scopes text[] := private.guest_scopes(p_event);
  v_q text := lower(btrim(coalesce(p_q, '')));
  v_like text;
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  if auth.uid() is null or v_scopes is null or not ('compradores' = any(v_scopes)) then
    raise exception 'No tenés acceso a los compradores de esta fecha.' using errcode = '42501';
  end if;
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  with o as (
    select o.id, o.short_code, o.buyer_name, o.buyer_dni, o.buyer_email, pr.phone, coalesce(o.paid_at, o.created_at) as at
      from orders o left join profiles pr on pr.id = o.buyer_id
     where o.event_id = p_event and o.status = 'pagada'
       and (v_q = '' or lower(o.buyer_name) like v_like or o.buyer_dni like v_like or lower(o.buyer_email) like v_like
            or lower(coalesce(o.short_code, '')) like v_like)
  ), page as (select * from o order by at desc, id limit v_limit offset v_offset)
  select jsonb_build_object(
    'total', (select count(*) from o),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'code', p.short_code, 'name', p.buyer_name, 'dni', p.buyer_dni, 'email', p.buyer_email, 'phone', p.phone, 'at', p.at,
        'entradas', (select coalesce(sum(i.quantity), 0) from order_items i where i.order_id = p.id),
        'tipos', (select coalesce(string_agg(distinct t.name, ', '), '') from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = p.id))
      order by p.at desc, p.id) from page p), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;
revoke all on function public.guest_buyers(uuid, text, int, int) from public, anon;
grant execute on function public.guest_buyers(uuid, text, int, int) to authenticated;

-- 5. Volver a dar acceso a un invitado arranca con todo apagado (revisión de seguridad: no recupera lo de antes).
create or replace function private.guest_reset_scopes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'invitado' and new.active and (tg_op = 'INSERT' or not old.active) then
    update guest_access set scopes = '{}', updated_at = now(), updated_by = auth.uid()
     where event_id = new.event_id and user_id = new.user_id and scopes <> '{}';
  end if;
  return new;
end $$;
revoke all on function private.guest_reset_scopes() from public, anon, authenticated;
create or replace trigger event_roles_guest_reset after insert or update of active on public.event_roles
  for each row execute function private.guest_reset_scopes();
