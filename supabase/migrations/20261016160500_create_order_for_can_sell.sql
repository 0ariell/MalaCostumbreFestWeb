-- =============================================================================
-- create_order_for: rechaza códigos de pública con can_sell = false
--
-- Si un comprador usa el código/link de una pública deshabilitada, el servidor
-- rechaza la atribución con un mensaje claro. La compra sin código sigue
-- funcionando normalmente.
-- =============================================================================

create or replace function public.create_order_for(p_user uuid, p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text default null, p_coupon text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_order uuid := gen_random_uuid();
  v_uid uuid := p_user;
  v_owner boolean;
  v_ev events;
  v_line record; v_type ticket_types; v_batch batches;
  v_sub int := 0; v_fees int := 0; v_disc int := 0; v_all_free boolean := true; v_need int; v_take int;
  v_promoter uuid; v_coupon coupons;
  v_name text := btrim(coalesce(p_buyer->>'name', ''));
  v_dni text := regexp_replace(coalesce(p_buyer->>'dni', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_buyer->>'email', '')));
  v_vibe text := nullif(p_buyer->>'vibe', '');
  v_can_sell boolean;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión para comprar.' using errcode = '28000'; end if;
  if length(v_name) < 3 then raise exception 'Escribí tu nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if v_vibe is not null and v_vibe not in ('cornudo', 'infiel') then v_vibe := null; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Elegí al menos una entrada.' using errcode = '22023'; end if;

  select * into v_ev from events where id = p_event for update;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  select exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.role = 'owner' and r.active) into v_owner;
  if not v_owner and v_ev.status::text <> 'en_venta' and not (v_ev.status::text in ('borrador', 'pausada') and exists (
       select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.active and r.role <> 'cliente')) then
    raise exception 'La venta no está abierta.' using errcode = '22023';
  end if;
  if not v_owner and exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No podemos procesar esta compra. Escribinos si creés que es un error.' using errcode = '42501';
  end if;
  if not v_owner and (select count(*) from orders where event_id = p_event and buyer_id = v_uid and status = 'pendiente') >= 3 then
    raise exception 'Ya tenés compras sin terminar. Pagalas o esperá a que se liberen.' using errcode = '22023';
  end if;

  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active);

  -- NUEVO: si el código existe pero la pública tiene ventas deshabilitadas, rechazar.
  if v_promoter is not null then
    select can_sell into v_can_sell from promoters where user_id = v_promoter and event_id = p_event;
    if not v_can_sell then
      raise exception 'El código de vendedor ya no está activo. Pedile a tu pública uno nuevo o seguí sin código.' using errcode = '42501';
    end if;
  end if;

  insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status,
                      subtotal, fees, total, reserved_until, created_by, short_code, vibe)
  values (v_order, p_event, v_uid, v_name, v_dni, v_email, v_promoter, 'online', 'pendiente',
          0, 0, 0, now() + make_interval(mins => coalesce((v_ev.settings->>'reservation_minutes')::int, 15)), v_uid,
          private.new_short_code(), v_vibe);

  for v_line in
    select (x->>'ticket_type_id')::uuid as type_id, sum((x->>'quantity')::numeric) as qty
      from jsonb_array_elements(p_items) x group by 1
  loop
    if v_line.qty is null or v_line.qty <> trunc(v_line.qty) or v_line.qty < 1 then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_type from ticket_types where id = v_line.type_id and event_id = p_event and active and sellable;
    if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
    if not v_owner and v_line.qty > v_type.max_per_order then raise exception 'Podés comprar hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;

    v_need := v_line.qty::int;
    for v_batch in select * from batches
       where ticket_type_id = v_type.id and sold + reserved < quota
         and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
       order by sort_order for update
    loop
      exit when v_need = 0;
      if v_batch.free then
        if not v_owner and (v_need > coalesce(v_batch.max_per_dni, 1) or coalesce((
             select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
              where i.batch_id = v_batch.id and o.status in ('pendiente', 'pagada')
                and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + v_need > coalesce(v_batch.max_per_dni, 1)) then
          raise exception 'El QR gratis es uno por persona y ya tenés el tuyo.' using errcode = '22023';
        end if;
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        if v_take < v_need then raise exception 'Quedan % QR gratis.', v_take using errcode = '22023'; end if;
      else
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        v_all_free := false;
      end if;
      update batches set reserved = reserved + v_take where id = v_batch.id;
      insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee)
      values (v_order, v_batch.id, v_type.id, v_take,
              case when v_batch.free then 0 else v_batch.price end, case when v_batch.free then 0 else v_batch.service_fee end);
      if not v_batch.free then
        v_sub  := v_sub  + v_batch.price * v_take;
        v_fees := v_fees + v_batch.service_fee * v_take;
      end if;
      v_need := v_need - v_take;
      exit when v_batch.free;
    end loop;
    if v_need = v_line.qty then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;
    if v_need > 0 then raise exception 'Quedan % de %.', v_line.qty - v_need, v_type.name using errcode = '22023'; end if;
  end loop;

  if p_coupon is not null and btrim(p_coupon) <> '' then
    select * into v_coupon from coupons where event_id = p_event and lower(code) = lower(btrim(p_coupon)) and active and uses < max_uses for update;
    if not found then raise exception 'El cupón no es válido o ya se usó.' using errcode = '22023'; end if;
    v_disc := case when v_coupon.kind = 'porcentaje' then (v_sub * least(v_coupon.value, 100)) / 100 else least(v_coupon.value, v_sub) end;
    update orders set coupon_code = v_coupon.code where id = v_order;
  end if;

  update orders set subtotal = v_sub - v_disc, fees = v_fees, total = v_sub - v_disc + v_fees,
                    pay_method = case when v_all_free then 'gratis' else pay_method end
   where id = v_order;
  if (select total from orders where id = v_order) <= 0 and not v_all_free then raise exception 'El total tiene que ser mayor a 0.' using errcode = '22023'; end if;
  return v_order;
end $$;
revoke execute on function public.create_order_for(uuid, uuid, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.create_order_for(uuid, uuid, jsonb, jsonb, text, text) to service_role;
