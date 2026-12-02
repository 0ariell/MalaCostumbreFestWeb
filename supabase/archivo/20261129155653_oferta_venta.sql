-- Oferta pública por tanda y en unidades comprables. El comprador aún puede
-- tener límites personales (DNI, cupón o cuenta) que se validan al reservar.
create function public.event_sale_offer(p_event uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with event as (
    select e.* from public.events e
    where e.id = p_event and not e.is_sandbox
      and e.status in ('en_venta', 'pausada', 'agotado')
      and (e.settings->>'web_hidden') is distinct from 'true'
      and coalesce(private.public_wait_until(e.settings) <= now(), true)
  ), occupancy as (
    select coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit), 0) as total,
      coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit) filter (where t.sector = 'vip'), 0) as vip,
      coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit) filter (where t.sector = 'comun'), 0) as common
    from event e join public.ticket_types t on t.event_id = e.id join public.batches b on b.ticket_type_id = t.id
  ), rows as (
    select t.id as type_id, b.id as batch_id, b.price, b.service_fee, b.free,
      case when b.id is null or e.status <> 'en_venta' or now() >= private.event_end(e.starts_at, e.ends_at) then 0
      else greatest(0, least(t.max_per_order, b.quota - b.sold - b.reserved,
        floor((e.capacity - o.total) / greatest(1, t.people_per_unit)),
        floor((coalesce(nullif(e.settings->'sector_capacity'->>t.sector, '')::numeric, e.capacity)
          - case when t.sector = 'vip' then o.vip else o.common end) / greatest(1, t.people_per_unit)),
        case when b.free then coalesce(b.max_per_dni, 1) else t.max_per_order end)) end as max_units,
      case when now() >= private.event_end(e.starts_at, e.ends_at) then 'finalizada'
        when e.status = 'pausada' then 'pausada'
        when e.status = 'agotado' or t.sold_outside then 'agotada'
        when b.id is null then 'sin_tanda' end as reason
    from event e cross join occupancy o join public.ticket_types t on t.event_id = e.id
    left join lateral (
      select * from public.batches b
      where b.ticket_type_id = t.id and not t.sold_outside
        and b.quota > b.sold + b.reserved
        and (b.opens_at is null or b.opens_at <= now())
        and (b.closes_at is null or b.closes_at > now())
      order by b.sort_order, b.id limit 1
    ) b on true
    where t.active and t.sellable and t.archived_at is null
  )
  select case when not exists (select 1 from event) then null
    else coalesce((select jsonb_agg(jsonb_build_object(
      'typeId', type_id, 'batchId', batch_id, 'maxUnits', max_units,
      'price', case when free then 0 else price end,
      'fee', case when free then 0 else service_fee end,
      'reason', coalesce(reason, case when max_units = 0 then 'sin_cupo' end)
    ) order by type_id) from rows), '[]'::jsonb)
  end
$$;
revoke all on function public.event_sale_offer(uuid) from public;
grant execute on function public.event_sale_offer(uuid) to anon, authenticated, service_role;

-- Serializa la reserva online con set_sold_outside sobre la misma mesa.
do $$
declare
  definition text := pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure);
  anchor text := '    if not found then raise exception ''Tipo de entrada inválido.'' using errcode = ''22023''; end if;';
begin
  if length(definition) - length(replace(definition, anchor, '')) <> length(anchor) then
    raise exception 'Cambió create_order_for, revisar el bloqueo del producto.';
  end if;
  execute replace(definition, anchor, anchor || E'\n    perform 1 from public.ticket_types where id = v_type.id for share;');
end $$;
