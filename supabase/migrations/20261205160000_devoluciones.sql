-- Devoluciones propias (plan de escalado F3.3).
--   · public.refunds: una fila por pago devuelto (monto, tipo, cómo se devolvió, motivo, quién, número y estado de la
--     devolución en Mercado Pago). Se llena sola con dos disparadores: cuando una compra pasa a "reembolsada" y cuando
--     un cobro de MP queda devuelto o en contracargo (así también quedan los pagos duplicados devueltos), venga de donde
--     venga (botón Devolver, anulación marcada como devuelta o aviso de MP). Quien devuelve deja su contexto
--     (private.refund_context) para que la fila diga cómo y quién. Anotar nunca frena la devolución: si falla, queda en
--     audit_log como 'devolucion.sin_fila'. Límite aceptado: una fila por pago; si el mismo pago pasa después de
--     devolución a contracargo, o se anuló "ya devuelta" y luego se devolvió por MP, queda la primera fila (el detalle
--     de MP se suma a esa) y la historia completa sigue en audit_log.
--   · public.refund_mp_detail: devolver-pago guarda ahí el número y estado de la devolución que contestó MP.
--   · public.order_money(p_order): el estado de plata de una compra en un solo lugar (cobros, devoluciones, neto).
--   · Las devoluciones anteriores se cargan desde el historial (audit_log). No se modifica ni borra ninguna venta:
--     solo se agregan filas derivadas.
-- Volver atrás: publicar devolver-pago del commit anterior; drop trigger orders_refund_row on public.orders;
--   drop trigger payment_attempts_refund_row on public.payment_attempts; drop function private.trg_refund_row(),
--   private.trg_payment_refund_row(), private.add_refund(uuid, uuid, text, integer, text, text),
--   private.refund_context(uuid, jsonb), public.refund_mp_detail(uuid, text, text, text), public.order_money(uuid);
--   drop table public.refunds; y volver a crear mark_order_refunded, void_order, confirm_mp_payment,
--   private.event_snapshot y private.anonymize_and_detach_user como en 00000000000000_baseline.sql (los cambios solo
--   agregan una línea "perform private.refund_context(...)", la clave 'refunds' en el respaldo y ('refunds','actor_id')
--   en la lista de "quién hizo algo" que se anonimiza al borrar una cuenta).

create table public.refunds (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id),
  event_id uuid not null,
  payment_id text,
  amount integer not null check (amount >= 0),
  kind text not null default 'devolucion' check (kind in ('devolucion', 'contracargo')),
  method text not null check (method in ('mercadopago', 'manual', 'prueba')),
  origin text not null check (origin in ('panel', 'anulacion', 'mercadopago', 'otro')),
  reason text,
  mp_refund_id text,
  mp_status text,
  actor_id uuid,
  created_at timestamptz not null default now(),
  -- Un pago se devuelve una sola vez; sin pago (devolución a mano), una por compra.
  unique nulls not distinct (order_id, payment_id)
);
create index refunds_event on public.refunds (event_id, created_at);
alter table public.refunds enable row level security;
revoke all on public.refunds from public, anon, authenticated, service_role;
grant select on public.refunds to service_role;
grant select on public.refunds to authenticated;
create policy refunds_owner_read on public.refunds for select to authenticated
  using ((select private.is_owner(event_id)));

-- Contexto de la devolución en curso (solo dura la transacción y vale para esa compra).
create function private.refund_context(p_order uuid, p_ctx jsonb) returns void
language sql set search_path = '' as $$
  select set_config('mc.refund', (coalesce(p_ctx, '{}'::jsonb) || jsonb_build_object('order', p_order))::text, true);
$$;
revoke all on function private.refund_context(uuid, jsonb) from public, anon, authenticated;

-- Anota una devolución con el contexto de quien la hizo. Nunca frena la devolución: si falla, deja la pista en audit_log.
create function private.add_refund(p_order uuid, p_event uuid, p_payment text, p_amount integer, p_kind text, p_method text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ctx jsonb;
begin
  begin
    v_ctx := nullif(current_setting('mc.refund', true), '')::jsonb;
    if v_ctx is null or v_ctx->>'order' is distinct from p_order::text then v_ctx := '{}'::jsonb; end if;
    insert into public.refunds (order_id, event_id, payment_id, amount, kind, method, origin, reason, actor_id)
    values (p_order, p_event, p_payment, greatest(coalesce(p_amount, 0), 0), coalesce(p_kind, v_ctx->>'kind', 'devolucion'),
            coalesce(case when p_method = 'manual' then null else v_ctx->>'method' end, p_method),
            coalesce(v_ctx->>'origin', 'otro'), nullif(btrim(coalesce(v_ctx->>'reason', '')), ''),
            coalesce((v_ctx->>'actor')::uuid, auth.uid()))
    on conflict (order_id, payment_id) do nothing;
  exception when others then
    insert into public.audit_log (event_id, actor_id, action, entity, entity_id, detail)
    values (p_event, null, 'devolucion.sin_fila', 'orders', p_order::text,
            jsonb_build_object('mp_payment_id', p_payment, 'error', left(sqlerrm, 300)));
  end;
end $$;
revoke all on function private.add_refund(uuid, uuid, text, integer, text, text) from public, anon, authenticated;

-- La compra pasó a reembolsada (botón Devolver, anulación devuelta, aviso de MP del pago principal).
create function private.trg_refund_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_mp boolean := new.pay_method = 'mp' and new.mp_payment_id is not null;
  v_ctx jsonb := nullif(current_setting('mc.refund', true), '')::jsonb;
  v_ctx_method text;
  v_manual boolean;
begin
  -- A mano: anulación marcada como devuelta (contexto de esta compra), o una compra que no se cobró por MP.
  if v_ctx->>'order' = new.id::text then v_ctx_method := v_ctx->>'method'; end if;
  v_manual := not v_mp or v_ctx_method = 'manual';
  perform private.add_refund(new.id, new.event_id, new.mp_payment_id,
    case when v_manual then new.total + new.balance_paid
         else coalesce((select round(p.amount)::int from public.payment_attempts p
                         where p.order_id = new.id and p.provider_payment_id = new.mp_payment_id limit 1), new.total) end,
    null, case when v_manual then 'manual' else 'mercadopago' end);
  return null;
end $$;
revoke all on function private.trg_refund_row() from public, anon, authenticated;

create trigger orders_refund_row after update of status on public.orders
  for each row when (new.status = 'reembolsada' and old.status is distinct from 'reembolsada')
  execute function private.trg_refund_row();

-- Un cobro de MP quedó devuelto o en contracargo (también los pagos duplicados, que no cambian el estado de la compra).
create function private.trg_payment_refund_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('refunded', 'charged_back') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform private.add_refund(new.order_id, new.event_id, new.provider_payment_id, round(new.amount)::int,
      case when new.status = 'charged_back' then 'contracargo' else 'devolucion' end,
      case when new.provider_payment_id like 'PRUEBA-%' then 'prueba' else 'mercadopago' end);
  end if;
  return null;
end $$;
revoke all on function private.trg_payment_refund_row() from public, anon, authenticated;

create trigger payment_attempts_refund_row after insert or update of status on public.payment_attempts
  for each row execute function private.trg_payment_refund_row();

-- Cada camino que devuelve deja su contexto antes de pasar la compra a reembolsada.
do $$
declare v_def text; v_new text;
begin
  -- Botón Devolver (devolver-pago → mark_order_refunded).
  v_def := replace(pg_get_functiondef('public.mark_order_refunded(uuid, uuid, text)'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$  if not found then return 'orden_inexistente'; end if;$a$,
    $a$  if not found then return 'orden_inexistente'; end if;
  perform private.refund_context(p_order, jsonb_build_object('origin', 'panel', 'actor', p_actor,
    'method', case when p_payment_id like 'PRUEBA-%' then 'prueba' else 'mercadopago' end));$a$);
  if v_new = v_def then raise exception 'mark_order_refunded: no se encontró dónde agregar el contexto'; end if;
  execute v_new;

  -- Aviso de MP: devolución o contracargo hecho desde Mercado Pago.
  v_def := replace(pg_get_functiondef('public.confirm_mp_payment(uuid, text, text, numeric, text)'::regprocedure), chr(13), '');
  -- Al principio: el cobro se marca devuelto (payment_attempts) antes de que la compra cambie de estado.
  v_new := replace(v_def, $a$  if not found then return 'orden_inexistente'; end if;$a$,
    $a$  if not found then return 'orden_inexistente'; end if;
  perform private.refund_context(p_order, jsonb_build_object('origin', 'mercadopago',
    'method', case when p_payment_id like 'PRUEBA-%' then 'prueba' else 'mercadopago' end));$a$);
  if v_new = v_def then raise exception 'confirm_mp_payment: no se encontró dónde agregar el contexto'; end if;
  execute v_new;

  -- Anular marcando "ya la devolví" (devolución hecha a mano, fuera del sistema).
  v_def := replace(pg_get_functiondef('public.void_order(uuid, boolean, text)'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$    update orders set status = v_new where id = p_order;$a$,
    $a$    perform private.refund_context(p_order, jsonb_build_object('origin', 'anulacion', 'method', 'manual', 'reason', p_note));
    update orders set status = v_new where id = p_order;$a$);
  if v_new = v_def then raise exception 'void_order: no se encontró dónde agregar el contexto'; end if;
  execute v_new;

  -- El respaldo por fecha incluye las devoluciones.
  v_def := replace(pg_get_functiondef('private.event_snapshot(uuid)'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$    'audit_log',$a$,
    $a$    'refunds',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from refunds x where x.event_id = p_event),
    'audit_log',$a$);
  if v_new = v_def then raise exception 'event_snapshot: no se encontró dónde agregar refunds'; end if;
  execute v_new;

  -- Borrar una cuenta también anonimiza quién hizo una devolución (decisión 003).
  v_def := replace(pg_get_functiondef('private.anonymize_and_detach_user(uuid, uuid, uuid)'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$('bar_product_costs','updated_by'))$a$, $a$('bar_product_costs','updated_by'), ('refunds','actor_id'))$a$);
  if v_new = v_def then raise exception 'anonymize_and_detach_user: no se encontró la lista'; end if;
  execute v_new;
end $$;

-- devolver-pago anota lo que contestó MP (número y estado de la devolución).
create function public.refund_mp_detail(p_order uuid, p_payment_id text, p_refund_id text, p_status text) returns void
language sql security definer set search_path = '' as $$
  update public.refunds
     set mp_refund_id = coalesce(left(nullif(p_refund_id, ''), 100), mp_refund_id),
         mp_status = coalesce(left(nullif(p_status, ''), 50), mp_status)
   where order_id = p_order and payment_id = p_payment_id;
$$;
revoke all on function public.refund_mp_detail(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.refund_mp_detail(uuid, text, text, text) to service_role;

-- Estado de plata de una compra: qué se cobró, qué se devolvió y qué queda pendiente. Solo dueños.
create function public.order_money(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_o public.orders; v_res text;
  v_cobrado integer; v_devuelto integer; v_contracargo integer; v_a_devolver integer; v_estado text;
begin
  select * into v_o from public.orders where id = p_order;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede ver la plata de una compra.' using errcode = '42501'; end if;

  select state into v_res from public.order_refund_reservations where order_id = p_order;
  -- Cobros por MP (incluye duplicados); efectivo o transferencia, el total si se llegó a cobrar (aunque después se haya
  -- anulado sin devolver: esa plata se quedó); más el saldo de una seña.
  v_cobrado := coalesce((select sum(round(amount))::int from public.payment_attempts
                          where order_id = p_order and status in ('approved', 'refunded', 'charged_back')), 0)
             + case when v_o.pay_method in ('transferencia', 'efectivo') and v_o.paid_at is not null then v_o.total else 0 end
             + v_o.balance_paid;
  v_devuelto := coalesce((select sum(amount) from public.refunds where order_id = p_order and kind = 'devolucion'), 0);
  v_contracargo := coalesce((select sum(amount) from public.refunds where order_id = p_order and kind = 'contracargo'), 0);
  -- Cobros aprobados que no sostienen una entrada válida (duplicado, sin cupo, monto distinto, compra anulada sin
  -- devolver): hay que devolverlos.
  v_a_devolver := coalesce((select sum(round(amount))::int from public.payment_attempts
                             where order_id = p_order and status = 'approved'
                               and not (provider_payment_id = v_o.mp_payment_id and v_o.status in ('pagada', 'reembolsada'))), 0);
  v_estado := case
    when v_res = 'manual' then 'revision_manual'
    when v_res = 'pending' then 'devolucion_en_curso'
    when v_a_devolver > 0 then 'cobro_a_devolver'
    when v_o.status = 'reembolsada' then case when v_contracargo > 0 then 'contracargo' else 'devuelta' end
    when v_o.status = 'pagada' then 'cobrada'
    when v_o.status = 'anulada' and v_cobrado > 0 then 'anulada_con_cobro'
    else 'sin_cobro' end;

  return jsonb_build_object(
    'order_id', v_o.id, 'status', v_o.status, 'pay_method', v_o.pay_method, 'total', v_o.total,
    'estado', v_estado, 'cobrado', v_cobrado, 'devuelto', v_devuelto, 'contracargo', v_contracargo,
    'a_devolver', v_a_devolver, 'neto', v_cobrado - v_devuelto - v_contracargo,
    'pagos', coalesce((select jsonb_agg(jsonb_build_object('id', p.provider_payment_id, 'estado', p.status, 'monto', round(p.amount)::int,
                         'principal', p.provider_payment_id = v_o.mp_payment_id, 'aprobado', p.approved_at, 'devuelto', p.refunded_at)
                         order by p.created_at)
                       from public.payment_attempts p where p.order_id = p_order), '[]'::jsonb),
    'devoluciones', coalesce((select jsonb_agg(jsonb_build_object('monto', r.amount, 'tipo', r.kind, 'como', r.method, 'origen', r.origin,
                         'motivo', r.reason, 'pago', r.payment_id, 'mp_id', r.mp_refund_id, 'mp_estado', r.mp_status,
                         'quien', r.actor_id, 'cuando', r.created_at) order by r.created_at)
                       from public.refunds r where r.order_id = p_order), '[]'::jsonb)
  );
end $$;
revoke all on function public.order_money(uuid) from public, anon, service_role;
grant execute on function public.order_money(uuid) to authenticated;

-- Devoluciones anteriores: se reconstruyen desde el historial (la compra no se toca).
-- 1) Cobros de MP devueltos o en contracargo (principal y duplicados), con quién los devolvió desde el panel.
insert into public.refunds (order_id, event_id, payment_id, amount, kind, method, origin, actor_id, created_at)
select p.order_id, p.event_id, p.provider_payment_id, round(p.amount)::int,
       case when p.status = 'charged_back' then 'contracargo' else 'devolucion' end,
       case when p.provider_payment_id like 'PRUEBA-%' then 'prueba' else 'mercadopago' end,
       case when a.action = 'pago.devuelto' then 'panel' when a.action is not null then 'mercadopago' else 'otro' end,
       a.actor_id, coalesce(a.at, p.refunded_at, p.updated_at)
  from public.payment_attempts p
  left join lateral (
    select l.action, l.actor_id, l.at from public.audit_log l
     where l.entity = 'orders' and l.entity_id = p.order_id::text and l.detail->>'mp_payment_id' = p.provider_payment_id
       and l.action in ('pago.devuelto', 'pago.refunded', 'pago.charged_back')
     order by l.id limit 1
  ) a on true
 where p.status in ('refunded', 'charged_back')
on conflict (order_id, payment_id) do nothing;
-- 2) Compras reembolsadas que no quedaron por el paso 1 (anuladas como devueltas, o sin cobro de MP anotado).
insert into public.refunds (order_id, event_id, payment_id, amount, kind, method, origin, reason, actor_id, created_at)
select o.id, o.event_id, o.mp_payment_id,
       case when a.action = 'venta.anulada' or o.pay_method <> 'mp' or o.mp_payment_id is null then o.total + o.balance_paid
            else coalesce((select round(p.amount)::int from public.payment_attempts p
                            where p.order_id = o.id and p.provider_payment_id = o.mp_payment_id limit 1), o.total) end,
       'devolucion',
       case when a.action = 'venta.anulada' or o.pay_method <> 'mp' or o.mp_payment_id is null then 'manual'
            when o.mp_payment_id like 'PRUEBA-%' then 'prueba' else 'mercadopago' end,
       case a.action when 'pago.devuelto' then 'panel' when 'venta.anulada' then 'anulacion' else 'otro' end,
       case when a.action = 'venta.anulada' then nullif(a.detail->>'nota', '') end,
       a.actor_id, coalesce(a.at, o.updated_at)
  from public.orders o
  left join lateral (
    select l.action, l.actor_id, l.at, l.detail from public.audit_log l
     where l.entity = 'orders' and l.entity_id = o.id::text
       and ((l.action = 'pago.devuelto' and l.detail->>'mp_payment_id' is not distinct from o.mp_payment_id)
            or (l.action = 'venta.anulada' and (l.detail->>'devuelta')::boolean))
     order by l.id limit 1
  ) a on true
 where o.status = 'reembolsada'
   and not exists (select 1 from public.refunds r where r.order_id = o.id and r.payment_id is not distinct from o.mp_payment_id)
on conflict (order_id, payment_id) do nothing;
