-- Solo fechas que tienen compras o entradas propias. No depende de la portada
-- ni de que la persona tenga permisos de staff sobre la fecha.
create function public.my_purchase_events() returns table (
  id uuid, name text, venue text, starts_at timestamptz, ends_at timestamptz
) language sql stable security invoker set search_path = '' as $$
  select e.id, e.name, e.venue, e.starts_at, e.ends_at
  from public.events e
  join (
    select event_id from public.orders where buyer_id = (select auth.uid())
    union
    select event_id from public.tickets where owner_id = (select auth.uid()) and status <> 'anulada'
  ) owned on owned.event_id = e.id
  where not e.is_sandbox
  order by e.starts_at desc, e.id
$$;
revoke all on function public.my_purchase_events() from public, anon;
grant execute on function public.my_purchase_events() to authenticated;
