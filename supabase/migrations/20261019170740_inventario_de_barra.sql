-- APLICADA en Supabase (versión 20261019170740).
-- Inventario de barra: se cuentan las botellas y cervezas al abrir y al cerrar, y se compara con lo que se vendió.
-- Es lo que detecta el cambio de un trago caro por uno barato: si salieron 10 botellas de Fernet y el sistema vendió 6, faltan 4.
-- Solo se cuentan los productos que el dueño marca ("Se cuenta"). Un producto de "botella x2" gasta 2 unidades por venta (stock_units).
-- Sin borrados: cada conteo queda; para corregir se carga uno nuevo (vale el último).

alter table public.bar_products
  add column track_stock boolean not null default false,
  add column stock_units int not null default 1 check (stock_units between 1 and 24);

create table public.bar_stock_counts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  product_id uuid not null references public.bar_products(id),
  kind text not null check (kind in ('apertura', 'reposicion', 'merma', 'cierre')),
  qty int not null check (qty >= 0 and qty <= 100000),
  note text,
  by uuid not null default auth.uid() references public.profiles(id),
  at timestamptz not null default clock_timestamp(),
  client_ref uuid unique
);
create index bar_stock_counts_product_idx on public.bar_stock_counts (product_id, kind, at desc);
alter table public.bar_stock_counts enable row level security;
create policy bar_stock_counts_owner_read on public.bar_stock_counts for select to authenticated
  using (event_id in (select private.my_owned_events()));

create function private.bar_stock_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'Los conteos de inventario no se modifican: cargá uno nuevo' using errcode = '23514';
end $$;
revoke execute on function private.bar_stock_guard() from public, anon, authenticated;
create trigger bar_stock_guard before update or delete on public.bar_stock_counts
  for each row execute function private.bar_stock_guard();

-- Por producto que se cuenta: lo contado al abrir, lo que entró, lo que se perdió, lo vendido y lo que debería quedar.
-- Lo vendido se toma por la hora real de la venta, entre el conteo de apertura y el de cierre (o hasta ahora).
create function private.bar_stock_rows(p_event uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'categoria', x->>'nombre'), '[]'::jsonb) from (
    select jsonb_build_object('id', p.id, 'nombre', p.name, 'categoria', p.category, 'precio', p.price, 'unidades', p.stock_units,
      'apertura', ap.qty, 'apertura_a', ap.at, 'cierre', ci.qty, 'cierre_a', ci.at,
      'reposiciones', coalesce(rp.q, 0), 'mermas', coalesce(mm.q, 0), 'vendidas', coalesce(sv.q, 0),
      'deberia', case when ap.qty is null then null else ap.qty + coalesce(rp.q, 0) - coalesce(mm.q, 0) - coalesce(sv.q, 0) end,
      'faltan', case when ap.qty is null or ci.qty is null then null else ap.qty + coalesce(rp.q, 0) - coalesce(mm.q, 0) - coalesce(sv.q, 0) - ci.qty end) x
    from bar_products p
    left join lateral (select qty, at from bar_stock_counts where product_id = p.id and kind = 'apertura' order by at desc limit 1) ap on true
    left join lateral (select qty, at from bar_stock_counts where product_id = p.id and kind = 'cierre' order by at desc limit 1) ci on true
    left join lateral (select sum(qty)::int q from bar_stock_counts c where c.product_id = p.id and c.kind = 'reposicion'
      and ap.at is not null and c.at >= ap.at and c.at < coalesce(ci.at, 'infinity'::timestamptz)) rp on true
    left join lateral (select sum(qty)::int q from bar_stock_counts c where c.product_id = p.id and c.kind = 'merma'
      and ap.at is not null and c.at >= ap.at and c.at < coalesce(ci.at, 'infinity'::timestamptz)) mm on true
    left join lateral (select sum((i->>'quantity')::int * p.stock_units)::int q from bar_sales s, jsonb_array_elements(s.items) i
      where s.event_id = p_event and s.voided_at is null and (i->>'product_id')::uuid = p.id
        and ap.at is not null and s.at >= ap.at and s.at < coalesce(ci.at, 'infinity'::timestamptz)) sv on true
   where p.event_id = p_event and p.track_stock) t;
$$;
revoke execute on function private.bar_stock_rows(uuid) from public, anon, authenticated;

create function public.bar_stock_status(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_bar_lead(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return private.bar_stock_rows(p_event);
end $$;
revoke execute on function public.bar_stock_status(uuid) from public, anon;
grant execute on function public.bar_stock_status(uuid) to authenticated;

-- Cargar conteos. p_items = [{ "product_id": "...", "qty": 12, "ref": "<uuid>" }, ...]; repetir un ref no duplica el conteo.
create function public.bar_stock_count(p_event uuid, p_kind text, p_items jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_i jsonb; v_n int := 0; v_p bar_products;
begin
  if auth.uid() is null or not private.is_bar_lead(p_event) then raise exception 'Solo un encargado o un dueño puede contar el inventario.' using errcode = '42501'; end if;
  if p_kind not in ('apertura', 'reposicion', 'merma', 'cierre') then raise exception 'Tipo de conteo inválido.' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 200 then raise exception 'No hay nada para guardar.' using errcode = '22023'; end if;
  for v_i in select value from jsonb_array_elements(p_items) loop
    select * into v_p from bar_products where id = (v_i->>'product_id')::uuid and event_id = p_event and track_stock;
    if not found then raise exception 'Hay un producto que no se cuenta.' using errcode = '22023'; end if;
    if coalesce((v_i->>'qty')::int, -1) not between 0 and 100000 then raise exception 'Revisá las cantidades.' using errcode = '22023'; end if;
    if p_kind in ('reposicion', 'merma') and (v_i->>'qty')::int = 0 then continue; end if;
    insert into bar_stock_counts (event_id, product_id, kind, qty, note, client_ref)
      values (p_event, v_p.id, p_kind, (v_i->>'qty')::int, nullif(btrim(coalesce(p_note, '')), ''), nullif(v_i->>'ref', '')::uuid)
      on conflict (client_ref) do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  if v_n > 0 then
    perform private.audit(p_event, 'barra.inventario', 'bar_stock_counts', p_kind, jsonb_build_object('tipo', p_kind, 'productos', v_n, 'nota', nullif(btrim(coalesce(p_note, '')), '')));
  end if;
  return jsonb_build_object('guardados', v_n);
end $$;
revoke execute on function public.bar_stock_count(uuid, text, jsonb, text) from public, anon;
grant execute on function public.bar_stock_count(uuid, text, jsonb, text) to authenticated;

-- Marcar qué productos se cuentan (solo dueños).
create function public.set_bar_stock_tracking(p_event uuid, p_product uuid, p_track boolean, p_units int default 1) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_units is null or p_units not between 1 and 24 then raise exception 'Las unidades por venta van de 1 a 24.' using errcode = '22023'; end if;
  update bar_products set track_stock = coalesce(p_track, false), stock_units = p_units where id = p_product and event_id = p_event;
  if not found then raise exception 'Ese producto no existe.' using errcode = '22023'; end if;
  perform private.audit(p_event, 'barra.inventario_producto', 'bar_products', p_product::text, jsonb_build_object('se_cuenta', coalesce(p_track, false), 'unidades', p_units));
end $$;
revoke execute on function public.set_bar_stock_tracking(uuid, uuid, boolean, int) from public, anon;
grant execute on function public.set_bar_stock_tracking(uuid, uuid, boolean, int) to authenticated;

-- El control del dueño suma el inventario.
do $d$
declare v text; a text;
begin
  v := replace(pg_get_functiondef('public.bar_control(uuid)'::regprocedure), chr(13), '');
  a := E'    ''retiros'', coalesce((select jsonb_agg(x order by x->>''hora'')';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'bar_control cambió: no se aplica'; end if;
  execute replace(v, a, E'    ''inventario'', private.bar_stock_rows(p_event),\n' || a);
end $d$;
