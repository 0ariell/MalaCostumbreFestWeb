-- APLICADA en Supabase (versión 20261119200336).
-- "Mandarme uno de prueba" igual a un aviso real (pedido del dueño, 19/11/2026): título 💸, dos líneas, la fecha próxima
-- con su portada y su total de entradas. Solo a mis celulares. Solo reemplaza push_test; no toca datos.
create or replace function public.push_test() returns void
language plpgsql security definer set search_path = public as $$
declare v_ev events; v_count int;
begin
  if auth.uid() is null or not private.is_any_owner() then raise exception 'Solo los dueños reciben avisos.' using errcode = '42501'; end if;
  if not exists (select 1 from push_subscriptions where user_id = auth.uid() and disabled_at is null) then
    raise exception 'Primero activá los avisos en este celular.' using errcode = '22023';
  end if;
  -- La próxima fecha abierta de la que soy dueño (para la imagen y el total).
  select e.* into v_ev from events e
   where e.id in (select private.open_events()) and private.is_owner(e.id)
   order by e.starts_at limit 1;
  if v_ev.id is not null then
    select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) into v_count
      from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_ev.id and t.archived_at is null;
  end if;
  insert into push_outbox (only_user, event_id, title, body, url) values (
    auth.uid(), v_ev.id, '💸 Venta · $20.000 (prueba)',
    '2× ENTRADA GENERAL · Lucía Fernández · pública Tomi' || E'\n' ||
      coalesce(v_ev.venue || ' ' || to_char(v_ev.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ' · llevás ' || v_count || ' entradas',
               'Así te va a llegar cada entrada vendida o QR entregado.'),
    '/panel/ventas');
  perform private.push_kick();
end $$;
revoke all on function public.push_test() from public, anon;
grant execute on function public.push_test() to authenticated;
