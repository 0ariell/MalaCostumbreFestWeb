-- Borrar una fecha terminada aunque tenga ventas (pedido del dueño 24/11 y 05/12; decisión 013).
-- "Borrar con ventas" = la fecha desaparece del panel y de la web para todo el equipo, pero las compras, pagos,
-- entradas y la barra quedan guardados (hay obligación de conservar los registros de cobros) y se puede deshacer.
--   · Solo un dueño, solo una fecha que ya terminó, escribiendo el nombre y confirmando que ya devolvió lo que había
--     que devolver. Se niega si queda plata en el aire: compras pendientes, arrepentimientos sin resolver, pagos de
--     Mercado Pago sin unir a una compra o cajas de barra abiertas.
--   · Cómo: se apagan los roles del equipo en esa fecha y las invitaciones pendientes, pasa a "terminada" y se oculta de
--     la web (todo se guarda para restaurarlo). Deja de contar como fecha abierta (no se le copia equipo ni públicas).
--     Sin rol activo nadie la ve en el panel ni la abre (todas las funciones exigen rol). Los compradores siguen
--     viendo sus compras en Mi cuenta (son sus comprobantes).
--   · La fecha sin ventas se sigue borrando de verdad con owner_delete_event (sin cambios).
-- Volver atrás: restaurar las fechas borradas (owner_restore_event), luego
--   drop function public.owner_retire_event, public.owner_retired_events, public.owner_restore_event,
--     private.event_retire_block, private.is_retired; drop table private.retired_events;
--   my_events, event_delete_block, open_events, trg_keep_one_owner y owner_delete_event como en 00000000000000_baseline.sql.
-- Alarmas y respaldo diario siguen incluyendo las fechas borradas (un contracargo después del borrado tiene que avisar).

create table private.retired_events (
  event_id uuid primary key references public.events(id),
  retired_at timestamptz not null default now(),
  retired_by uuid,
  roles jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb
);
revoke all on private.retired_events from public, anon, authenticated;

create function private.is_retired(p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.retired_events where event_id = p_event)
$$;
revoke all on function private.is_retired(uuid) from public, anon, authenticated;

-- Qué impide borrar una fecha con ventas (null = se puede). Mensajes para el dueño.
create function private.event_retire_block(p_event uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_ev events; n bigint;
begin
  select * into v_ev from events where id = p_event;
  if not found then return 'Esa fecha ya no existe. Recargá la página.'; end if;
  if v_ev.is_sandbox then return 'Es la fiesta de prueba: se maneja desde Entorno de pruebas.'; end if;
  if private.is_retired(p_event) then return 'Ya está borrada.'; end if;
  if not exists (select 1 from events e where not e.is_sandbox and e.id <> p_event and not private.is_retired(e.id)) then
    return 'Es la única fecha: tiene que quedar al menos una.';
  end if;
  if private.event_end(v_ev.starts_at, v_ev.ends_at) > now() and v_ev.status <> 'finalizado' then
    return 'Todavía no terminó: con ventas solo se puede borrar una fecha que ya pasó.';
  end if;
  select count(*) into n from orders where event_id = p_event and status = 'pendiente'
     and (reserved_until > now() or transfer_reported_at is not null);
  if n > 0 then return format('Tiene %s %s sin resolver (Ventas): aprobalas o rechazalas antes.', n, case when n = 1 then 'compra pendiente' else 'compras pendientes' end); end if;
  select count(*) into n from regret_requests where event_id = p_event and status = 'pendiente';
  if n > 0 then return format('Tiene %s %s sin resolver: resolvelos antes.', n, case when n = 1 then 'pedido de arrepentimiento' else 'pedidos de arrepentimiento' end); end if;
  select count(*) into n from recon_items where event_id = p_event and status = 'error';
  if n > 0 then return format('Tiene %s %s para revisar en Transacciones: resolvelos antes.', n, case when n = 1 then 'pago de Mercado Pago' else 'pagos de Mercado Pago' end); end if;
  select count(*) into n from orders where event_id = p_event and status = 'pagada'
     and contract_total is not null and contract_total > total + coalesce(balance_paid, 0);
  if n > 0 then return format('Tiene %s %s con saldo por cobrar: cobralo o anulalo antes.', n, case when n = 1 then 'seña' else 'señas' end); end if;
  select count(*) into n from bar_shifts where event_id = p_event and closed_at is null;
  if n > 0 then return format('Tiene %s %s sin cerrar (Barra): cerrala antes.', n, case when n = 1 then 'caja de barra' else 'cajas de barra' end); end if;
  select count(*) into n from bar_void_requests where event_id = p_event and status = 'pendiente';
  if n > 0 then return format('Tiene %s %s en la barra sin resolver: resolvelos antes.', n, case when n = 1 then 'pedido para deshacer una venta' else 'pedidos para deshacer ventas' end); end if;
  return null;
end $$;
revoke all on function private.event_retire_block(uuid) from public, anon, authenticated;

create function public.owner_retire_event(p_event uuid, p_confirm_name text, p_refunds_done boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev events; v_block text; v_roles jsonb; v_summary jsonb; v_invites jsonb; v_guests jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede borrar una fecha.' using errcode = '42501';
  end if;
  -- Un borrado por vez (con owner_delete_event): dos a la vez podrían dejar sin ninguna fecha.
  perform pg_advisory_xact_lock(hashtext('mc:borrar-fecha'));
  select * into v_ev from events where id = p_event for update;
  if private.norm_name(p_confirm_name) <> private.norm_name(v_ev.name) then
    raise exception 'El nombre no coincide: escribilo igual que la fecha (%).', v_ev.name using errcode = '22023';
  end if;
  if p_refunds_done is not true then
    raise exception 'Confirmá que ya devolviste todo lo que había que devolver.' using errcode = '22023';
  end if;
  v_block := private.event_retire_block(p_event);
  if v_block is not null then raise exception '%', v_block using errcode = '22023'; end if;

  v_summary := jsonb_build_object(
    'compras_pagadas', (select count(*) from orders where event_id = p_event and status = 'pagada'),
    'cobrado', (select coalesce(sum(total + coalesce(balance_paid, 0)), 0) from orders where event_id = p_event and status = 'pagada'),
    'entradas', (select count(*) from tickets where event_id = p_event),
    'ventas_barra', (select count(*) from bar_sales where event_id = p_event));
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'role', role)), '[]'::jsonb) into v_roles
    from event_roles where event_id = p_event and active and role <> 'cliente';
  select coalesce(jsonb_agg(id), '[]'::jsonb) into v_invites
    from event_invitations where event_id = p_event and accepted_at is null and revoked_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'scopes', scopes, 'details', details)), '[]'::jsonb) into v_guests
    from guest_access where event_id = p_event;
  -- Lo que se repone al restaurar: estado, si estaba oculta en la web, invitaciones y permisos de los invitados.
  v_summary := v_summary || jsonb_build_object('antes', jsonb_build_object(
    'status', v_ev.status, 'web_hidden', coalesce(v_ev.settings->'web_hidden', 'false'::jsonb),
    'invitaciones', v_invites, 'invitados', v_guests));

  insert into private.retired_events(event_id, retired_by, roles, summary) values (p_event, auth.uid(), v_roles, v_summary);
  -- Una invitación pendiente que se acepte después devolvería el acceso: se revoca (y se repone al restaurar).
  update event_invitations set revoked_at = now()
   where id in (select (x #>> '{}')::uuid from jsonb_array_elements(v_invites) x);
  -- mc.copiando_fecha: que el cambio no se copie a las demás fechas abiertas (share_role).
  -- mc.borrando_fecha: se apagan también los dueños de ESTA fecha (trg_keep_one_owner lo permite solo así).
  perform set_config('mc.copiando_fecha', '1', true), set_config('mc.borrando_fecha', p_event::text, true);
  update event_roles set active = false, updated_at = now() where event_id = p_event and active and role <> 'cliente';
  perform set_config('mc.copiando_fecha', '', true), set_config('mc.borrando_fecha', '', true);
  update events set status = 'finalizado', settings = coalesce(settings, '{}'::jsonb) || '{"web_hidden": true}'::jsonb where id = p_event;

  perform private.audit(p_event, 'evento.borrar_con_ventas', 'events', p_event::text, jsonb_build_object(
    'nombre', v_ev.name, 'fecha', v_ev.starts_at, 'lugar', v_ev.venue, 'resumen', v_summary, 'roles', jsonb_array_length(v_roles)));
  return v_summary - 'antes';
end $$;
revoke all on function public.owner_retire_event(uuid, text, boolean) from public, anon;
grant execute on function public.owner_retire_event(uuid, text, boolean) to authenticated;

-- Las fechas borradas con ventas que este dueño puede restaurar (era dueño de la fecha al borrarla).
create function public.owner_retired_events() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue,
      'retired_at', r.retired_at, 'retired_by', (select p.name from profiles p where p.id = r.retired_by), 'summary', r.summary - 'antes'
    ) order by r.retired_at desc), '[]'::jsonb)
  from private.retired_events r join events e on e.id = r.event_id
  where auth.uid() is not null and private.is_any_owner()
    and r.roles @> jsonb_build_array(jsonb_build_object('user_id', auth.uid(), 'role', 'owner'))
$$;
revoke all on function public.owner_retired_events() from public, anon;
grant execute on function public.owner_retired_events() to authenticated;

create function public.owner_restore_event(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_r private.retired_events;
begin
  select * into v_r from private.retired_events where event_id = p_event for update;
  -- Era dueño de la fecha al borrarla y sigue siendo dueño hoy (alguien que sacaron del equipo no la recupera).
  if auth.uid() is null or v_r.event_id is null or not private.is_any_owner()
     or not v_r.roles @> jsonb_build_array(jsonb_build_object('user_id', auth.uid(), 'role', 'owner')) then
    raise exception 'Solo un dueño de esa fecha puede restaurarla.' using errcode = '42501';
  end if;
  perform set_config('mc.copiando_fecha', '1', true);
  update event_roles r set active = true, updated_at = now()
    from jsonb_to_recordset(v_r.roles) as x(user_id uuid, role app_role)
   where r.event_id = p_event and r.user_id = x.user_id and r.role = x.role;
  perform set_config('mc.copiando_fecha', '', true);
  -- Reactivar un invitado le vacía los permisos (guest_reset_scopes): se reponen los que tenía.
  update guest_access g set scopes = x.scopes, details = x.details, updated_at = now(), updated_by = auth.uid()
    from jsonb_to_recordset(coalesce(v_r.summary #> '{antes,invitados}', '[]'::jsonb)) as x(user_id uuid, scopes text[], details text[])
   where g.event_id = p_event and g.user_id = x.user_id;
  update event_invitations set revoked_at = null
   where event_id = p_event and accepted_at is null
     and id in (select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(v_r.summary #> '{antes,invitaciones}', '[]'::jsonb)) x);
  update events set status = coalesce((v_r.summary #>> '{antes,status}')::event_status, status),
         settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('web_hidden', coalesce(v_r.summary #> '{antes,web_hidden}', 'true'::jsonb))
   where id = p_event;
  delete from private.retired_events where event_id = p_event;
  perform private.audit(p_event, 'evento.restaurar', 'events', p_event::text, jsonb_build_object('roles', jsonb_array_length(v_r.roles)));
end $$;
revoke all on function public.owner_restore_event(uuid) from public, anon;
grant execute on function public.owner_restore_event(uuid) to authenticated;

-- "Tiene que quedar al menos un dueño": salvo al borrar con ventas esa misma fecha (owner_retire_event).
create or replace function private.trg_keep_one_owner() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if old.role = 'owner' and old.active and not new.active
     and coalesce(current_setting('mc.borrando_fecha', true), '') <> old.event_id::text
     and not exists (select 1 from event_roles where event_id = old.event_id and role = 'owner' and active and user_id <> old.user_id) then
    raise exception 'Tiene que quedar al menos un dueño con acceso.' using errcode = '23514';
  end if;
  return new;
end $$;

-- Las demás piezas dejan de contar una fecha borrada: "única fecha", fechas abiertas y la lista del panel.
do $d$
declare v text; w text;
begin
  v := replace(pg_get_functiondef('private.event_delete_block(uuid)'::regprocedure), chr(13), '');
  w := replace(v, 'if not exists (select 1 from events where not is_sandbox and id <> p_event) then',
                  'if not exists (select 1 from events where not is_sandbox and id <> p_event and not private.is_retired(id)) then');
  if w = v then raise exception 'event_delete_block: no se encontró el texto a cambiar'; end if;
  execute w;

  -- Una fecha borrada nunca es "abierta": no se le copia equipo ni públicas, ni se toma como base de una nueva.
  v := replace(pg_get_functiondef('private.open_events()'::regprocedure), chr(13), '');
  w := replace(v, 'select id from events where not is_sandbox and status <> ''finalizado''',
                  'select id from events where not is_sandbox and status <> ''finalizado'' and not private.is_retired(id)');
  if w = v then raise exception 'open_events: no se encontró el texto a cambiar'; end if;
  execute w;

  v := replace(pg_get_functiondef('public.owner_delete_event(uuid,text)'::regprocedure), chr(13), '');
  w := replace(v, '  select * into v_ev from events where id = p_event for update;',
                  '  perform pg_advisory_xact_lock(hashtext(''mc:borrar-fecha''));
  select * into v_ev from events where id = p_event for update;');
  if w = v then raise exception 'owner_delete_event: no se encontró el texto a cambiar'; end if;
  execute w;

  -- my_events: suma por qué no se puede borrar con ventas (para el panel) y nunca lista una fecha borrada.
  v := replace(pg_get_functiondef('public.my_events()'::regprocedure), chr(13), '');
  w := replace(v, '''delete_block'', case when d.owner then d.block end',
                  '''delete_block'', case when d.owner then d.block end,
      ''retire_block'', case when d.owner and d.block is not null then private.event_retire_block(e.id) end');
  w := replace(w, '   where not e.is_sandbox
     and exists', '   where not e.is_sandbox and not private.is_retired(e.id)
     and exists');
  if w = v or position('retire_block' in w) = 0 or position('not private.is_retired(e.id)' in w) = 0 then
    raise exception 'my_events: no se encontró el texto a cambiar';
  end if;
  execute w;
end $d$;
