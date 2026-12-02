-- APLICADA en Supabase (versión 20261021200321).
-- Entorno de pruebas: una "fiesta de prueba" aparte dentro del mismo sistema, para tocar todo sin miedo.
--
-- Es otro evento marcado como prueba (events.is_sandbox), con el catálogo y la carta copiados de la fiesta real.
-- Lo que pasa adentro no se mezcla con la fiesta real:
--  · los mails no salen (quedan anotados como "omitidos" para verlos en el panel);
--  · nada se concilia contra Mercado Pago real;
--  · Mercado Pago se simula (aprobado / rechazado) y se puede dar por pagada cualquier compra pendiente;
--  · un QR de prueba no pasa en la puerta ni en la barra reales, y un QR real no pasa en la prueba
--    (el navegador en modo prueba manda el encabezado x-mc-evento con la fiesta en la que está).
-- Reiniciar no borra nada: cierra la fiesta de prueba anterior y abre una nueva, limpia.

alter table public.events add column is_sandbox boolean not null default false;
alter table public.events add column sandbox_closed_at timestamptz;

create function private.is_sandbox(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_sandbox from events where id = p_event), false)
$$;

-- Fiesta en la que está el navegador (modo prueba). Sin encabezado: la real.
create function private.client_event() returns uuid
language plpgsql stable as $$
begin
  return nullif(current_setting('request.headers', true), '')::json->>'x-mc-evento';
exception when others then return null;
end $$;

-- ¿Esta entrada es de otra fiesta que la del navegador? (prueba en la real, o real en la prueba)
create function private.other_party(p_ticket uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_ev uuid; v_client uuid := private.client_event();
begin
  if p_ticket is null then return false; end if;
  select event_id into v_ev from tickets where id = p_ticket;
  if v_ev is null then return false; end if;
  if v_client is not null then return v_client <> v_ev; end if;
  return private.is_sandbox(v_ev);
end $$;
revoke all on function private.is_sandbox(uuid), private.client_event(), private.other_party(uuid) from public, anon, authenticated;

-- ─── Puerta y barra: un QR de otra fiesta no pasa ───────────────────────────
create or replace function public.pass_check(p_token text, p_gate text, p_device text, p_count int default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_id uuid := (private.qr_verify(p_token)->>'id')::uuid;
begin
  if private.other_party(v_id) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta');
    perform private.log_scan('puerta', 'ingreso', v_id, v, p_gate, p_device, now(), p_token);
    return v;
  end if;
  v := private.pass_check_core(p_token, p_gate, p_device, p_count);
  v_id := coalesce((v->>'pass_id')::uuid, v_id);
  perform private.log_scan('puerta', case when (v->>'group')::boolean and (v->>'pending')::boolean then 'grupo' when (v->>'group')::boolean then 'grupo_ingreso' else 'ingreso' end,
    v_id, v, p_gate, p_device, now(), p_token);
  return v;
end $$;

create or replace function public.pass_admit(p_pass uuid, p_count int, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb;
begin
  if private.other_party(p_pass) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta');
  else
    v := private.pass_admit_core(p_pass, p_count, p_gate, p_device);
  end if;
  perform private.log_scan('puerta', 'grupo_ingreso', p_pass, v, p_gate, p_device);
  return v;
end $$;

create or replace function public.door_admit(p_ticket uuid, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb;
begin
  if private.other_party(p_ticket) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta');
  else
    v := private.door_admit_core(p_ticket, p_gate, p_device);
  end if;
  perform private.log_scan('puerta', 'manual', p_ticket, v, p_gate, p_device);
  return v;
end $$;

create or replace function public.door_sync(p_items jsonb, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_item jsonb; v_id uuid; v_at timestamptz; v_conf jsonb; v_keep jsonb := '[]'; v_other jsonb := '[]';
begin
  -- Los ingresos de otra fiesta se rechazan; el resto sigue como siempre.
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    begin v_id := (v_item->>'ticket_id')::uuid; exception when others then v_id := null; end;
    if v_id is not null and private.other_party(v_id) then v_other := v_other || jsonb_build_array(jsonb_build_object('ticket_id', v_id, 'reason', 'otra_fiesta'));
    else v_keep := v_keep || jsonb_build_array(v_item); end if;
  end loop;
  v := private.door_sync_core(v_keep, p_gate, p_device);
  if jsonb_array_length(v_other) > 0 then v := v || jsonb_build_object('conflicts', coalesce(v->'conflicts', '[]') || v_other); end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    begin v_id := (v_item->>'ticket_id')::uuid; v_at := (v_item->>'at')::timestamptz; exception when others then continue; end;
    -- Un reintento del mismo lote no se anota dos veces.
    continue when exists (select 1 from qr_scans where ticket_id = v_id and action = 'sin_senal' and at = v_at);
    select c into v_conf from jsonb_array_elements(coalesce(v->'conflicts', '[]')) c where c->>'ticket_id' = v_id::text limit 1;
    perform private.log_scan('puerta', 'sin_senal', v_id,
      case when v_conf is null then '{"ok":true}'::jsonb else jsonb_build_object('ok', false, 'reason', v_conf->>'reason', 'name', v_conf->>'name') end,
      p_gate, p_device, v_at);
    v_conf := null;
  end loop;
  return v;
end $$;

create or replace function public.bar_lookup_v2(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_id uuid := (private.qr_verify(p_token)->>'id')::uuid;
begin
  if private.other_party(v_id) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta');
  else
    v := private.bar_lookup_v2_core(p_token);
    v_id := coalesce((v->>'ticket_id')::uuid, v_id);
  end if;
  perform private.log_scan('barra', 'consulta', v_id, v, null, null, now(), p_token);
  return v;
end $$;

-- ─── Mails: en la prueba no salen ───────────────────────────────────────────
create function private.sandbox_mail_hold() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if private.is_sandbox(new.event_id) then
    new.status := 'omitido';
    new.last_error := 'Fiesta de prueba: el mail no se manda.';
  end if;
  return new;
end $$;
revoke all on function private.sandbox_mail_hold() from public, anon, authenticated;
create trigger mail_outbox_sandbox before insert on public.mail_outbox for each row execute function private.sandbox_mail_hold();

-- ─── Mercado Pago real: nunca en la prueba ──────────────────────────────────
create function private.sandbox_no_mp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if private.is_sandbox(new.event_id) then raise exception 'En la fiesta de prueba no se usan pagos reales de Mercado Pago.' using errcode = '22023'; end if;
  return new;
end $$;
revoke all on function private.sandbox_no_mp() from public, anon, authenticated;
create trigger mp_payments_sandbox before insert on public.mp_payments for each row execute function private.sandbox_no_mp();

create or replace function public.recon_worker_events() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(e.id), '[]'::jsonb) from events e
   where not e.is_sandbox
     and (e.status in ('en_venta', 'agotado', 'pausada')
          or exists (select 1 from orders o where o.event_id = e.id and o.created_at > now() - interval '7 days')
          or exists (select 1 from bar_sales s where s.event_id = e.id and s.at > now() - interval '7 days'))
$$;

-- ─── Abrir, reiniciar y entrar a la fiesta de prueba ────────────────────────
-- Usuarios de prueba creados con un botón (ya validados). La contraseña es de prueba y se muestra en el panel.
create table public.sandbox_accounts (
  user_id uuid primary key,
  event_id uuid not null references public.events(id),
  email text not null,
  password text not null,
  name text not null,
  role text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.sandbox_accounts enable row level security;
revoke all on public.sandbox_accounts from anon, authenticated;

-- La fiesta de prueba abierta (la que usa /prueba). Pública: no tiene nada de la fiesta real.
create function public.sandbox_current() returns uuid
language sql stable security definer set search_path = public as $$
  select id from events where is_sandbox and sandbox_closed_at is null order by created_at desc limit 1
$$;
grant execute on function public.sandbox_current() to anon, authenticated;

-- Crear o reiniciar: copia la fiesta real (datos, catálogo con cupos en cero y la carta) en una fiesta de prueba nueva.
create function public.sandbox_reset(p_from uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_src events; v_ev uuid := gen_random_uuid(); t ticket_types; v_new uuid;
begin
  if auth.uid() is null or not private.is_owner(p_from) then raise exception 'Solo un dueño puede armar la fiesta de prueba.' using errcode = '42501'; end if;
  select * into v_src from events where id = p_from;
  if v_src.is_sandbox then raise exception 'Reiniciala desde la fiesta real.' using errcode = '22023'; end if;
  update events set sandbox_closed_at = now() where is_sandbox and sandbox_closed_at is null;
  insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings, is_sandbox)
  values (v_ev, 'PRUEBA · ' || v_src.name, v_src.starts_at, v_src.venue, v_src.address, v_src.capacity, v_src.doors_open, v_src.min_age, 'en_venta',
          coalesce(v_src.settings, '{}'::jsonb) - 'site_gate_enabled' - 'site_gate_until' - 'sale_opens_at' - 'archived_types', true);
  for t in select * from ticket_types where event_id = p_from and archived_at is null order by sort_order loop
    v_new := gen_random_uuid();
    insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false))).*;
    insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', gen_random_uuid(), 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0))).*
      from batches b where b.ticket_type_id = t.id;
  end loop;
  insert into bar_products select (jsonb_populate_record(null::bar_products, to_jsonb(p) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev))).*
    from bar_products p where p.event_id = p_from;
  insert into event_roles (user_id, event_id, role, active)
    select distinct r.user_id, v_ev, 'owner'::app_role, true from event_roles r where r.event_id = p_from and r.role = 'owner' and r.active;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_from, auth.uid(), 'prueba.reiniciar', 'events', v_ev::text, jsonb_build_object('fiesta_de_prueba', v_ev));
  return v_ev;
end $$;
revoke all on function public.sandbox_reset(uuid) from public, anon;
grant execute on function public.sandbox_reset(uuid) to authenticated;

-- Lo que el dueño ve en el panel de pruebas: usuarios, mails que no salieron y compras pendientes.
create function public.sandbox_overview(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) or not private.is_sandbox(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'usuarios', coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'email', a.email, 'password', a.password, 'nombre', a.name, 'rol', a.role, 'creado', a.created_at) order by a.created_at desc)
      from sandbox_accounts a where a.event_id = p_event), '[]'::jsonb),
    'mails', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'tipo', m.kind, 'para', m.to_email, 'hora', m.created_at, 'orden', m.order_id) order by m.created_at desc)
      from (select * from mail_outbox where event_id = p_event order by created_at desc limit 100) m), '[]'::jsonb),
    'pendientes', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'codigo', o.short_code, 'comprador', o.buyer_name, 'medio', o.pay_method, 'total', o.total, 'hora', o.created_at,
        'transferencia_avisada', o.transfer_reported_at is not null) order by o.created_at desc)
      from orders o where o.event_id = p_event and o.status = 'pendiente'), '[]'::jsonb));
end $$;
revoke all on function public.sandbox_overview(uuid) from public, anon;
grant execute on function public.sandbox_overview(uuid) to authenticated;

-- Simular a Mercado Pago (aprobado o rechazado): el mismo camino que el aviso real. Lo puede usar el comprador o un dueño.
create function public.sandbox_simulate_payment(p_order uuid, p_approved boolean) returns text
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order;
  if not found or not private.is_sandbox(o.event_id) then raise exception 'Solo se simulan pagos de la fiesta de prueba.' using errcode = '42501'; end if;
  if auth.uid() is null or (o.buyer_id is distinct from auth.uid() and not private.is_owner(o.event_id)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return confirm_mp_payment(p_order, 'PRUEBA-' || left(replace(gen_random_uuid()::text, '-', ''), 10), case when p_approved then 'approved' else 'rejected' end, o.total, 'ARS');
end $$;
revoke all on function public.sandbox_simulate_payment(uuid, boolean) from public, anon;
grant execute on function public.sandbox_simulate_payment(uuid, boolean) to authenticated;

-- Dar por pagada una compra pendiente sin chequear nada (Mercado Pago o transferencia). Solo dueños, solo en la prueba.
create function public.sandbox_mark_paid(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order;
  if not found or not private.is_sandbox(o.event_id) then raise exception 'Solo en la fiesta de prueba.' using errcode = '42501'; end if;
  if auth.uid() is null or not private.is_owner(o.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if o.status <> 'pendiente' then raise exception 'Esa compra no está pendiente.' using errcode = '22023'; end if;
  perform confirm_payment(p_order, 'PRUEBA-' || left(replace(gen_random_uuid()::text, '-', ''), 10), true);
end $$;
revoke all on function public.sandbox_mark_paid(uuid) from public, anon;
grant execute on function public.sandbox_mark_paid(uuid) to authenticated;

-- Anotar un usuario de prueba recién creado (lo llama la función entorno-prueba con la clave de servicio).
create function public.sandbox_register_account(p_event uuid, p_user uuid, p_email text, p_password text, p_name text, p_role text, p_dni text, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.is_sandbox(p_event) then raise exception 'Solo en la fiesta de prueba.' using errcode = '42501'; end if;
  if p_role not in ('cliente', 'puerta', 'barra', 'rrpp', 'organizador', 'owner') then raise exception 'Rol inválido.' using errcode = '22023'; end if;
  insert into sandbox_accounts (user_id, event_id, email, password, name, role, created_by) values (p_user, p_event, p_email, p_password, p_name, p_role, p_actor);
  update profiles set name = p_name, dni = p_dni where id = p_user;
  if p_role <> 'cliente' then
    insert into event_roles (user_id, event_id, role, active) values (p_user, p_event, p_role::app_role, true)
      on conflict (user_id, event_id, role) do update set active = true;
  end if;
  if p_role = 'rrpp' then
    insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
    values (p_user, p_event, upper(left(replace(p_user::text, '-', ''), 6)), 'prueba-' || left(replace(p_user::text, '-', ''), 6), 0, 0, true)
    on conflict do nothing;
  end if;
end $$;
revoke all on function public.sandbox_register_account(uuid, uuid, text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.sandbox_register_account(uuid, uuid, text, text, text, text, text, uuid) to service_role;
