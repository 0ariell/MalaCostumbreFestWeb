-- El bloqueo dura hasta una resolución explícita. Un timeout de red no prueba
-- que Mercado Pago haya rechazado la devolución.
create table public.order_refund_reservations (
  order_id uuid primary key references public.orders(id),
  payment_id text not null,
  token uuid not null default gen_random_uuid(),
  state text not null default 'pending' check (state in ('pending', 'manual')),
  created_at timestamptz not null default now()
);
alter table public.order_refund_reservations enable row level security;
revoke all on public.order_refund_reservations from public, anon, authenticated;

create or replace function public.refund_info(p_order uuid, p_actor uuid, p_payment_id text default null) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_o orders; v_pay text; v_attempt payment_attempts;
begin
  select * into v_o from orders where id = p_order;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not exists (select 1 from event_roles r where r.event_id = v_o.event_id and r.user_id = p_actor and r.active and r.role = 'owner') then
    raise exception 'Solo un dueño puede devolver pagos.' using errcode = '42501';
  end if;
  if v_o.channel <> 'online' or v_o.pay_method <> 'mp' then raise exception 'Esta compra no se devuelve por Mercado Pago.' using errcode = '22023'; end if;

  if p_payment_id is null then v_pay := v_o.mp_payment_id; else v_pay := p_payment_id; end if;
  if v_pay is null then
    select provider_payment_id into v_pay from payment_attempts
     where order_id = p_order and provider = 'mercadopago' and status = 'approved'
     order by approved_at desc nulls last, created_at desc limit 1;
  end if;
  if v_pay is null then raise exception 'Esta compra no tiene un pago para devolver.' using errcode = '22023'; end if;
  if v_o.status = 'pagada' and v_pay = v_o.mp_payment_id
     and private.order_has_consumed_value(p_order) then
    raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
  end if;

  select * into v_attempt from payment_attempts
   where provider = 'mercadopago' and provider_payment_id = v_pay and order_id = p_order;
  if found and v_attempt.status in ('refunded', 'charged_back') then
    raise exception 'Este pago ya fue devuelto.' using errcode = '22023';
  end if;
  if not found and v_pay is distinct from v_o.mp_payment_id and not exists (
    select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
      and a.detail->>'mp_payment_id' = v_pay
  ) then raise exception 'Ese pago no pertenece a esta compra.' using errcode = '22023'; end if;
  if exists (select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
       and a.action in ('pago.devuelto', 'pago.refunded', 'pago.charged_back') and a.detail->>'mp_payment_id' = v_pay) then
    raise exception 'Este pago ya fue devuelto.' using errcode = '22023';
  end if;
  if v_pay = v_o.mp_payment_id and exists (select 1 from tickets where order_id = p_order and status = 'usada') then
    raise exception 'Una de las entradas ya ingresó: no se puede devolver.' using errcode = '22023';
  end if;
  return jsonb_build_object('payment_id', v_pay, 'status', v_o.status, 'total', coalesce(v_attempt.amount, v_o.total));
end $$;
revoke execute on function public.refund_info(uuid, uuid, text) from public, anon, authenticated;

-- Se ejecuta antes de la llamada externa y serializa contra el disparador
-- de ventas de barra mediante el bloqueo de la fila de orders.
create function public.reserve_order_refund(p_order uuid, p_actor uuid, p_payment_id text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_info jsonb; v_token uuid;
begin
  select * into v_o from orders where id = p_order for update;
  v_info := public.refund_info(p_order, p_actor, p_payment_id);
  if v_o.status = 'pagada' and v_o.mp_payment_id = v_info->>'payment_id' then
    if exists (select 1 from order_refund_reservations where order_id = p_order) then
      raise exception 'Esta compra tiene una devolución en curso o requiere liquidación manual.' using errcode = '22023';
    end if;
    insert into order_refund_reservations(order_id, payment_id)
    values (p_order, v_o.mp_payment_id) returning token into v_token;
  end if;
  return v_info || jsonb_build_object('reservation_token', v_token);
end $$;
revoke execute on function public.reserve_order_refund(uuid, uuid, text) from public, anon, authenticated;

-- Solo se libera ante un rechazo confirmado de MP, nunca por un timeout.
create function public.release_order_refund(p_order uuid, p_payment_id text, p_token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_o orders;
begin
  select * into v_o from orders where id = p_order for update;
  if not found or v_o.status <> 'pagada' then return false; end if;
  if exists (select 1 from payment_attempts where order_id = p_order
       and provider = 'mercadopago' and provider_payment_id = p_payment_id
       and status in ('refunded', 'charged_back')) then return false; end if;
  delete from order_refund_reservations
   where order_id = p_order and payment_id = p_payment_id and token = p_token and state = 'pending';
  return found;
end $$;
revoke execute on function public.release_order_refund(uuid, text, uuid) from public, anon, authenticated;

create function private.reject_reserved_bar_sale() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_order uuid;
begin
  if new.voided_at is not null or (new.from_wallet <= 0 and new.perk_link is null) then return new; end if;
  for v_order in
    select x.order_id from (
      select t.order_id from tickets t where new.from_wallet > 0 and t.wallet_id = new.wallet_id
      union
      select l.order_id from benefit_links l where l.id = new.perk_link and l.order_id is not null
    ) x order by x.order_id
  loop
    perform 1 from orders where id = v_order for update;
    if exists (select 1 from order_refund_reservations where order_id = v_order) then
      raise exception 'Esta compra tiene una devolución en curso o requiere liquidación manual; no se puede usar su saldo o beneficio.' using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;
revoke execute on function private.reject_reserved_bar_sale() from public, anon, authenticated;
create trigger reject_reserved_bar_sale before insert on public.bar_sales
for each row execute function private.reject_reserved_bar_sale();

create or replace function public.confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_ok boolean := true; v_other_order uuid; v_needs_manual boolean := false;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;

  if p_payment_id is not null then
    select order_id into v_other_order
      from payment_attempts
     where provider = 'mercadopago' and provider_payment_id = p_payment_id
     for update;
    if found and v_other_order <> p_order then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'pago.identidad_invalida', 'orders', p_order::text,
              jsonb_build_object('mp_payment_id', p_payment_id, 'otra_orden', v_other_order));
      return 'pago_asociado_a_otra_orden';
    end if;

    insert into payment_attempts (provider_payment_id, order_id, event_id, status, amount, currency, approved_at, refunded_at)
    values (p_payment_id, p_order, v_o.event_id, p_status, coalesce(p_amount, 0), p_currency,
            case when p_status = 'approved' then now() end,
            case when p_status in ('refunded', 'charged_back') then now() end)
    on conflict (provider, provider_payment_id) do update set
      status = case
        when payment_attempts.status in ('refunded', 'charged_back') and excluded.status not in ('refunded', 'charged_back')
          then payment_attempts.status
        else excluded.status
      end,
      amount = excluded.amount,
      currency = excluded.currency,
      approved_at = coalesce(payment_attempts.approved_at, excluded.approved_at),
      refunded_at = coalesce(payment_attempts.refunded_at, excluded.refunded_at),
      updated_at = now();
  end if;

  if p_status = 'approved' then
    if v_o.status = 'pagada' then
      if v_o.mp_payment_id = p_payment_id then return 'repetido'; end if;
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      select v_o.event_id, null, 'pago.duplicado', 'orders', p_order::text,
             jsonb_build_object('mp_payment_id', p_payment_id, 'pago_principal', v_o.mp_payment_id, 'monto', p_amount, 'total', v_o.total)
       where not exists (
         select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
           and a.action = 'pago.duplicado' and a.detail->>'mp_payment_id' = p_payment_id
       );
      return 'pago_duplicado';
    end if;
    if round(p_amount) <> v_o.total or coalesce(p_currency, '') <> 'ARS' then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      select v_o.event_id, null, 'pago.monto_distinto', 'orders', p_order::text,
             jsonb_build_object('mp_payment_id', p_payment_id, 'monto', p_amount, 'moneda', p_currency, 'total', v_o.total)
       where not exists (
         select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
           and a.action = 'pago.monto_distinto' and a.detail->>'mp_payment_id' = p_payment_id
       );
      return 'monto_distinto';
    end if;
    if v_o.status = 'expirada' then
      for v_i in select * from order_items where order_id = p_order loop
        if not exists (select 1 from batches where id = v_i.batch_id and sold + reserved + v_i.quantity <= quota) then v_ok := false; end if;
      end loop;
      if v_ok then
        begin
          for v_i in select * from order_items where order_id = p_order loop
            update batches set reserved = reserved + v_i.quantity where id = v_i.batch_id;
          end loop;
        exception when sqlstate '22023' then v_ok := false;
        end;
      end if;
      if not v_ok then
        update orders set status = 'anulada', mp_payment_id = p_payment_id where id = p_order;
        insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
        select v_o.event_id, null, 'pago.sin_cupo', 'orders', p_order::text,
               jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'accion', 'devolver el pago')
         where not exists (
           select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
             and a.action = 'pago.sin_cupo' and a.detail->>'mp_payment_id' = p_payment_id
         );
        return 'sin_cupo';
      end if;
      update orders set status = 'pendiente' where id = p_order;
    end if;
    if v_o.status not in ('pendiente', 'expirada') then return 'estado_' || v_o.status; end if;
    perform confirm_payment(p_order, p_payment_id, true);
    return 'aprobado';
  elsif p_status in ('rejected', 'cancelled') then
    if v_o.status = 'pendiente' then perform confirm_payment(p_order, null, false); end if;
    return 'rechazado';
  elsif p_status in ('refunded', 'charged_back') then
    -- Solo el cobro que emitió las entradas puede invalidarlas.
    if v_o.status = 'pagada' and v_o.mp_payment_id = p_payment_id then
      if private.order_has_consumed_value(p_order) then
        v_needs_manual := true;
      else
        update orders set status = 'reembolsada' where id = p_order;
        update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
        update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
        for v_i in select * from order_items where order_id = p_order loop
          update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
        end loop;
      end if;
      if v_needs_manual then
        insert into order_refund_reservations(order_id, payment_id, state)
        values (p_order, p_payment_id, 'manual')
        on conflict (order_id) do update set payment_id = excluded.payment_id, state = 'manual';
      else
        delete from order_refund_reservations where order_id = p_order and payment_id = p_payment_id;
      end if;
    end if;
    insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
    select v_o.event_id, null, 'pago.' || p_status, 'orders', p_order::text,
           jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total,
                              'pago_principal', v_o.mp_payment_id)
     where not exists (
       select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
         and a.action = 'pago.' || p_status and a.detail->>'mp_payment_id' = p_payment_id
     );
    return case when v_needs_manual then 'requiere_ajuste_manual' else 'devuelto' end;
  end if;
  return 'sin_cambios';
end $$;
revoke execute on function public.confirm_mp_payment(uuid, text, text, numeric, text) from public, anon, authenticated;

create or replace function public.mark_order_refunded(p_order uuid, p_actor uuid, p_payment_id text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;
  if v_o.status = 'pagada' and p_payment_id = v_o.mp_payment_id then
    if private.order_has_consumed_value(p_order) then
      raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
    end if;
    update orders set status = 'reembolsada' where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
    delete from order_refund_reservations where order_id = p_order and payment_id = p_payment_id;
  end if;
  update payment_attempts set status = 'refunded', refunded_at = coalesce(refunded_at, now()), updated_at = now()
   where provider = 'mercadopago' and provider_payment_id = p_payment_id and order_id = p_order;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  select v_o.event_id, p_actor, 'pago.devuelto', 'orders', p_order::text,
         jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'comprador', v_o.buyer_name)
   where not exists (
     select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
       and a.action = 'pago.devuelto' and a.detail->>'mp_payment_id' = p_payment_id
   );
  return 'devuelto';
end $$;
revoke execute on function public.mark_order_refunded(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.void_order(p_order uuid, p_refunded boolean default false, p_note text default null) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_new order_status;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede anular compras.' using errcode = '42501'; end if;

  if v_o.status = 'pendiente' then
    perform confirm_payment(p_order, null, false);       -- libera la reserva igual que cuando vence
    update orders set status = 'anulada' where id = p_order;
    v_new := 'anulada';
  elsif v_o.status = 'pagada' then
    if exists (select 1 from order_refund_reservations where order_id = p_order and state = 'manual') then
      raise exception 'Esta compra requiere una liquidación ajustada o manual por un consumo de barra.' using errcode = '22023';
    elsif exists (select 1 from order_refund_reservations where order_id = p_order) then
      raise exception 'Esta compra tiene una devolución en curso.' using errcode = '22023';
    end if;
    if exists (select 1 from tickets where order_id = p_order and status = 'usada') then
      raise exception 'Alguien ya entró con esta compra: no se puede anular.' using errcode = '22023';
    end if;
    if private.order_has_consumed_value(p_order) then
      raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
    end if;
    v_new := case when p_refunded then 'reembolsada'::order_status else 'anulada'::order_status end;
    update orders set status = v_new where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
  else
    raise exception 'Esta compra ya está %.', v_o.status using errcode = '22023';
  end if;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'venta.anulada', 'orders', p_order::text,
          jsonb_build_object('estado', v_new, 'antes', v_o.status, 'devuelta', p_refunded, 'nota', nullif(btrim(coalesce(p_note, '')), ''),
                             'total', v_o.total, 'comprador', v_o.buyer_name));
  return v_new::text;
end $$;
revoke all on function public.void_order(uuid, boolean, text) from public, anon;
grant execute on function public.void_order(uuid, boolean, text) to authenticated;
