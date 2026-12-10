-- F7.2: la fecha de prueba abierta (Panel → Pruebas) también firma sus QR, aunque su fecha ya haya pasado: sirve para
-- probar la puerta con el QR nuevo.
-- Volver atrás: la versión de public.qr_worker_pending de 20261211100000_qr_firmados.sql (sin la condición de prueba).
create or replace function public.qr_worker_pending(p_limit int default 500, p_solo boolean default false) returns table(ticket_id uuid, gen text)
language sql stable security definer set search_path = '' as $$
  select t.id, private.qr_gen(s.secret)
    from public.tickets t
    join public.ticket_secrets s on s.ticket_id = t.id
    join public.events e on e.id = t.event_id
    left join private.qr_signatures q on q.ticket_id = t.id
   where t.status in ('valida', 'usada')
     and (coalesce(e.ends_at, e.starts_at + interval '18 hours') > now() - interval '2 days'
          or (e.is_sandbox and e.sandbox_closed_at is null))
     and (q.ticket_id is null or q.gen <> private.qr_gen(s.secret))
     and (not coalesce(p_solo, false) or private.qr_mode(t.event_id) = 'solo')
   order by t.updated_at desc nulls last
   limit greatest(1, least(coalesce(p_limit, 500), 2000))
$$;
revoke all on function public.qr_worker_pending(int, boolean) from public, anon, authenticated;
grant execute on function public.qr_worker_pending(int, boolean) to service_role;
