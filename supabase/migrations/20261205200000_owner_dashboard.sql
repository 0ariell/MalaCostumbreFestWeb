-- Plan de escalado F5.3 (parte 1): el resumen de Inicio lo calcula la base en vez de la pantalla con "toda la base".
-- Mismas cuentas que `eventSummary` (src/lib/domain/reports.ts):
--   pagadas = orders.status 'pagada'; sin cobro = pay_method gratis/beneficio o total 0;
--   recaudado = total + saldo pagado de las pagadas + ventas por fuera; vendidas = entradas no anuladas;
--   saldo de barra = billeteras de la fecha salvo las de entradas anuladas.
-- Suma: adentro, ventas por pública y ritmo por hora (últimas 24 h).
-- Comisión de MP sin `mp_fee_pct` cargado: 0, como la web. `byPromoter` solo trae públicas con entradas vigentes
-- (no reemplaza a `promoter_board`, que arma el ranking). Solo dueños de la fecha (42501). Solo lee.
-- Volver atrás: drop function if exists public.owner_dashboard(uuid);

create or replace function public.owner_dashboard(p_event uuid) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_capacity integer;
  v_fee numeric;
  v jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede ver el resumen.' using errcode = '42501';
  end if;
  select e.capacity, coalesce(nullif(e.settings->>'mp_fee_pct', '')::numeric, 0) into v_capacity, v_fee
  from events e where e.id = p_event;

  with paid as (
    select o.* from orders o where o.event_id = p_event and o.status = 'pagada'
  ), outside as (
    select s.amount, s.pay_method from outside_sales s where s.event_id = p_event
  ), live as (
    select t.* from tickets t where t.event_id = p_event and t.status <> 'anulada'
  ), live_wallets as (
    select w.* from wallets w
    where w.event_id = p_event
      and not exists (select 1 from tickets t where t.event_id = p_event and t.status = 'anulada' and t.wallet_id = w.id)
  ), money as (
    select
      coalesce(sum(p.total + coalesce(p.balance_paid, 0)), 0) as orders_gross,
      coalesce(sum(case when p.pay_method = 'transferencia' then p.total else 0 end)
             + sum(case when p.balance_pay_method = 'transferencia' then coalesce(p.balance_paid, 0) else 0 end), 0) as transfer,
      coalesce(sum(case when coalesce(p.pay_method, 'mp') = 'mp'
                         and coalesce(p.pay_method, '') not in ('gratis', 'beneficio') and p.total <> 0
                        then p.total else 0 end), 0) as mp,
      coalesce(sum(case when p.balance_pay_method = 'efectivo' then coalesce(p.balance_paid, 0) else 0 end), 0) as cash
    from paid p
  ), out_money as (
    select
      coalesce(sum(amount), 0) as gross,
      coalesce(sum(amount) filter (where pay_method = 'transferencia'), 0) as transfer,
      coalesce(sum(amount) filter (where pay_method = 'efectivo'), 0) as cash,
      coalesce(sum(amount) filter (where pay_method = 'otro'), 0) as other
    from outside
  ), promoters_rows as (
    select x.promoter_id,
           coalesce(pr.name, '—') as name,
           x.people, x.checked_in,
           coalesce((select sum(p.subtotal + coalesce(p.balance_paid, 0)) from paid p where p.promoter_id = x.promoter_id), 0) as revenue
    from (
      select l.promoter_id, count(*) as people, count(*) filter (where l.status = 'usada') as checked_in
      from live l where l.promoter_id is not null group by l.promoter_id
    ) x
    left join profiles pr on pr.id = x.promoter_id
  ), hourly as (
    select date_trunc('hour', o.paid_at) as h, count(*) as people
    from live l join orders o on o.id = l.order_id
    where o.status = 'pagada' and o.paid_at >= now() - interval '24 hours'
    group by 1
  )
  select jsonb_build_object(
    'people', (select count(*) from live),
    'inside', (select count(*) from live where status = 'usada'),
    'capacity', coalesce(v_capacity, 0),
    'gross', m.orders_gross + om.gross,
    'mp', m.mp,
    'transfer', m.transfer + om.transfer,
    'cash', m.cash + om.cash,
    'other', om.other,
    'outsideGross', om.gross,
    'mpFees', round(m.mp * v_fee / 100),
    'barCreditSold', (select coalesce(sum(initial), 0) from live_wallets),
    'barCreditUsed', (select coalesce(sum(initial - balance), 0) from live_wallets),
    'byPromoter', coalesce((select jsonb_agg(jsonb_build_object('userId', r.promoter_id, 'name', r.name, 'people', r.people,
        'checkedIn', r.checked_in, 'revenue', r.revenue) order by r.people desc, r.revenue desc) from promoters_rows r), '[]'::jsonb),
    'hourly', coalesce((select jsonb_agg(jsonb_build_object('t', h.h, 'people', h.people) order by h.h) from hourly h), '[]'::jsonb),
    'at', now()
  ) into v
  from money m, out_money om;
  return v;
end $$;

revoke all on function public.owner_dashboard(uuid) from public, anon;
grant execute on function public.owner_dashboard(uuid) to authenticated;
