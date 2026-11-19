-- APLICADA en Supabase (versión 20261119194710).
-- Avisos al celular más claros (pedido del dueño, 19/11/2026): título según el tipo (💸 venta, 🎟️ QR gratis, 🎁 regalo),
-- segunda línea con la fecha y cuántas entradas lleva, y la portada de la fecha como imagen grande.
-- Solo reemplaza la función que arma los avisos; no toca datos.
create or replace function public.push_worker_batch() returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select q.id,
      coalesce(q.title, case
        when o.pay_method = 'beneficio' then '🎁 Regalo entregado'
        when o.total <= 0 then '🎟️ QR gratis entregado'
        else '💸 Venta · $' || replace(to_char(o.total, 'FM999,999,999'), ',', '.') end) as title,
      coalesce(q.body, concat_ws(E'\n',
        concat_ws(' · ',
          (select string_agg(i.quantity || '× ' || btrim(t.name), ', ' order by t.sort_order) from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = o.id),
          nullif(btrim(o.buyer_name), ''),
          (select 'pública ' || split_part(p.name, ' ', 1) from profiles p where p.id = o.promoter_id)),
        e.venue || ' ' || to_char(e.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ' · llevás ' ||
          (select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
            where t.event_id = e.id and t.archived_at is null) || ' entradas')) as body,
      coalesce(q.url, '/panel/ventas') as url,
      case when e.settings->>'cover' ~ '^https://' then e.settings->>'cover' end as image,
      'mc-' || coalesce(q.order_id::text, q.id::text) as tag,
      (select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
         from push_subscriptions s
        where s.disabled_at is null
          and (case when q.only_user is not null then s.user_id = q.only_user
                    else exists (select 1 from event_roles r where r.event_id = q.event_id and r.user_id = s.user_id and r.role = 'owner' and r.active) end)
      ) as subs
    from push_outbox q
    left join orders o on o.id = q.order_id
    left join events e on e.id = coalesce(q.event_id, o.event_id)
   where q.sent_at is null and q.attempts < 5 and q.created_at > now() - interval '1 day'
   order by q.id
   limit 50
  ) x
$$;
revoke all on function public.push_worker_batch() from public, anon, authenticated;
grant execute on function public.push_worker_batch() to service_role;
