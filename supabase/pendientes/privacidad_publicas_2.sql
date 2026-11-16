-- Aplicar después de publicar el front que usa ticket_catalog/catalog_batches.
-- La RLS anterior exponía sold/reserved/quota a cualquier visitante por REST.
alter policy "tandas visibles" on public.batches using (exists (
  select 1 from public.ticket_types t where t.id=batches.ticket_type_id
  and t.event_id in (select private.my_owned_events())
));

CREATE OR REPLACE FUNCTION public.sync_markers(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  select case when exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role <> 'cliente')
  then jsonb_build_object(
    'events',            (select concat(max(updated_at), '|', count(*)) from events where id = p_event),
    'ticket_types',      (select concat(max(updated_at), '|', count(*)) from ticket_types where event_id = p_event),
    'batches',           (select concat(max(b->>'updated_at'), '|', count(*)) from jsonb_array_elements(public.catalog_batches(p_event)) b),
    'promoters',         (select concat(max(updated_at), '|', count(*)) from promoters where event_id = p_event),
    'orders',            (select concat(max(updated_at), '|', count(*)) from orders where event_id = p_event),
    'tickets',           (select concat(max(updated_at), '|', count(*)) from tickets where event_id = p_event),
    'wallets',           (select concat(max(updated_at), '|', count(*)) from wallets where event_id = p_event),
    'wallet_txns',       (select concat(max(x.updated_at), '|', count(*)) from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event),
    'guest_list',        (select concat(max(updated_at), '|', count(*) filter (where removed_at is null)) from guest_list where event_id = p_event),
    'checkins',          (select concat(max(updated_at), '|', count(*)) from checkins where event_id = p_event),
    'cash_ledger',       (select concat(max(updated_at), '|', count(*)) from cash_ledger where event_id = p_event),
    'bar_products',      (select concat(max(updated_at), '|', count(*)) from bar_products where event_id = p_event),
    'bar_sales',         (select concat(max(updated_at), '|', count(*)) from bar_sales where event_id = p_event),
    'commission_rules',  (select concat(max(updated_at), '|', count(*)) from commission_rules where event_id = p_event),
    'coupons',           (select concat(max(updated_at), '|', count(*)) from coupons where event_id = p_event),
    'event_roles',       (select concat(max(updated_at), '|', count(*)) from event_roles where event_id = p_event),
    'event_invitations', (select concat(max(updated_at), '|', count(*)) from event_invitations where event_id = p_event),
    'blacklist',         (select concat(max(updated_at), '|', count(*)) from blacklist where event_id = p_event),
    'profiles',          (select concat(max(updated_at), '|', count(*)) from profiles),
    'audit_log',         (select concat(max(id), '|', count(*)) from audit_log where event_id = p_event))
  end;
$function$;

create or replace function public.vibe_counts(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede ver estos totales.' using errcode='42501';
  end if;
  return (select jsonb_build_object('cornudo',count(*) filter(where vibe='cornudo'),
    'infiel',count(*) filter(where vibe='infiel')) from public.orders where event_id=p_event and status='pagada');
end $$;
revoke all on function public.vibe_counts(uuid) from public,anon;
grant execute on function public.vibe_counts(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.my_bootstrap(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  select jsonb_build_object(
    'event', (select to_jsonb(e) from events e where e.id = p_event),
    'ticket_types', coalesce((select jsonb_agg(to_jsonb(t) order by t.sort_order) from ticket_types t where t.event_id = p_event), '[]'),
    'batches', public.catalog_batches(p_event),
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
