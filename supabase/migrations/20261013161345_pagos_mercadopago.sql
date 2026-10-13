-- =============================================================================
-- APLICADA en Supabase el 13/10/2026 (versión 20261013161345) · Venta online con Mercado Pago
--
-- create_order (revisada a fondo antes de abrirla al navegador):
--   · cantidades enteras de 1 al máximo por compra, sumadas por tipo de entrada;
--   · datos del comprador válidos (nombre, DNI de 7–8 números, mail);
--   · AFORO: nunca se reserva por encima de la capacidad del evento (bloqueo por evento);
--   · máximo 3 órdenes pendientes por persona (nadie acapara cupo sin pagar);
--   · con el evento en borrador solo puede comprar el equipo (para la compra de prueba);
--   · precio y cargo salen de la base, nunca del navegador.
-- confirm_mp_payment: la llama SOLO la función mp-webhook (service_role) después de
--   consultar el pago a Mercado Pago. Verifica monto y moneda, es idempotente y
--   cubre pagos que llegan tarde (si ya no hay cupo, la orden queda para devolver).
-- expire_reservations cada minuto (pg_cron): libera lo no pagado a los 15 minutos.
-- my_ticket_secrets: cada persona obtiene la clave de SUS entradas para mostrar su QR.
-- =============================================================================

create or replace function public.create_order(p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text default null, p_coupon text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_order uuid := gen_random_uuid();
  v_uid uuid := auth.uid();
  v_ev events;
  v_line record; v_type ticket_types; v_batch batches;
  v_sub int := 0; v_fees int := 0; v_disc int := 0; v_people int := 0; v_used int;
  v_promoter uuid; v_coupon coupons;
  v_name text := btrim(coalesce(p_buyer->>'name', ''));
  v_dni text := regexp_replace(coalesce(p_buyer->>'dni', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_buyer->>'email', '')));
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión para comprar.' using errcode = '28000'; end if;
  if length(v_name) < 3 then raise exception 'Escribí tu nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Elegí al menos una entrada.' using errcode = '22023'; end if;

  -- Bloqueo del evento: las compras simultáneas se ordenan y el aforo no se pasa nunca.
  select * into v_ev from events where id = p_event for update;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  if v_ev.status <> 'en_venta' and not (v_ev.status = 'borrador' and exists (
       select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.active and r.role <> 'cliente')) then
    raise exception 'La venta no está abierta.' using errcode = '22023';
  end if;
  if exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No podemos procesar esta compra. Escribinos si creés que es un error.' using errcode = '42501';
  end if;
  if (select count(*) from orders where event_id = p_event and buyer_id = v_uid and status = 'pendiente') >= 3 then
    raise exception 'Ya tenés compras sin terminar. Pagalas o esperá 15 minutos a que se liberen.' using errcode = '22023';
  end if;

  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active);

  insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status,
                      subtotal, fees, total, reserved_until, created_by)
  values (v_order, p_event, v_uid, v_name, v_dni, v_email, v_promoter, 'online', 'pendiente',
          0, 0, 0, now() + make_interval(mins => coalesce((v_ev.settings->>'reservation_minutes')::int, 15)), v_uid);

  -- Personas ya vendidas o reservadas en todo el evento (para el aforo)
  select coalesce(sum((b.sold + b.reserved) * t.people_per_unit), 0) into v_used
    from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event;

  for v_line in
    select (x->>'ticket_type_id')::uuid as type_id, sum((x->>'quantity')::numeric) as qty
      from jsonb_array_elements(p_items) x group by 1
  loop
    if v_line.qty is null or v_line.qty <> trunc(v_line.qty) or v_line.qty < 1 then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_type from ticket_types where id = v_line.type_id and event_id = p_event;
    if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
    if v_line.qty > v_type.max_per_order then raise exception 'Podés comprar hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;

    select * into v_batch from batches
     where ticket_type_id = v_type.id and sold + reserved < quota
       and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
     order by sort_order limit 1 for update;
    if not found then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;
    if v_batch.quota - v_batch.sold - v_batch.reserved < v_line.qty then
      raise exception 'Quedan % de % en esta tanda.', v_batch.quota - v_batch.sold - v_batch.reserved, v_type.name using errcode = '22023';
    end if;
    v_people := v_people + v_line.qty::int * v_type.people_per_unit;
    if v_used + v_people > v_ev.capacity then
      raise exception 'No quedan lugares: se llegó al aforo del evento.' using errcode = '22023';
    end if;

    update batches set reserved = reserved + v_line.qty::int where id = v_batch.id;
    insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee)
    values (v_order, v_batch.id, v_type.id, v_line.qty::int, v_batch.price, v_batch.service_fee);
    v_sub  := v_sub  + v_batch.price * v_line.qty::int;
    v_fees := v_fees + v_batch.service_fee * v_line.qty::int;
  end loop;

  if p_coupon is not null and btrim(p_coupon) <> '' then
    select * into v_coupon from coupons where event_id = p_event and lower(code) = lower(btrim(p_coupon)) and active and uses < max_uses for update;
    if not found then raise exception 'El cupón no es válido o ya se usó.' using errcode = '22023'; end if;
    v_disc := case when v_coupon.kind = 'porcentaje' then (v_sub * least(v_coupon.value, 100)) / 100 else least(v_coupon.value, v_sub) end;
    update orders set coupon_code = v_coupon.code where id = v_order;
  end if;

  update orders set subtotal = v_sub - v_disc, fees = v_fees, total = v_sub - v_disc + v_fees where id = v_order;
  if (select total from orders where id = v_order) <= 0 then raise exception 'El total tiene que ser mayor a 0.' using errcode = '22023'; end if;
  return v_order;
end $$;
revoke execute on function public.create_order(uuid, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.create_order(uuid, jsonb, jsonb, text, text) to authenticated;

-- Pago informado por Mercado Pago (solo service_role, desde la función mp-webhook)
create or replace function public.confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_o orders; v_i order_items; v_ok boolean := true;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;

  if p_status = 'approved' then
    if v_o.status = 'pagada' then return 'repetido'; end if;
    if round(p_amount) <> v_o.total or coalesce(p_currency, '') <> 'ARS' then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'pago.monto_distinto', 'orders', p_order::text, jsonb_build_object('mp_payment_id', p_payment_id, 'monto', p_amount, 'moneda', p_currency, 'total', v_o.total));
      return 'monto_distinto';
    end if;
    if v_o.status = 'expirada' then
      -- Pagó después de que venció la reserva: si todavía hay cupo, se le da; si no, queda para devolver.
      for v_i in select * from order_items where order_id = p_order loop
        if not exists (select 1 from batches where id = v_i.batch_id and sold + reserved + v_i.quantity <= quota) then v_ok := false; end if;
      end loop;
      if not v_ok then
        update orders set status = 'anulada', mp_payment_id = p_payment_id where id = p_order;
        insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
        values (v_o.event_id, null, 'pago.sin_cupo', 'orders', p_order::text, jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'accion', 'devolver el pago'));
        return 'sin_cupo';
      end if;
      for v_i in select * from order_items where order_id = p_order loop
        update batches set reserved = reserved + v_i.quantity where id = v_i.batch_id;
      end loop;
      update orders set status = 'pendiente' where id = p_order;
    end if;
    if v_o.status not in ('pendiente', 'expirada') then return 'estado_' || v_o.status; end if;
    perform confirm_payment(p_order, p_payment_id, true);
    return 'aprobado';
  elsif p_status in ('rejected', 'cancelled') then
    if v_o.status = 'pendiente' then perform confirm_payment(p_order, null, false); end if;
    return 'rechazado';
  elsif p_status in ('refunded', 'charged_back') then
    if v_o.status = 'pagada' then
      update orders set status = 'reembolsada' where id = p_order;
      update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
      for v_i in select * from order_items where order_id = p_order loop
        update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
      end loop;
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'pago.' || p_status, 'orders', p_order::text, jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total));
    end if;
    return 'devuelto';
  end if;
  return 'sin_cambios';
end $$;
revoke execute on function public.confirm_mp_payment(uuid, text, text, numeric, text) from public, anon, authenticated;

-- Guarda la preferencia de pago creada por crear-pago (solo service_role)
create or replace function public.set_order_preference(p_order uuid, p_preference text) returns void
language sql security definer set search_path = public, extensions as $$
  update orders set mp_preference_id = p_preference where id = p_order and status = 'pendiente';
$$;
revoke execute on function public.set_order_preference(uuid, text) from public, anon, authenticated;

-- QR: cada persona obtiene la clave de SUS entradas válidas (nadie más)
create or replace function public.my_ticket_secrets() returns table (ticket_id uuid, secret text)
language sql stable security definer set search_path = public, extensions as $$
  select s.ticket_id, s.secret from ticket_secrets s join tickets t on t.id = s.ticket_id
   where t.owner_id = auth.uid() and t.status = 'valida';
$$;
revoke execute on function public.my_ticket_secrets() from public, anon;
grant execute on function public.my_ticket_secrets() to authenticated;

-- Liberar reservas vencidas cada minuto
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('liberar-reservas', '* * * * *', $job$select public.expire_reservations()$job$);
  end if;
end $do$;
