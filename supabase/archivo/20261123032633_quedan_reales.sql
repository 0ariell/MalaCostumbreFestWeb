-- APLICADA en Supabase (versión 20261123032633).
-- "Quedan N" real con sesión (pedido del dueño, 23/11/2026).
-- Con sesión, el catálogo topea los lugares que quedan al máximo por persona (para no mostrar el stock): con tope 1 la web
-- decía "Queda 1 QR disponible" aunque quedaran 165. Si la fecha tiene prendido "Decir cuántas quedan" (settings.show_remaining),
-- catalog_batches suma 'remaining' con los lugares reales; si no, no se manda. El tope por persona sigue en la compra.
create or replace function public.catalog_batches(p_event uuid)
 returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,'ticket_type_id',b.ticket_type_id,'name',b.name,'sort_order',b.sort_order,
    'price',b.price,'service_fee',b.service_fee,'opens_at',b.opens_at,'closes_at',b.closes_at,
    'updated_at',b.updated_at,'free',b.free,'bar_credit',b.bar_credit,'entry_until',b.entry_until,
    'max_per_dni',b.max_per_dni,'description',b.description,
    'available_units',least(greatest(0,b.quota-b.sold-b.reserved),greatest(1,t.max_per_order)),
    'remaining',case when coalesce((e.settings->>'show_remaining')::boolean,false) then greatest(0,b.quota-b.sold-b.reserved) end,
    'has_capacity',b.quota>0,'has_sales',b.sold>0,
    'low_stock',greatest(0,b.quota-b.sold-b.reserved)<=greatest(15,round(b.quota*0.2))) order by b.sort_order),'[]'::jsonb)
  from public.batches b join public.ticket_types t on t.id=b.ticket_type_id join public.events e on e.id=t.event_id
  where t.event_id=p_event and (select private.catalog_visible(p_event));
$function$;
