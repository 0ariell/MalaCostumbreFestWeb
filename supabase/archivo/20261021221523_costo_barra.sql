-- APLICADA en Supabase (versión 20261021221523).
-- Barra: cuánto nos sale cada bebida cerrada (botellas, combos de botella, cervezas) y la ganancia de lo vendido.
-- El costo vive en una tabla aparte que solo ven los dueños: la carta (bar_products) la puede leer cualquiera desde la web.
-- "Cobrado" de cada producto descuenta, en proporción, los beneficios de esa venta. Las ventas anuladas no cuentan. Sin borrados.

create table public.bar_product_costs (
  product_id uuid primary key references public.bar_products(id),
  event_id uuid not null references public.events(id),
  unit_cost int check (unit_cost >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index bar_product_costs_event_idx on public.bar_product_costs (event_id);
alter table public.bar_product_costs enable row level security;
create policy bar_product_costs_owner_read on public.bar_product_costs for select to authenticated
  using ((select private.is_owner(event_id)));
revoke insert, update on public.bar_product_costs from anon, authenticated;

-- Cargar o sacar (null) lo que nos sale un producto. Solo dueños.
create function public.set_bar_product_cost(p_product uuid, p_cost int) returns void
language plpgsql security definer set search_path = public as $$
declare v_ev uuid; v_name text; v_old int;
begin
  select event_id, name into v_ev, v_name from bar_products where id = p_product;
  if v_ev is null then raise exception 'Ese producto no existe.' using errcode = '22023'; end if;
  if auth.uid() is null or not private.is_owner(v_ev) then raise exception 'Solo un dueño puede cargar costos.' using errcode = '42501'; end if;
  if p_cost is not null and (p_cost < 0 or p_cost > 100000000) then raise exception 'Revisá el costo.' using errcode = '22023'; end if;
  select unit_cost into v_old from bar_product_costs where product_id = p_product;
  insert into bar_product_costs (product_id, event_id, unit_cost) values (p_product, v_ev, p_cost)
    on conflict (product_id) do update set unit_cost = excluded.unit_cost, updated_at = now(), updated_by = auth.uid();
  perform private.audit(v_ev, 'barra.costo', 'bar_product', p_product::text, jsonb_build_object('producto', v_name, 'antes', v_old, 'ahora', p_cost));
end $$;
revoke all on function public.set_bar_product_cost(uuid, int) from public, anon;
grant execute on function public.set_bar_product_cost(uuid, int) to authenticated;

-- Costo, cobrado y ganancia de las bebidas cerradas: total, por producto y por caja.
create function public.bar_margin(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  with sales as (
    select s.id, s.shift_id, s.station, s.by, s.total, s.items,
      coalesce((select sum((i->>'quantity')::numeric * (i->>'unit_price')::numeric) from jsonb_array_elements(s.items) i), 0) as list_total
      from bar_sales s where s.event_id = p_event and s.voided_at is null
  ), lines as (
    select sa.shift_id, sa.station, sa.by, (i->>'product_id')::uuid as product_id, (i->>'quantity')::int as qty,
      -- Lo cobrado de verdad: si la venta tuvo un beneficio, se reparte en proporción entre sus productos.
      case when sa.list_total > 0 then (i->>'quantity')::numeric * (i->>'unit_price')::numeric * sa.total / sa.list_total else 0 end as charged
      from sales sa, jsonb_array_elements(sa.items) i
  ), closed as (
    select l.*, c.unit_cost, p.name from lines l join bar_product_costs c on c.product_id = l.product_id and c.unit_cost is not null
      join bar_products p on p.id = l.product_id
  )
  select jsonb_build_object(
    'cobrado', coalesce((select round(sum(charged))::bigint from closed), 0),
    'costo', coalesce((select sum(qty::bigint * unit_cost) from closed), 0),
    'unidades', coalesce((select sum(qty) from closed), 0),
    'productos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', name, 'vendidas', q, 'cobrado', ch, 'costo', co, 'costo_unidad', uc) order by ch - co desc, name)
        from (select product_id id, name, unit_cost uc, sum(qty) q, round(sum(charged))::bigint ch, sum(qty::bigint * unit_cost) co from closed group by 1, 2, 3) x), '[]'::jsonb),
    'por_caja', coalesce((select jsonb_agg(jsonb_build_object('caja', shift_id, 'barra', station, 'barman', who, 'cobrado', ch, 'costo', co) order by station, who)
        from (select c.shift_id, coalesce(c.station, 'Barra') station, coalesce(u.name, 'Sin nombre') who, round(sum(c.charged))::bigint ch, sum(c.qty::bigint * c.unit_cost) co
                from closed c left join profiles u on u.id = c.by group by 1, 2, 3) x), '[]'::jsonb),
    'sin_costo', coalesce((select jsonb_agg(p.name order by p.name) from bar_products p
        where p.event_id = p_event and p.track_stock and not exists (select 1 from bar_product_costs c where c.product_id = p.id and c.unit_cost is not null)), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;
revoke all on function public.bar_margin(uuid) from public, anon;
grant execute on function public.bar_margin(uuid) to authenticated;
