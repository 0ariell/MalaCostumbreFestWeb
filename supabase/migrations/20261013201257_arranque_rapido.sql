-- APLICADA en Supabase el 13/10/2026 (versión 20261013201257) · my_bootstrap: todo lo de una persona en un pedido.
-- Arranque rápido (plan 13 · A.8.5): todo lo de una persona en UN pedido.
-- Antes: sesión → roles → evento → tipos → tandas → órdenes → ítems → entradas → billeteras → claves QR
-- (8–12 s en 4G). Ahora: evento + catálogo + mis compras + mis entradas + mis billeteras + mis claves.
-- security invoker: las políticas de cada tabla siguen decidiendo qué ve cada uno.
create or replace function public.my_bootstrap(p_event uuid) returns jsonb
language sql stable security invoker set search_path = public, extensions as $$
  select jsonb_build_object(
    'event', (select to_jsonb(e) from events e where e.id = p_event),
    'ticket_types', coalesce((select jsonb_agg(to_jsonb(t) order by t.sort_order) from ticket_types t where t.event_id = p_event), '[]'),
    'batches', coalesce((select jsonb_agg(to_jsonb(b) order by b.sort_order) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event), '[]'),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('items',
                 coalesce((select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id), '[]')) order by o.created_at)
               from orders o where o.event_id = p_event and o.buyer_id = (select auth.uid())), '[]'),
    'tickets', coalesce((select jsonb_agg(to_jsonb(k)) from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid())), '[]'),
    'wallets', coalesce((select jsonb_agg(to_jsonb(w)) from wallets w where w.id in (
                 select k.wallet_id from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid()) and k.wallet_id is not null)), '[]'),
    'secrets', coalesce((select jsonb_object_agg(s.ticket_id, s.secret) from my_ticket_secrets() s), '{}'),
    'roles', coalesce((select jsonb_agg(r.role) from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active), '[]')
  );
$$;
revoke execute on function public.my_bootstrap(uuid) from public, anon;
grant execute on function public.my_bootstrap(uuid) to authenticated;
