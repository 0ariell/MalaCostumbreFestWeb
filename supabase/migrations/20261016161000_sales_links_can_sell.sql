-- =============================================================================
-- create_sales_link / create_sales_link_order_for: verifica can_sell
--
-- Una pública deshabilitada no puede crear nuevos links especiales, ni convertir
-- tokens existentes en órdenes. Los links anteriores ya creados siguen en la tabla
-- pero create_sales_link_order_for rechaza usarlos si la pública está deshabilitada.
-- =============================================================================

create or replace function public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_t ticket_types; v_b batches; v_i jsonb; v_q int; v_deposit int;
  v_total int := 0; v_now int := 0; v_items jsonb := '[]'; v_token uuid; v_seen uuid[] := '{}';
  v_can_sell boolean;
begin
  if v_uid is null or not (
    private.is_owner(p_event)
    or (p_promoter = v_uid and (private.has_role(p_event,'rrpp') or private.has_role(p_event,'organizador')))
    or (private.has_role(p_event,'organizador') and exists(select 1 from event_roles where event_id=p_event and user_id=p_promoter and parent_id=v_uid and role='rrpp' and active))
  ) then raise exception 'No podés crear links para esta pública.' using errcode='42501'; end if;

  -- NUEVO: la pública debe tener ventas habilitadas
  select can_sell into v_can_sell from promoters where user_id = p_promoter and event_id = p_event;
  if not v_can_sell then
    raise exception 'Esta pública tiene las ventas deshabilitadas. Pedile al dueño que las reactive.' using errcode='42501';
  end if;

  if not exists(select 1 from promoters p join event_roles r on r.event_id=p.event_id and r.user_id=p.user_id
    where p.event_id=p_event and p.user_id=p_promoter and r.active and r.role in ('rrpp','organizador')) then
    raise exception 'La pública no tiene un código activo.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Elegí entre 1 y 20 productos.'; end if;
  for v_i in select value from jsonb_array_elements(p_items) loop
    select * into v_t from ticket_types where id=(v_i->>'ticketTypeId')::uuid and event_id=p_event and archived_at is null and sellable;
    if not found then raise exception 'Producto no disponible.'; end if;
    if v_t.id=any(v_seen) then raise exception 'Producto repetido.'; end if;
    v_seen := array_append(v_seen,v_t.id);
    v_q := (v_i->>'quantity')::int;
    if v_q is null or v_q < 1 or v_q > least(100,v_t.max_per_order) then raise exception 'Cantidad inválida.'; end if;
    select * into v_b from batches where ticket_type_id=v_t.id and quota-sold-reserved >= v_q
      and (opens_at is null or opens_at<=now()) and (closes_at is null or closes_at>now()) order by sort_order limit 1;
    if not found or v_b.free then raise exception 'La seña requiere un producto con precio y cupo disponible.'; end if;
    v_deposit := coalesce((v_i->>'deposit')::int,v_b.price+v_b.service_fee);
    if v_deposit < v_b.price+v_b.service_fee and v_t.kind not in ('mesa','vip') then raise exception 'Solo mesas y vouchers VIP admiten señas.'; end if;
    if v_deposit <= v_b.service_fee or v_deposit > v_b.price+v_b.service_fee then raise exception 'La seña debe superar el cargo de servicio y no exceder el precio.'; end if;
    v_total := v_total+(v_b.price+v_b.service_fee)*v_q;
    v_now := v_now+v_deposit*v_q;
    v_items := v_items || jsonb_build_array(jsonb_build_object('ticketTypeId',v_t.id,'quantity',v_q,'name',v_t.name,'fullAmount',(v_b.price+v_b.service_fee)*v_q));
  end loop;
  insert into sales_links(event_id,promoter_id,created_by,items,full_total,pay_now)
    values(p_event,p_promoter,v_uid,v_items,v_total,v_now) returning token into v_token;
  perform private.audit(p_event,'seña.link','sales_link',v_token::text,jsonb_build_object('total',v_total,'ahora',v_now));
  return v_token;
end $$;
revoke all on function public.create_sales_link(uuid,uuid,jsonb) from public,anon;
grant execute on function public.create_sales_link(uuid,uuid,jsonb) to authenticated;

create or replace function public.create_sales_link_order_for(p_user uuid,p_token uuid,p_buyer jsonb) returns uuid
language plpgsql security definer set search_path = public,extensions as $$
declare v_l sales_links; v_id uuid; v_full int; v_items jsonb; v_slug text; v_can_sell boolean;
begin
  select * into v_l from sales_links where token=p_token for update;
  if not found or v_l.expires_at<=now() then raise exception 'Este link venció.'; end if;
  if v_l.order_id is not null then raise exception 'Este link ya tiene una compra. Revisá Mis entradas o pedí uno nuevo.'; end if;

  -- NUEVO: la pública del token debe tener ventas habilitadas
  select can_sell into v_can_sell from promoters where user_id = v_l.promoter_id and event_id = v_l.event_id;
  if not v_can_sell then
    raise exception 'La pública de este link tiene las ventas deshabilitadas. Pedí uno nuevo al dueño.' using errcode='42501';
  end if;

  select slug into v_slug from promoters where event_id=v_l.event_id and user_id=v_l.promoter_id;
  select jsonb_agg(jsonb_build_object('ticket_type_id',x->>'ticketTypeId','quantity',(x->>'quantity')::int)) into v_items from jsonb_array_elements(v_l.items) x;
  v_id := create_order_for(p_user,v_l.event_id,v_items,p_buyer || jsonb_build_object('sales_link_token',v_l.token),v_slug,null);
  select total into v_full from orders where id=v_id for update;
  if v_full<>v_l.full_total then raise exception 'Cambió el precio. Pedí un nuevo link antes de pagar.'; end if;
  update orders set contract_total=v_full, subtotal=v_l.pay_now-fees,total=v_l.pay_now where id=v_id;
  update sales_links set order_id=v_id where token=p_token;
  return v_id;
end $$;
revoke all on function public.create_sales_link_order_for(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.create_sales_link_order_for(uuid,uuid,jsonb) to service_role;
