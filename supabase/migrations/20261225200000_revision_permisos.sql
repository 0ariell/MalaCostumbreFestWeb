-- F9.5 · Arreglos de la revisión de permisos (25/12/2026): qué puede ver y hacer cada rol. Informe: docs/ai/revision-permisos-2026-12.md.
-- Ninguno cambia precios, compras, cobros ni la puerta.
--
-- Volver atrás (sin datos que restaurar):
--   1. log_scan, ticket_catalog, my_bootstrap y transfer_suggestions: copiar su cuerpo de 00000000000000_baseline.sql con
--      CREATE OR REPLACE, sin borrarlas antes (al borrarlas se pierden sus permisos).
--   2. drop policy "publicas propias y del equipo" on public.promoters;
--      create policy "slugs de públicas" on public.promoters for select to anon, authenticated using (true);
--   3. my_events: igual, con el cuerpo de 20261223030000_adicionales.sql.
--   4. Los permisos sacados a `anon` no hacían nada (ninguna política los dejaba pasar): no hace falta devolverlos.

-- 1) Historial de lecturas de QR: solo escribe el equipo.
CREATE OR REPLACE FUNCTION private.log_scan(p_place text, p_action text, p_ticket uuid, p_res jsonb, p_gate text, p_device text, p_at timestamp with time zone DEFAULT now(), p_token text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_t tickets; v_event uuid; v_type text; v_vip boolean; v_bal int; v_due int; v_client uuid := private.client_event();
begin
  if p_ticket is not null then select * into v_t from tickets where id = p_ticket; end if;
  if v_t.id is null and p_token is not null then
    begin select * into v_t from tickets where id = split_part(btrim(p_token), '.', 2)::uuid; exception when others then null; end;
  end if;
  -- Solo anota lo que lee el equipo (puerta, barra o dueño de alguna fecha): cualquier otra cuenta podía dejar lecturas
  -- falsas llamando a las funciones de la puerta con el QR de una entrada de otra fiesta o con uno inventado.
  -- Una cuenta de la fiesta de prueba no anota sobre entradas reales. Sin sesión (auth.uid() vacío) solo llega el servidor.
  if auth.uid() is not null and not exists (select 1 from event_roles r join events e on e.id = r.event_id
       where r.user_id = auth.uid() and r.active and r.role::text in ('puerta', 'barra', 'owner')
         and (not e.is_sandbox or v_t.id is null or private.is_sandbox(v_t.event_id))) then return; end if;
  v_event := v_t.event_id;
  if v_event is null then
    select r.event_id into v_event from event_roles r join events e on e.id = r.event_id
     where r.user_id = auth.uid() and r.active and r.role::text in (case when p_place = 'barra' then 'barra' else 'puerta' end, 'owner')
     order by (r.event_id = v_client) desc nulls last, (r.event_id = private.tonight_event()) desc nulls last, (r.role::text = 'owner'),
              abs(extract(epoch from e.starts_at - now())), r.event_id
     limit 1;
  end if;
  if v_event is null then return; end if;
  if v_t.id is not null then
    select tt.name, tt.vip into v_type, v_vip from ticket_types tt where tt.id = v_t.ticket_type_id;
    select w.balance into v_bal from wallets w where w.id = v_t.wallet_id;
    select greatest(0, coalesce(o.contract_total, o.total) - o.total - o.balance_paid) into v_due from orders o where o.id = v_t.order_id;
  end if;
  insert into qr_scans (event_id, at, place, action, ok, reason, ticket_id, holder_name, holder_dni, ticket_type, vip, balance, balance_due,
    group_size, admitted, fixed_qr, gate, device, scanned_by, token_hint)
  values (v_event, coalesce(p_at, now()), p_place, p_action, coalesce((p_res->>'ok')::boolean, false),
    case when coalesce((p_res->>'ok')::boolean, false) then null else coalesce(p_res->>'reason', 'desconocido') end,
    v_t.id, coalesce(v_t.holder_name, p_res->>'name'), v_t.holder_dni, coalesce(v_type, p_res->>'type'), coalesce(v_vip, (p_res->>'vip')::boolean),
    coalesce((p_res->>'balance')::int, (p_res->>'wallet_balance')::int, v_bal), coalesce((p_res->>'balance_due')::int, v_due),
    (p_res->>'size')::int, (p_res->>'admitted')::int, (p_res->>'fijo')::boolean,
    left(p_gate, 60), left(p_device, 80), auth.uid(),
    case when not coalesce((p_res->>'ok')::boolean, false) and p_token is not null then left(btrim(p_token), 12) end);
exception when others then
  raise warning 'No se pudo anotar el escaneo: %', sqlerrm;
end $function$;

-- 2) Públicas: cualquiera (hasta sin cuenta) podía bajar la lista completa con códigos, límites y si pueden vender. Cada una
--    ve lo suyo; el organizador, su equipo; el dueño, todas. La web pública usa promoter_public y public_promoter_ref.
drop policy "slugs de públicas" on public.promoters;
create policy "publicas propias y del equipo" on public.promoters for select to authenticated
  using (event_id in (select private.my_owned_events()) or user_id in (select private.visible_promoters(promoters.event_id)));

-- 3) Catálogo público: salía con la comisión de las públicas, el % de Mercado Pago y cómo se pagan los objetivos.
CREATE OR REPLACE FUNCTION public.ticket_catalog(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('settings', e.settings - '{mp_fee_pct,goal_mode,goal_basis}'::text[])||jsonb_build_object('ticket_types',
    coalesce((select jsonb_agg((to_jsonb(t)-'commission_pct')||jsonb_build_object('batches',
      coalesce((select jsonb_agg(b) from jsonb_array_elements(public.catalog_batches(p_event)) b
        where b->>'ticket_type_id'=t.id::text),'[]'::jsonb)) order by t.sort_order)
      from public.ticket_types t where t.event_id=e.id),'[]'::jsonb))),'[]'::jsonb)
  from public.events e where e.id=p_event;
$function$;

CREATE OR REPLACE FUNCTION public.my_bootstrap(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  select jsonb_build_object(
    'event', (select to_jsonb(e) || jsonb_build_object('settings', e.settings - '{mp_fee_pct,goal_mode,goal_basis}'::text[]) from events e where e.id = p_event),
    'ticket_types', coalesce((select jsonb_agg(to_jsonb(t) - 'commission_pct' order by t.sort_order) from ticket_types t where t.event_id = p_event), '[]'),
    'batches', (select coalesce(jsonb_agg(b || jsonb_build_object('quota',(b->>'available_units')::integer,'sold',0,'reserved',0)),'[]'::jsonb) from jsonb_array_elements(public.catalog_batches(p_event)) b),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('items',
                 coalesce((select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id), '[]')) order by o.created_at)
               from orders o where o.event_id = p_event and o.buyer_id = (select auth.uid())
                 and (o.channel = 'online' or lower(o.buyer_email) = (select lower(email) from profiles where id = (select auth.uid())))), '[]'),
    'tickets', coalesce((select jsonb_agg(to_jsonb(k)) from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid())), '[]'),
    'wallets', coalesce((select jsonb_agg(to_jsonb(w)) from wallets w where w.id in (
                 select k.wallet_id from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid()) and k.wallet_id is not null)), '[]'),
    'secrets', coalesce((select jsonb_object_agg(s.ticket_id, s.secret) from my_ticket_secrets() s), '{}'),
    'roles', coalesce((select jsonb_agg(r.role) from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active), '[]')
  );
$function$;

-- 4) Fiesta de prueba: las sugerencias de transferencias mostraban pagos reales (con DNI) a un dueño de prueba.
CREATE OR REPLACE FUNCTION public.transfer_suggestions(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  -- Las transferencias son de la cuenta real de Mercado Pago: en la fiesta de prueba no se sugiere ninguna.
  if private.is_sandbox(p_event) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('order_id', o.id, 'pago', s.id, 'monto', round(s.amount), 'hora', coalesce(s.date_approved, s.date_created),
             'origen', case when s.operation_type = 'money_transfer' then 'mercado_pago' else 'banco' end,
             'dni', private.dni_of_cuil(s.detail#>>'{payer,identification,number}'),
             'mismo_dni', private.dni_of_cuil(s.detail#>>'{payer,identification,number}') = ltrim(regexp_replace(coalesce(o.buyer_dni, ''), '\D', '', 'g'), '0')))
      from orders o
      cross join lateral (
        select m.* from mp_payments m
         where not private.is_sandbox(m.event_id) and m.status = 'approved' and m.ignored_at is null
           and m.operation_type in ('money_transfer', 'account_fund') and round(m.amount) = o.total
           and coalesce(m.date_approved, m.date_created) >= o.created_at - interval '5 minutes'
           and (m.operation_type = 'account_fund' or private.incoming_transfer_from(m) is not null)
           and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
         order by abs(extract(epoch from coalesce(m.date_approved, m.date_created) - coalesce(o.transfer_reported_at, o.created_at)))
         limit 1) s
     where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pendiente'
  ), '[]'::jsonb);
end $function$;

-- 5) Visitante sin cuenta: ninguna escritura directa en tablas y sin la función de crear entradas. Ya lo frenaban las
--    políticas; así no depende de una sola barrera. Las tablas nuevas también nacen sin escritura.
revoke insert, update, delete, truncate on all tables in schema public from anon;
alter default privileges for role postgres in schema public revoke insert, update, delete, truncate on tables from anon;
revoke execute on function public.create_ticket_type_with_batch(uuid, text, public.ticket_kind, text, integer, integer,
  integer, text, integer, integer, integer, boolean, integer, text) from anon, public;

-- 6) Decisión 025: los totales de la fecha (vendidas, cupo, recaudado, adentro) en "Cambiar de fecha" son solo de dueños.
--    El organizador sigue viendo sus ventas y las de su equipo.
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
      'sold', case when o.owner then (
          select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null and t.sector <> 'extra') end,
      'quota', case when o.owner then (
          select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null and t.sector <> 'extra') end,
      'revenue', case when o.owner then (
          select coalesce(sum(o.total + coalesce(o.balance_paid, 0)), 0) from orders o where o.event_id = e.id and o.status = 'pagada') end,
      'inside', case when o.owner then (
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
