-- APLICADA en Supabase (versión 20261027200555).
-- Usuarios registrados: suma si cada persona eligió ser cornudo o infiel al comprar.
-- Es lo que eligió en su última compra pagada (si nunca pagó, en la última que empezó). Solo lectura.

create or replace function public.registered_users(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_sandbox boolean;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  v_sandbox := private.is_sandbox(p_event);
  return coalesce((
    with people as (
      select p.id, p.name, coalesce(p.email, u.email) email, p.dni, p.phone, p.birth_date, p.marketing_opt_in,
             coalesce(u.created_at, p.created_at) created, u.last_sign_in_at, u.email_confirmed_at
        from profiles p join auth.users u on u.id = p.id
       where case when v_sandbox then exists (select 1 from sandbox_accounts s where s.user_id = p.id and s.event_id = p_event)
                  else not exists (select 1 from sandbox_accounts s where s.user_id = p.id) end
    ), ord as (
      select buyer_id id, count(*) filter (where status = 'pagada') paid, coalesce(sum(total) filter (where status = 'pagada'), 0) spent,
             max(paid_at) filter (where status = 'pagada') last_paid, count(*) filter (where status = 'pendiente') pending,
             count(*) filter (where status in ('reembolsada', 'anulada')) refunded,
             -- Cornudo o infiel: lo que eligió en su última compra pagada (si no pagó, en la última que empezó).
             (array_agg(vibe order by (status = 'pagada') desc, created_at desc) filter (where vibe is not null))[1] vibe
        from orders where event_id = p_event and buyer_id is not null group by 1
    ), tix as (
      select t.owner_id id, count(*) live, count(*) filter (where t.status = 'usada') used,
             jsonb_agg(jsonb_build_object('tipo', coalesce(tt.name, 'Entrada'), 'estado', t.status, 'titular', t.holder_name) order by tt.name, t.holder_name) list
        from tickets t left join ticket_types tt on tt.id = t.ticket_type_id
       where t.event_id = p_event and t.owner_id is not null and t.status <> 'anulada' group by 1
    ), wal as (
      -- Un grupo comparte la billetera: se cuenta una sola vez.
      select owner_id id, sum(balance) balance from (
        select distinct t.owner_id, w.id, w.balance from tickets t join wallets w on w.id = t.wallet_id
         where t.event_id = p_event and t.owner_id is not null and t.status <> 'anulada') x group by 1
    ), gifts as (
      select l.claimed_by id, count(*) n, jsonb_agg(b.title order by l.claimed_at) titles
        from benefit_links l join benefits b on b.id = l.benefit_id
       where l.event_id = p_event and l.claimed_by is not null and not l.revoked group by 1
    ), roles as (
      select user_id id, jsonb_agg(role order by role) list from event_roles
       where event_id = p_event and active and role <> 'cliente' group by 1
    ), visits as (
      select user_id id, max(at) last_seen, count(*) filter (where kind = 'vista') views
        from page_events where event_id = p_event and user_id is not null group by 1
    )
    select jsonb_agg(jsonb_build_object(
      'id', pe.id, 'nombre', pe.name, 'email', pe.email, 'dni', pe.dni, 'telefono', pe.phone, 'nacimiento', pe.birth_date,
      'novedades', coalesce(pe.marketing_opt_in, false), 'alta', pe.created, 'ultimo_ingreso', pe.last_sign_in_at,
      'verificado', pe.email_confirmed_at is not null,
      'compras', coalesce(o.paid, 0), 'gastado', coalesce(o.spent, 0), 'ultima_compra', o.last_paid,
      'pendientes', coalesce(o.pending, 0), 'devueltas', coalesce(o.refunded, 0), 'bando', o.vibe,
      'entradas', coalesce(t.live, 0), 'adentro', coalesce(t.used, 0), 'detalle', coalesce(t.list, '[]'::jsonb),
      'saldo', w.balance, 'regalos', coalesce(g.n, 0), 'regalos_detalle', coalesce(g.titles, '[]'::jsonb),
      'roles', coalesce(r.list, '[]'::jsonb),
      'bloqueado', pe.dni is not null and exists (select 1 from blacklist bl where bl.event_id = p_event and bl.dni = pe.dni),
      'ultima_visita', v.last_seen, 'vistas', coalesce(v.views, 0)
    ) order by pe.created desc)
      from people pe left join ord o on o.id = pe.id left join tix t on t.id = pe.id left join wal w on w.id = pe.id
      left join gifts g on g.id = pe.id left join roles r on r.id = pe.id left join visits v on v.id = pe.id
  ), '[]'::jsonb);
end $$;
revoke all on function public.registered_users(uuid) from public, anon;
grant execute on function public.registered_users(uuid) to authenticated;
