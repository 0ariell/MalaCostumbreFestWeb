-- Plan de escalado F5.3 (parte 2): Ventas pide a la base solo la página que muestra, en vez de leer "toda la base".
-- Corre con los permisos de quien llama (security invoker): las compras que devuelve son las que la regla de
-- visibilidad de `orders` ("ordenes visibles") ya le deja ver; no abre ningún acceso nuevo.
-- Mismas cuentas que la pantalla (src/components/panel/sections/Ventas.tsx):
--   alcance = compras de la fecha con pública dentro de `p_promoters` (null = todas las que ve);
--   grupos: pagada = confirmadas; pendiente = pendientes; anulada, reembolsada, expirada = anuladas;
--   sin filtro de estado, las pendientes solo se listan si `p_owner` (las ve el dueño; igual quedan sujetas a RLS);
--   filtros: tipo de entrada (algún renglón), pública ('-' = directo, sin pública), búsqueda en nombre, DNI, mail y número;
--   los números de arriba (`paid`) y los conteos por estado son del alcance entero: no cambian al buscar ni al filtrar.
-- Orden: más nuevas primero (created_at, id). Páginas: `p_limit` (máx. 500) y, para seguir, el cursor `next`.
-- Volver atrás: drop function if exists public.sales_page(uuid, uuid[], text, boolean, uuid, text, text, timestamptz, uuid, integer);

create or replace function public.sales_page(
  p_event uuid,
  p_promoters uuid[] default null,
  p_status text default '',
  p_owner boolean default false,
  p_type uuid default null,
  p_promoter text default '',
  p_q text default '',
  p_after_created timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 30
) returns jsonb
language plpgsql stable security invoker
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 500);
  v_q text := lower(coalesce(p_q, ''));
  v_status text := coalesce(p_status, '');
  v_promoter text := coalesce(p_promoter, '');
  v_out jsonb;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para ver las ventas.' using errcode = '42501';
  end if;
  if v_status not in ('', 'confirmadas', 'pendientes', 'anuladas') then
    raise exception 'Estado desconocido.' using errcode = '22023';
  end if;
  if v_promoter <> '' and v_promoter <> '-' and v_promoter !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'Pública desconocida.' using errcode = '22023';
  end if;
  -- La búsqueda es literal: % y _ no son comodines.
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');

  with scope as (
    -- Alcance: lo que ve según RLS, de esta fecha y de las públicas pedidas.
    select o.id, o.created_at, o.status, o.promoter_id, o.total, coalesce(o.balance_paid, 0) as balance_paid,
           o.pay_method, o.balance_pay_method,
           case o.status when 'pagada' then 'confirmadas' when 'pendiente' then 'pendientes' else 'anuladas' end as grp,
           lower(o.buyer_name || ' ' || o.buyer_dni || ' ' || o.buyer_email || ' ' || o.id::text) as haystack
      from orders o
     where o.event_id = p_event
       and (p_promoters is null or o.promoter_id = any(p_promoters))
  ), head as (
    select jsonb_build_object(
      'counts', jsonb_build_object(
        'confirmadas', count(*) filter (where grp = 'confirmadas'),
        'pendientes', count(*) filter (where grp = 'pendientes'),
        'anuladas', count(*) filter (where grp = 'anuladas')),
      'paid', jsonb_build_object(
        'count', count(*) filter (where status = 'pagada'),
        'gross', coalesce(sum(total + balance_paid) filter (where status = 'pagada'), 0),
        'mp', coalesce(sum(total) filter (where status = 'pagada' and coalesce(pay_method, 'mp') = 'mp'), 0),
        'transfer', coalesce(sum(case when pay_method = 'transferencia' then total else 0 end
                                 + case when balance_pay_method = 'transferencia' then balance_paid else 0 end)
                             filter (where status = 'pagada'), 0),
        'cash', coalesce(sum(balance_paid) filter (where status = 'pagada' and balance_pay_method = 'efectivo'), 0))) as j
      from scope
  ), matched as (
    -- Lo que coincide con los filtros.
    select s.id, s.created_at from scope s
     where (case when v_status = '' then s.status <> 'pendiente' or coalesce(p_owner, false) else s.grp = v_status end)
       and (p_type is null or exists (select 1 from order_items i where i.order_id = s.id and i.ticket_type_id = p_type))
       and (v_promoter = '' or (v_promoter = '-' and s.promoter_id is null) or (v_promoter <> '-' and s.promoter_id = v_promoter::uuid))
       and (v_q = '' or s.haystack like '%' || v_q || '%')
  ), page as (
    -- La página, con una de más para saber si hay siguiente.
    select m.id, m.created_at, row_number() over (order by m.created_at desc, m.id desc) as n
      from (select * from matched m
             where p_after_created is null
                or (m.created_at, m.id) < (p_after_created, coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
             order by m.created_at desc, m.id desc
             limit v_limit + 1) m
  )
  select (select j from head) || jsonb_build_object(
    'matching', (select count(*) from matched),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(o) || jsonb_build_object('items', coalesce((
          select jsonb_agg(to_jsonb(i) - 'updated_at' order by i.batch_id) from order_items i where i.order_id = o.id), '[]'::jsonb))
        order by p.n)
        from page p join orders o on o.id = p.id where p.n <= v_limit), '[]'::jsonb),
    'next', (select jsonb_build_object('created', p.created_at, 'id', p.id) from page p
              where p.n = v_limit and exists (select 1 from page z where z.n = v_limit + 1)),
    'at', now())
  into v_out;
  return v_out;
end $$;

revoke all on function public.sales_page(uuid, uuid[], text, boolean, uuid, text, text, timestamptz, uuid, integer) from public, anon;
grant execute on function public.sales_page(uuid, uuid[], text, boolean, uuid, text, text, timestamptz, uuid, integer) to authenticated;
