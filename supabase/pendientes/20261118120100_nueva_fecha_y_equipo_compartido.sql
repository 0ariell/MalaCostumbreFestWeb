-- Varias fechas (plan docs/ai/plan-multifiesta.md), parte 2.
-- 1) owner_create_event: un dueño crea una fecha nueva copiando lo que elija de otra (entradas y precios, carta,
--    equipo y públicas, comisiones y objetivos, bloqueados). Nace en borrador: no se ve en la web hasta abrir la venta.
-- 2) Equipo compartido: las públicas y el equipo son de Mala Costumbre, no de una fecha. Lo que se cambia en una
--    fecha (alta, baja, código, link, organizador, encargado de barra) se copia a las demás fechas que no terminaron.
-- 3) my_events: las fechas a las que entra cada persona, con lo justo para la pantalla "¿Qué fecha?".
-- 4) Portadas: carpeta pública "portadas" para la imagen de cada fecha; suben solo dueños.
-- Solo agrega; no cambia ni borra datos existentes.

-- ¿Es dueño de alguna fecha real? (para subir portadas y crear fechas)
create or replace function private.is_any_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from event_roles r join events e on e.id = r.event_id
                  where r.user_id = auth.uid() and r.role = 'owner' and r.active and not e.is_sandbox)
$$;
revoke all on function private.is_any_owner() from public, anon;
grant execute on function private.is_any_owner() to authenticated;

-- Fechas reales que todavía no terminaron (reciben los cambios del equipo).
create or replace function private.open_events() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from events where not is_sandbox and status <> 'finalizado' and starts_at > now() - interval '18 hours'
$$;
revoke all on function private.open_events() from public, anon, authenticated;

-- ─── 1. Crear una fecha ──────────────────────────────────────────────────────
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
begin
  if auth.uid() is null or not private.is_owner(p_from) then raise exception 'Solo un dueño puede crear una fecha.' using errcode = '42501'; end if;
  select * into v_src from events where id = p_from;
  if v_src.is_sandbox then raise exception 'Creala desde una fecha real, no desde la prueba.' using errcode = '22023'; end if;
  begin v_starts := (p_data->>'starts_at')::timestamptz; exception when others then v_starts := null; end;
  if v_starts is null then raise exception 'Falta el día y la hora.' using errcode = '22023'; end if;
  if v_starts < now() then raise exception 'La fecha ya pasó.' using errcode = '22023'; end if;
  if v_cover is not null and v_cover !~ '^https://' then raise exception 'La imagen de portada no es válida.' using errcode = '22023'; end if;

  insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings)
  values (v_ev, coalesce(v_name, v_src.name), v_starts,
          coalesce(nullif(btrim(p_data->>'venue'), ''), v_src.venue),
          coalesce(nullif(btrim(p_data->>'address'), ''), v_src.address),
          coalesce(nullif(p_data->>'capacity', '')::int, v_src.capacity),
          coalesce(nullif(btrim(p_data->>'doors_open'), ''), v_src.doors_open),
          coalesce(nullif(p_data->>'min_age', '')::int, v_src.min_age),
          'borrador',
          (coalesce(v_src.settings, '{}'::jsonb) - 'site_gate_enabled' - 'site_gate_until' - 'sale_opens_at' - 'archived_types' - 'cover')
            || case when v_cover is null then '{}'::jsonb else jsonb_build_object('cover', v_cover) end);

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
        insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0))).*;
      end loop;
    end loop;
  end if;

  if c_bar then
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

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_ev, auth.uid(), 'evento.creado', 'events', v_ev::text,
          jsonb_build_object('desde', p_from, 'copia', p_copy, 'nombre', coalesce(v_name, v_src.name), 'fecha', v_starts));
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_from, auth.uid(), 'evento.creado', 'events', v_ev::text, jsonb_build_object('fecha_nueva', v_ev, 'fecha', v_starts));
  return v_ev;
end $$;
revoke all on function public.owner_create_event(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.owner_create_event(uuid, jsonb, jsonb) to authenticated;

-- ─── 2. Equipo compartido entre fechas ───────────────────────────────────────
-- Copia el cambio a las otras fechas abiertas. pg_trigger_depth() > 1: la copia no vuelve a copiarse.
create or replace function private.share_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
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
drop trigger if exists event_roles_share on public.event_roles;
create trigger event_roles_share after insert or update of active, parent_id, bar_lead on public.event_roles
  for each row execute function private.share_role();

create or replace function private.share_promoter() returns trigger
language plpgsql security definer set search_path = public as $$
begin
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
drop trigger if exists promoters_share on public.promoters;
create trigger promoters_share after insert or update of code, slug, guest_quota, cash_limit, can_sell on public.promoters
  for each row execute function private.share_promoter();

-- ─── 3. Mis fechas ───────────────────────────────────────────────────────────
-- Las fechas reales donde la persona tiene un acceso del equipo. Los números de venta solo para dueños y organizadores.
create or replace function public.my_events() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'starts_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue, 'status', e.status,
      'cover', e.settings->>'cover', 'capacity', e.capacity,
      'roles', (select jsonb_agg(distinct r.role) from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active),
      'sold', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end,
      'quota', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end
    ) x
    from events e
   where not e.is_sandbox
     and exists (select 1 from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active and r.role <> 'cliente')
  ) s
$$;
revoke all on function public.my_events() from public, anon;
grant execute on function public.my_events() to authenticated;

-- ─── 4. Portadas ─────────────────────────────────────────────────────────────
-- Solo si existe Storage (en la base de pruebas local no está).
do $do$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('portadas', 'portadas', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;
  execute $p$create policy portadas_owner_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'portadas' and private.is_any_owner())$p$;
  execute $p$create policy portadas_owner_update on storage.objects for update to authenticated
    using (bucket_id = 'portadas' and private.is_any_owner()) with check (bucket_id = 'portadas' and private.is_any_owner())$p$;
end $do$;
