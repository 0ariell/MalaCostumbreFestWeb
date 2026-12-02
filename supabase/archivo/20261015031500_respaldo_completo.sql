-- El respaldo incorpora todos los módulos agregados después de su versión inicial.
-- La función interna corre con privilegios de la base, pero solo backup_export (con
-- control de owner) queda expuesta a usuarios autenticados.
create or replace function private.event_snapshot(p_event uuid) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'tomado', now(),
    'evento', p_event,
    'events',            (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from events x where x.id = p_event),
    'ticket_types',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from ticket_types x where x.event_id = p_event),
    'batches',           (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'promoters',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from promoters x where x.event_id = p_event),
    'orders',            (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from orders x where x.event_id = p_event),
    'order_items',       (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from order_items i join orders o on o.id = i.order_id where o.event_id = p_event),
    'payment_attempts',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from payment_attempts x where x.event_id = p_event),
    'tickets',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from tickets x where x.event_id = p_event),
    'wallets',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from wallets x where x.event_id = p_event),
    'wallet_txns',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event),
    'guest_list',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from guest_list x where x.event_id = p_event),
    'checkins',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from checkins x where x.event_id = p_event),
    'cash_ledger',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from cash_ledger x where x.event_id = p_event),
    'bar_products',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from bar_products x where x.event_id = p_event),
    'bar_sales',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from bar_sales x where x.event_id = p_event),
    'bar_closings',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from bar_closings x where x.event_id = p_event),
    'commission_rules',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from commission_rules x where x.event_id = p_event),
    'coupons',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from coupons x where x.event_id = p_event),
    'promoter_goals',    (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from promoter_goals x where x.event_id = p_event),
    'promoter_payouts',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from promoter_payouts x where x.event_id = p_event),
    'benefits',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from benefits x where x.event_id = p_event),
    'benefit_links',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from benefit_links x where x.event_id = p_event),
    'event_roles',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from event_roles x where x.event_id = p_event),
    'event_invitations', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from event_invitations x where x.event_id = p_event),
    'blacklist',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from blacklist x where x.event_id = p_event),
    'regret_requests',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from regret_requests x where x.event_id = p_event),
    'mail_outbox',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from mail_outbox x where x.event_id = p_event),
    'audit_log',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from audit_log x where x.event_id = p_event),
    'profiles',          (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from profiles p where
      exists (select 1 from event_roles r where r.user_id = p.id and r.event_id = p_event)
      or exists (select 1 from orders o where o.buyer_id = p.id and o.event_id = p_event)
      or exists (select 1 from benefit_links l where l.claimed_by = p.id and l.event_id = p_event))
  )
$$;
revoke all on function private.event_snapshot(uuid) from public, anon, authenticated;

create or replace function public.backup_export(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not private.is_owner(p_event) then
    raise exception 'Solo el dueño puede descargar el respaldo' using errcode = '42501';
  end if;
  return private.event_snapshot(p_event);
end $$;
revoke all on function public.backup_export(uuid) from public, anon;
grant execute on function public.backup_export(uuid) to authenticated;

