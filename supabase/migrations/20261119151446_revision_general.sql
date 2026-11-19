-- APLICADA en Supabase (versión 20261119151446).
-- Revisión general (19/11/2026), arreglos de la base:
-- 1) Crear una fecha no reparte a las otras fechas lo copiado (podía reactivar públicas dadas de baja o volver atrás códigos
--    cuando la fecha de origen ya terminó y quedó desactualizada), y el equipo de la fecha nueva sale del vigente (fechas abiertas).
-- 2) Las tandas con apertura o cierre programados se corren a la fecha nueva (antes quedaban con las horas de la vieja).
-- 3) La conciliación de transferencias y barra prefiere los pagos de su propia fiesta.
-- Solo reemplaza funciones; no toca datos.

create or replace function public.owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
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
             - 'bar_enabled' - 'door_enabled')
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
      insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false))).*;
      for b in select * from batches where ticket_type_id = t.id loop
        m_batch := m_batch || jsonb_build_object(b.id, gen_random_uuid());
        insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0,
          -- Las tandas con apertura o cierre programados se corren a la fecha nueva (mismo tiempo antes de la fiesta).
          'opens_at', b.opens_at + (v_starts - v_src.starts_at), 'closes_at', b.closes_at + (v_starts - v_src.starts_at)))).*;
      end loop;
    end loop;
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
       where r.event_id = p_from and r.active and r.role <> 'cliente'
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
       where e.id in (select private.open_events()) and e.id <> v_ev and r.role <> 'cliente'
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
       where i.event_id = p_from and i.accepted_at is null and i.revoked_at is null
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
  return v_ev;
end $$;
revoke all on function public.owner_create_event(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.owner_create_event(uuid, jsonb, jsonb) to authenticated;

create or replace function private.share_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('mc.copiando_fecha', true), '') = '1' then return new; end if;
  if pg_trigger_depth() > 1 or new.role = 'cliente' or private.is_sandbox(new.event_id) then return new; end if;
  if new.event_id not in (select private.open_events()) then return new; end if;
  insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
    select new.user_id, e, new.role, new.parent_id, new.active, new.bar_lead from private.open_events() e where e <> new.event_id
  on conflict (user_id, event_id, role) do update
    set parent_id = excluded.parent_id, active = excluded.active, bar_lead = excluded.bar_lead
    where (event_roles.parent_id, event_roles.active, event_roles.bar_lead) is distinct from (excluded.parent_id, excluded.active, excluded.bar_lead);
  return new;
end $$;
revoke all on function private.share_role() from public, anon, authenticated;

create or replace function private.share_promoter() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('mc.copiando_fecha', true), '') = '1' then return new; end if;
  if pg_trigger_depth() > 1 or private.is_sandbox(new.event_id) then return new; end if;
  if new.event_id not in (select private.open_events()) then return new; end if;
  -- Si en otra fecha el código o el link ya los usa otra persona, esa fecha queda como estaba.
  insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
    select new.user_id, e, new.code, new.slug, new.guest_quota, new.cash_limit, new.can_sell from private.open_events() e
     where e <> new.event_id
       and not exists (select 1 from promoters x where x.event_id = e and x.user_id <> new.user_id and (x.code = new.code or x.slug = new.slug))
  on conflict (user_id, event_id) do update
    set code = excluded.code, slug = excluded.slug, guest_quota = excluded.guest_quota, cash_limit = excluded.cash_limit, can_sell = excluded.can_sell
    where (promoters.code, promoters.slug, promoters.guest_quota, promoters.cash_limit, promoters.can_sell)
      is distinct from (excluded.code, excluded.slug, excluded.guest_quota, excluded.cash_limit, excluded.can_sell);
  return new;
end $$;
revoke all on function private.share_promoter() from public, anon, authenticated;

create or replace function private.reconcile_event(p_event uuid, p_since timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_grace interval := interval '20 minutes';
  v_matched int := 0; v_errors int := 0;
  r record; p mp_payments;
  v_note text; v_status text; v_prev text; v_hit boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('recon:transferencias', 0));
  perform pg_advisory_xact_lock(hashtextextended('recon:' || p_event::text, 0));

  for r in select o.id, o.total, o.status, o.mp_payment_id, coalesce(o.paid_at, o.created_at) as t from orders o
    where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'mp' and o.status in ('pagada', 'reembolsada') and o.mp_payment_id is not null
      and coalesce(o.paid_at, o.created_at) >= p_since
      and not exists (select 1 from recon_items ri where ri.kind = 'orden' and ri.ref_id = o.id and ri.status = 'manual')
  loop
    select * into p from mp_payments where id = r.mp_payment_id;
    v_hit := found;
    select status into v_prev from recon_items where kind = 'orden' and ref_id = r.id;
    v_status := null; v_note := null;
    if v_hit then
      if p.status = 'approved' and r.status = 'pagada' and round(p.amount) = r.total then v_status := 'conciliada';
      elsif p.status in ('refunded', 'charged_back') and r.status = 'reembolsada' then v_status := 'conciliada';
      elsif p.status = 'approved' and round(p.amount) <> r.total then v_status := 'error'; v_note := format('Mercado Pago cobró %s y la compra es de %s.', round(p.amount), r.total);
      elsif p.status in ('refunded', 'charged_back') then v_status := 'error'; v_note := case when p.status = 'charged_back' then 'Contracargo en Mercado Pago: las entradas siguen válidas.' else 'Devuelto en Mercado Pago: las entradas siguen válidas.' end;
      elsif p.status <> 'approved' then v_status := 'error'; v_note := format('Mercado Pago lo tiene como "%s".', p.status);
      end if;
    elsif r.t < now() - v_grace then
      v_status := 'error'; v_note := 'No encontramos este pago en Mercado Pago.';
    end if;
    if v_status = 'conciliada' then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
        values ('orden', r.id, p_event, 'conciliada', p.id, 'auto', null, now(), now())
        on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto', note = null, checked_at = now(), matched_at = now();
      if v_prev is distinct from 'conciliada' then v_matched := v_matched + 1; end if;
    elsif v_status = 'error' then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at)
        values ('orden', r.id, p_event, 'error', null, 'auto', v_note, now())
        on conflict (kind, ref_id) do update set status = 'error', payment_id = null, note = excluded.note, checked_at = now();
      if v_prev is distinct from 'error' then v_errors := v_errors + 1; end if;
    end if;
  end loop;

  for r in
    select * from (
      select 'barra'::text as kind, s.id as ref_id, s.paid_extra as amount, s.at as t from bar_sales s
       where s.event_id = p_event and s.extra_method = 'qr_mp' and s.paid_extra > 0 and s.voided_at is null and s.at >= p_since
      union all
      select 'orden', o.id, o.total, coalesce(o.paid_at, o.transfer_reported_at, o.created_at) from orders o
       where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pagada' and coalesce(o.paid_at, o.transfer_reported_at, o.created_at) >= p_since
    ) x
    where not exists (select 1 from recon_items ri where ri.kind = x.kind and ri.ref_id = x.ref_id and ri.status in ('conciliada', 'manual'))
    order by t
  loop
    select m.* into p from mp_payments m
     where not private.is_sandbox(m.event_id) and m.status = 'approved' and round(m.amount) = r.amount and m.ignored_at is null
       and coalesce(m.date_approved, m.date_created) between r.t - interval '30 minutes' and r.t + interval '45 minutes'
       and not exists (select 1 from orders o where o.id::text = m.external_reference)
       and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
     -- Primero los pagos que ya están en esta fiesta: un pago de otra fecha solo si no hay uno propio.
     order by (m.event_id = p_event) desc, abs(extract(epoch from coalesce(m.date_approved, m.date_created) - r.t)) limit 1;
    v_hit := found;
    select status into v_prev from recon_items where kind = r.kind and ref_id = r.ref_id;
    if v_hit then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
        values (r.kind, r.ref_id, p_event, 'conciliada', p.id, 'auto', null, now(), now())
        on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto', note = null, checked_at = now(), matched_at = now();
      v_matched := v_matched + 1;
    elsif r.t < now() - v_grace then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at)
        values (r.kind, r.ref_id, p_event, 'error', null, 'auto', 'No encontramos un pago de ese monto en Mercado Pago. Puede que la plata todavía no haya llegado o que se haya cargado mal.', now())
        on conflict (kind, ref_id) do update set status = 'error', payment_id = null, note = excluded.note, checked_at = now();
      if v_prev is distinct from 'error' then v_errors := v_errors + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('conciliadas', v_matched, 'errores', v_errors);
end $$;
revoke all on function private.reconcile_event(uuid, timestamptz) from public, anon, authenticated;
