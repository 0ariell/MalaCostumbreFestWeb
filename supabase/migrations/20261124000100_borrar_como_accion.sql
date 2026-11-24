-- APLICADA en Supabase (24/11/2026, desde el SQL Editor por el dueño). Borrar como acción del negocio (decisión del dueño, 23/11/2026; AGENTS.md).
-- CRUD completo y "archivar" aparte: un dueño borra desde el panel por funciones del servidor que
--   * exigen dueño de esa fecha,
--   * se niegan si hay ventas, cobros o historial de plata (el mensaje dice por qué y qué hacer: archivar, desactivar, apagar),
--   * en lo importante (fecha, tipo de entrada) piden escribir el nombre,
--   * quedan auditadas con private.audit.
-- Nunca se borran: orders, order_items, tickets, bar_sales, bar_shifts, cash_ledger, promoter_payouts, goal_awards,
-- audit_log, wallet_txns, mp_payments, qr_scans, checkins. Si existe una fila así, la función se niega.
-- Además se cierra el DELETE directo por REST de tandas, carta y tipos de entrada (solo se borra por función).
-- Los FK quedan como última defensa: si algo se escapara del chequeo, el DELETE falla y no se borra nada.

-- Nombre para comparar: sin mayúsculas ni espacios de más.
create or replace function private.norm_name(p text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'))
$$;

-- ─── Fecha ────────────────────────────────────────────────────────────────────
-- Por qué no se puede borrar una fecha (null = se puede). Lo usan owner_delete_event y my_events (el ⋯ lo muestra).
create or replace function private.event_delete_block(p_event uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_ev events; n bigint; c record;
begin
  select * into v_ev from events where id = p_event;
  if not found then return 'Esa fecha ya no existe. Recargá la página.'; end if;
  if v_ev.is_sandbox then return 'Es la fiesta de prueba: se maneja desde Entorno de pruebas.'; end if;
  if not exists (select 1 from events where not is_sandbox and id <> p_event) then
    return 'Es la única fecha: tiene que quedar al menos una.';
  end if;
  -- Lo que tiene plata o historial, en el orden en que es más probable encontrarlo.
  for c in select * from (values
      (1, 'tickets', 'entrada emitida', 'entradas emitidas'),
      (2, 'orders', 'compra', 'compras'),
      (3, 'payment_attempts', 'intento de pago', 'intentos de pago'),
      (4, 'mp_payments', 'pago de Mercado Pago', 'pagos de Mercado Pago'),
      (5, 'outside_sales', 'cobro por fuera', 'cobros por fuera'),
      (6, 'bar_sales', 'venta de barra', 'ventas de barra'),
      (7, 'bar_shifts', 'caja de barra', 'cajas de barra'),
      (8, 'bar_closings', 'cierre de barra', 'cierres de barra'),
      (9, 'bar_withdrawals', 'retiro de caja', 'retiros de caja'),
      (10, 'bar_void_requests', 'pedido para deshacer una venta', 'pedidos para deshacer ventas'),
      (11, 'bar_stock_counts', 'conteo de inventario', 'conteos de inventario'),
      (12, 'cash_ledger', 'movimiento de caja', 'movimientos de caja'),
      (13, 'wallets', 'saldo de barra', 'saldos de barra'),
      (14, 'promoter_payouts', 'pago a una pública', 'pagos a públicas'),
      (15, 'qr_scans', 'QR escaneado', 'QR escaneados'),
      (16, 'checkins', 'ingreso', 'ingresos'),
      (17, 'regret_requests', 'pedido de arrepentimiento', 'pedidos de arrepentimiento'),
      (18, 'recon_items', 'pago conciliado', 'pagos conciliados'),
      -- Mails recibidos: pueden ser comprobantes de transferencias.
      (19, 'inbound_emails', 'mail recibido', 'mails recibidos')
    ) t(ord, tbl, one, many) order by ord
  loop
    execute format('select count(*) from public.%I where event_id = $1', c.tbl) into n using p_event;
    if n > 0 then
      return format('Tiene %s %s: no se puede borrar. Cerrá la venta u ocultala de la web.', n, case when n = 1 then c.one else c.many end);
    end if;
  end loop;
  select count(*) into n from goal_awards a join promoter_goals g on g.id = a.goal_id where g.event_id = p_event;
  if n > 0 then return format('Tiene %s %s: no se puede borrar.', n, case when n = 1 then 'premio de objetivo entregado' else 'premios de objetivos entregados' end); end if;
  select count(*) into n from benefit_links l
   where l.event_id = p_event and (l.claimed_by is not null or l.claimed_at is not null or l.redeemed_at is not null or l.used_at is not null or l.order_id is not null);
  if n > 0 then return format('Tiene %s %s: no se puede borrar.', n, case when n = 1 then 'regalo ya reclamado' else 'regalos ya reclamados' end); end if;
  if exists (select 1 from promoter_payouts p join benefits b on b.id = p.benefit_id where b.event_id = p_event) then
    return 'Tiene un pago a una pública en consumo: no se puede borrar.';
  end if;
  if exists (select 1 from guest_list where event_id = p_event and checked_in_at is not null) then
    return 'Ya entró gente de la lista: no se puede borrar.';
  end if;
  if exists (select 1 from order_items i join ticket_types t on t.id = i.ticket_type_id where t.event_id = p_event)
     or exists (select 1 from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event and (b.sold > 0 or b.reserved > 0)) then
    return 'Tiene entradas vendidas o reservadas: no se puede borrar. Cerrá la venta u ocultala de la web.';
  end if;
  return null;
end $$;
revoke all on function private.event_delete_block(uuid) from public, anon, authenticated;

create or replace function public.owner_delete_event(p_event uuid, p_confirm_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ev events; v_block text; v_counts jsonb; s text := p_event::text;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede borrar una fecha.' using errcode = '42501';
  end if;
  -- Bloquea la fecha: una compra que empieza ahora espera y después falla (no puede colgarse de una fecha borrada).
  select * into v_ev from events where id = p_event for update;
  if private.norm_name(p_confirm_name) <> private.norm_name(v_ev.name) then
    raise exception 'El nombre no coincide: escribilo igual que la fecha (%).', v_ev.name using errcode = '22023';
  end if;
  v_block := private.event_delete_block(p_event);
  if v_block is not null then raise exception '%', v_block using errcode = '22023'; end if;

  v_counts := jsonb_build_object(
    'entradas', (select count(*) from ticket_types where event_id = p_event),
    'tandas', (select count(*) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'carta', (select count(*) from bar_products where event_id = p_event),
    'publicas', (select count(*) from promoters where event_id = p_event),
    'equipo', (select count(*) from event_roles where event_id = p_event),
    'invitaciones', (select count(*) from event_invitations where event_id = p_event),
    'cupones', (select count(*) from coupons where event_id = p_event),
    'beneficios', (select count(*) from benefits where event_id = p_event),
    'objetivos', (select count(*) from promoter_goals where event_id = p_event),
    'comisiones', (select count(*) from commission_rules where event_id = p_event),
    'lista', (select count(*) from guest_list where event_id = p_event),
    'bloqueados', (select count(*) from blacklist where event_id = p_event),
    'web', (select count(*) from web_content where scope = s) + (select count(*) from web_versions where scope = s));

  -- Hijos sin plata, en orden de dependencias. Lo que va por cascade (equipo, tipos→tandas, públicas, cupones,
  -- invitaciones, correos entrantes) se va solo con la fecha.
  delete from benefit_links where event_id = p_event;
  delete from benefits where event_id = p_event;
  delete from promoter_goals where event_id = p_event;
  delete from commission_rules where event_id = p_event;
  delete from guest_list where event_id = p_event;
  delete from bar_product_costs where event_id = p_event;
  delete from bar_products where event_id = p_event;
  delete from sales_links where event_id = p_event;
  delete from blacklist where event_id = p_event;
  delete from guest_access where event_id = p_event;
  delete from mail_outbox where event_id = p_event;
  delete from push_outbox where event_id = p_event;
  delete from event_reminders where event_id = p_event;
  delete from event_incidents where event_id = p_event;
  delete from recon_runs where event_id = p_event;
  delete from page_events where event_id = p_event;
  delete from sandbox_accounts where event_id = p_event;
  delete from web_content where scope = s;
  delete from web_versions where scope = s;
  delete from events where id = p_event;

  -- La fecha deja de existir: el registro queda sin fecha (event_id null) y con su id en entity_id.
  perform private.audit(null, 'evento.borrar', 'events', s, jsonb_build_object(
    'nombre', v_ev.name, 'fecha', v_ev.starts_at, 'lugar', v_ev.venue, 'estado', v_ev.status, 'borrado', v_counts));
  return v_counts;
end $$;
revoke all on function public.owner_delete_event(uuid, text) from public, anon;
grant execute on function public.owner_delete_event(uuid, text) to authenticated;

-- ─── Tipo de entrada ──────────────────────────────────────────────────────────
create or replace function public.owner_delete_ticket_type(p_type uuid, p_confirm_name text) returns void
language plpgsql security definer set search_path = public as $$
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
end $$;
revoke all on function public.owner_delete_ticket_type(uuid, text) from public, anon;
grant execute on function public.owner_delete_ticket_type(uuid, text) to authenticated;

-- ─── Tanda ────────────────────────────────────────────────────────────────────
create or replace function public.owner_delete_batch(p_batch uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_b batches; v_t ticket_types;
begin
  select * into v_b from batches where id = p_batch for update;
  select * into v_t from ticket_types where id = v_b.ticket_type_id;
  if auth.uid() is null or v_b.id is null or not private.is_owner(v_t.event_id) then
    raise exception 'Solo un dueño puede borrar una tanda.' using errcode = '42501';
  end if;
  if v_b.sold > 0 or v_b.reserved > 0
     or exists (select 1 from order_items where batch_id = p_batch) or exists (select 1 from tickets where batch_id = p_batch) then
    raise exception 'Ya tiene ventas o reservas: no se puede borrar. Para cerrarla, poné el cupo igual a lo vendido.' using errcode = '22023';
  end if;
  if exists (select 1 from benefits where batch_id = p_batch) then
    raise exception 'Hay regalos que salen de esta tanda en Beneficios: no se puede borrar.' using errcode = '22023';
  end if;
  if exists (select 1 from commission_rules where batch_id = p_batch) then
    raise exception 'Tiene una comisión propia en Públicas: no se puede borrar.' using errcode = '22023';
  end if;
  delete from batches where id = p_batch;
  perform private.audit(v_t.event_id, 'tanda.borrar', 'batches', p_batch::text,
    jsonb_build_object('nombre', v_b.name, 'entrada', v_t.name, 'precio', v_b.price, 'cupo', v_b.quota));
end $$;
revoke all on function public.owner_delete_batch(uuid) from public, anon;
grant execute on function public.owner_delete_batch(uuid) to authenticated;

-- ─── Producto o combo de la carta ─────────────────────────────────────────────
create or replace function public.owner_delete_bar_product(p_product uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_p bar_products;
begin
  select * into v_p from bar_products where id = p_product for update;
  if auth.uid() is null or v_p.id is null or not private.is_owner(v_p.event_id) then
    raise exception 'Solo un dueño puede borrar un producto de la carta.' using errcode = '42501';
  end if;
  -- bar_sales.items es jsonb (sin FK): se busca el producto en cada venta, también las anuladas (son historial).
  if exists (select 1 from bar_sales s, jsonb_array_elements(case when jsonb_typeof(s.items) = 'array' then s.items else '[]'::jsonb end) i
              where i->>'product_id' = p_product::text) then
    raise exception 'Ya se vendió en la barra: no se puede borrar. Apagá "Disponible" para sacarlo de la carta.' using errcode = '22023';
  end if;
  if exists (select 1 from benefits where product_id = p_product) then
    raise exception 'Hay regalos de este producto en Beneficios: no se puede borrar. Apagá "Disponible" para sacarlo de la carta.' using errcode = '22023';
  end if;
  if exists (select 1 from bar_stock_counts where product_id = p_product) then
    raise exception 'Ya se contó en el inventario: no se puede borrar. Apagá "Disponible" para sacarlo de la carta.' using errcode = '22023';
  end if;
  delete from bar_product_costs where product_id = p_product;
  delete from bar_products where id = p_product;
  perform private.audit(v_p.event_id, 'barra.producto_borrado', 'bar_products', p_product::text,
    jsonb_build_object('nombre', v_p.name, 'categoria', v_p.category, 'precio', v_p.price));
end $$;
revoke all on function public.owner_delete_bar_product(uuid) from public, anon;
grant execute on function public.owner_delete_bar_product(uuid) to authenticated;

-- ─── Beneficio ────────────────────────────────────────────────────────────────
create or replace function public.owner_delete_benefit(p_benefit uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_b benefits; n bigint; v_links int;
begin
  select * into v_b from benefits where id = p_benefit for update;
  if auth.uid() is null or v_b.id is null or not private.is_owner(v_b.event_id) then
    raise exception 'Solo un dueño puede borrar un beneficio.' using errcode = '42501';
  end if;
  perform 1 from benefit_links where benefit_id = p_benefit for update;
  select count(*) into n from benefit_links
   where benefit_id = p_benefit and (claimed_by is not null or claimed_at is not null or redeemed_at is not null or used_at is not null or order_id is not null);
  if n > 0 then
    raise exception 'Ya reclamaron % %: no se puede borrar. Anulá los links libres para que nadie más lo reclame.',
      n, case when n = 1 then 'link' else 'links' end using errcode = '22023';
  end if;
  if exists (select 1 from bar_sales where perk_link in (select id from benefit_links where benefit_id = p_benefit)) then
    raise exception 'Ya se usó en la barra: no se puede borrar.' using errcode = '22023';
  end if;
  if exists (select 1 from promoter_payouts where benefit_id = p_benefit) then
    raise exception 'Es un pago a una pública en consumo: queda en el historial y no se puede borrar.' using errcode = '22023';
  end if;
  select count(*) into v_links from benefit_links where benefit_id = p_benefit;
  delete from benefit_links where benefit_id = p_benefit;
  delete from benefits where id = p_benefit;
  perform private.audit(v_b.event_id, 'beneficio.borrar', 'benefits', p_benefit::text,
    jsonb_build_object('nombre', v_b.title, 'tipo', v_b.kind, 'links', v_links));
end $$;
revoke all on function public.owner_delete_benefit(uuid) from public, anon;
grant execute on function public.owner_delete_benefit(uuid) to authenticated;

-- ─── Objetivo de públicas ─────────────────────────────────────────────────────
create or replace function public.owner_delete_goal(p_goal uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_g promoter_goals; n bigint;
begin
  select * into v_g from promoter_goals where id = p_goal for update;
  if auth.uid() is null or v_g.id is null or not private.is_owner(v_g.event_id) then
    raise exception 'Solo un dueño puede borrar un objetivo.' using errcode = '42501';
  end if;
  select count(*) into n from goal_awards where goal_id = p_goal;
  if n > 0 then
    raise exception 'Ya lo % % %: no se puede borrar. Pausalo para que no cuente más.',
      case when n = 1 then 'ganó' else 'ganaron' end, n, case when n = 1 then 'pública' else 'públicas' end using errcode = '22023';
  end if;
  delete from promoter_goals where id = p_goal;
  perform private.audit(v_g.event_id, 'objetivo.borrar', 'promoter_goals', p_goal::text,
    jsonb_build_object('entradas', v_g.min_count, 'premio', v_g.reward, 'publica', v_g.promoter_id, 'premio_entrada', v_g.reward_ticket_type_id));
end $$;
revoke all on function public.owner_delete_goal(uuid) from public, anon;
grant execute on function public.owner_delete_goal(uuid) to authenticated;

-- ─── Sin DELETE directo: tandas, carta y tipos de entrada se borran solo por función ──
-- Sin DROP: las políticas siguen existiendo pero no dejan pasar ninguna fila. Desbloquear (blacklist), cupones,
-- comisiones e invitaciones pendientes siguen como estaban.
alter policy "owner borra tandas" on public.batches using (false);
alter policy "owner borra carta" on public.bar_products using (false);
alter policy "owner borra tipos" on public.ticket_types using (false);

-- ─── my_events: los dueños ven si cada fecha se puede borrar y, si no, por qué ──
create or replace function public.my_events()
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select coalesce(jsonb_agg(x order by x->>'starts_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue, 'status', e.status,
      'cover', e.settings->>'cover', 'capacity', e.capacity,
      'bar', coalesce((e.settings->>'bar_enabled')::boolean, true), 'door', coalesce((e.settings->>'door_enabled')::boolean, true),
      'web', not coalesce((e.settings->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((e.settings->>'show_remaining')::boolean, false),
      'roles', (select jsonb_agg(distinct r.role) from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active),
      'sold', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end,
      'quota', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end,
      'revenue', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(o.total + coalesce(o.balance_paid, 0)), 0) from orders o where o.event_id = e.id and o.status = 'pagada') end,
      'inside', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select count(*) from tickets t where t.event_id = e.id and t.used_at is not null) end,
      'deletable', d.owner and d.block is null,
      'delete_block', case when d.owner then d.block end
    ) x
    from events e
    cross join lateral (select private.is_owner(e.id) as owner) o
    cross join lateral (select o.owner, case when o.owner then private.event_delete_block(e.id) end as block) d
   where not e.is_sandbox
     and exists (select 1 from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active and r.role <> 'cliente')
  ) s
$function$;
