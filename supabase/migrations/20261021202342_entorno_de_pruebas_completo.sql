-- APLICADA en Supabase (versión 20261021202342).
-- Entorno de pruebas completo: la fiesta de prueba también copia códigos de descuento, comisiones generales,
-- objetivos de públicas, regalos (con links nuevos sin usar) y personas bloqueadas, y suma ejemplos para probar:
-- códigos de descuento, un regalo de cada tipo y un DNI bloqueado. Las públicas y comisiones de cada persona
-- real no se copian (en la prueba se crean usuarios de prueba). Sin borrados.

create or replace function public.sandbox_reset(p_from uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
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
    insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false))).*;
    for b in select * from batches where ticket_type_id = t.id loop
      m_batch := m_batch || jsonb_build_object(b.id, gen_random_uuid());
      insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0))).*;
    end loop;
  end loop;
  for p in select * from bar_products where event_id = p_from loop
    m_prod := m_prod || jsonb_build_object(p.id, gen_random_uuid());
    insert into bar_products select (jsonb_populate_record(null::bar_products, to_jsonb(p) || jsonb_build_object('id', m_prod->>p.id::text, 'event_id', v_ev))).*;
  end loop;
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
end $$;
revoke all on function public.sandbox_reset(uuid) from public, anon;
grant execute on function public.sandbox_reset(uuid) to authenticated;

-- El panel de pruebas también muestra los códigos de descuento y los regalos con sus links libres.
create or replace function public.sandbox_overview(p_event uuid) returns jsonb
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
      from orders o where o.event_id = p_event and o.status = 'pendiente'), '[]'::jsonb),
    'cupones', coalesce((select jsonb_agg(jsonb_build_object('codigo', c.code, 'tipo', c.kind, 'valor', c.value, 'usos', c.uses, 'maximo', c.max_uses, 'activo', c.active) order by c.code)
      from coupons c where c.event_id = p_event), '[]'::jsonb),
    'regalos', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'titulo', b.title, 'tipo', b.kind,
        'libres', coalesce((select jsonb_agg(l.token order by l.created_at) from benefit_links l where l.benefit_id = b.id and not l.revoked and l.claimed_by is null), '[]'::jsonb)) order by b.created_at)
      from benefits b where b.event_id = p_event), '[]'::jsonb),
    'bloqueados', coalesce((select jsonb_agg(jsonb_build_object('dni', x.dni, 'nombre', x.name) order by x.name) from blacklist x where x.event_id = p_event), '[]'::jsonb));
end $$;
revoke all on function public.sandbox_overview(uuid) from public, anon;
grant execute on function public.sandbox_overview(uuid) to authenticated;
