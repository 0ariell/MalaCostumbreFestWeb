-- Adaptador temporal para el JS publicado. No lee ni expone cuota, ventas o reservas reales.
-- quota es SOLO el máximo comprable ya público (available_units, limitado a max_per_order); sold y reserved son constantes 0.
-- La nueva API sigue omitiendo los contadores. No cambia inventario ni permisos de datos.
CREATE OR REPLACE FUNCTION public.my_bootstrap(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  select jsonb_build_object(
    'event', (select to_jsonb(e) from events e where e.id = p_event),
    'ticket_types', coalesce((select jsonb_agg(to_jsonb(t) order by t.sort_order) from ticket_types t where t.event_id = p_event), '[]'),
    'batches', (select coalesce(jsonb_agg(b || jsonb_build_object('quota',(b->>'available_units')::integer,'sold',0,'reserved',0)),'[]'::jsonb) from jsonb_array_elements(public.catalog_batches(p_event)) b),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('items',
                 coalesce((select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id), '[]')) order by o.created_at)
               from orders o where o.event_id = p_event and o.buyer_id = (select auth.uid())
                 and (o.channel = 'online' or lower(o.buyer_email) = (select lower(email) from profiles where id = (select auth.uid())))), '[]'),
    'tickets', coalesce((select jsonb_agg(to_jsonb(k)) from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid())), '[]'),
    'wallets', coalesce((select jsonb_agg(to_jsonb(w)) from wallets w where w.id in (
                 select k.wallet_id from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid()) and k.wallet_id is not null)), '[]'),
    'secrets', coalesce((select jsonb_object_agg(s.ticket_id, s.secret) from my_ticket_secrets() s), '{}'),
    'roles', coalesce((select jsonb_agg(r.role) from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active), '[]')
  );
$function$;
