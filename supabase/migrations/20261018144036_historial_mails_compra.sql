-- APLICADA en Supabase (versión 20261018144036).
-- Historial de mails de una compra, para que el owner vea si salió, cuándo y por qué falló.
create or replace function public.order_mail_history(p_order uuid)
returns table(kind text, to_email text, status text, attempts int, last_error text, created_at timestamptz, sent_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_event uuid;
begin
  select o.event_id into v_event from public.orders o where o.id = p_order;
  if v_event is null or auth.uid() is null or not private.is_owner(v_event) then
    raise exception 'Solo owner puede ver los mails' using errcode = '42501';
  end if;
  return query select m.kind, m.to_email, m.status, m.attempts, m.last_error, m.created_at, m.sent_at
    from public.mail_outbox m where m.order_id = p_order order by m.created_at desc limit 50;
end $$;
revoke all on function public.order_mail_history(uuid) from public, anon;
grant execute on function public.order_mail_history(uuid) to authenticated;
