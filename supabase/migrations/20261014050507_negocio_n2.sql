-- APLICADA en Supabase el 14/10/2026 (versión 20261014050507) · plan 14 N2 públicas.
-- Plan 14 · N2: públicas. Comisión % por mesas y vouchers, objetivos por cantidad de entradas,
-- ranking en vivo (todos ven cantidades; la plata solo cada uno la suya y los dueños todo) y liquidación.
-- Sin borrados: columnas y tablas nuevas, funciones nuevas.

-- % de comisión para el pública por producto (mesas y vouchers: 10). Null = cuenta para objetivos.
alter table public.ticket_types add column if not exists commission_pct numeric(5,2) check (commission_pct >= 0 and commission_pct <= 100);
comment on column public.ticket_types.commission_pct is 'Comisión % del pública por cada venta de este producto. Si es null, el producto cuenta para los objetivos por cantidad.';

-- Objetivos por cantidad de entradas vendidas (se paga a todo el que llegue).
create table if not exists public.promoter_goals (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  min_count int not null check (min_count > 0),
  reward int not null check (reward >= 0),
  promoter_id uuid references public.profiles(id),   -- null = para todos
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists promoter_goals_event on public.promoter_goals (event_id);
alter table public.promoter_goals enable row level security;
create policy goals_read on public.promoter_goals for select to authenticated
  using (event_id in (select private.my_owned_events()) or private.has_role(event_id, 'rrpp') or private.has_role(event_id, 'organizador'));
create policy goals_owner_insert on public.promoter_goals for insert to authenticated with check (event_id in (select private.my_owned_events()));
create policy goals_owner_update on public.promoter_goals for update to authenticated using (event_id in (select private.my_owned_events())) with check (event_id in (select private.my_owned_events()));

-- Pagos hechos a públicas (liquidación).
create table if not exists public.promoter_payouts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  promoter_id uuid not null references public.profiles(id),
  amount int not null check (amount > 0),
  note text,
  at timestamptz not null default now(),
  by uuid not null default auth.uid()
);
create index if not exists promoter_payouts_event on public.promoter_payouts (event_id, promoter_id);
alter table public.promoter_payouts enable row level security;
create policy payouts_read on public.promoter_payouts for select to authenticated
  using (event_id in (select private.my_owned_events()) or promoter_id = auth.uid());
create policy payouts_owner_insert on public.promoter_payouts for insert to authenticated with check (event_id in (select private.my_owned_events()));

-- Ranking y liquidación. Cuenta compras pagadas y no devueltas atribuidas a cada pública.
--   entries: entradas de productos sin % (la sala común, sin las gratis) → objetivos.
--   checked_in: de esas, las que ya ingresaron (para liquidar si así se configura).
--   vip_*: ventas de productos con % (mesas y vouchers) y su comisión.
-- Modo de objetivos (settings.goal_mode): 'mayor' = el escalón más alto alcanzado; 'acumulado' = todos los alcanzados.
-- Base para liquidar (settings.goal_basis): 'pagadas' o 'ingresadas'.
create or replace function public.promoter_board(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_owner boolean := private.is_owner(p_event); v_mode text; v_basis text; v_rows jsonb;
begin
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select coalesce(settings->>'goal_mode', 'mayor'), coalesce(settings->>'goal_basis', 'pagadas') into v_mode, v_basis from events where id = p_event;
  with prom as (
    select r.user_id, p.name from event_roles r join profiles p on p.id = r.user_id
     where r.event_id = p_event and r.role = 'rrpp' and r.active
  ), sold as (
    select t.promoter_id,
           count(*) filter (where tt.commission_pct is null and not b.free) as entries,
           count(*) filter (where tt.commission_pct is null and not b.free and t.status = 'usada') as checked_in
      from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
      join orders o on o.id = t.order_id
     where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
     group by 1
  ), vip as (
    select o.promoter_id, sum(i.quantity) as units, sum(i.quantity * i.unit_price) as amount,
           sum(round(i.quantity * i.unit_price * tt.commission_pct / 100.0))::int as commission
      from orders o join order_items i on i.order_id = o.id join ticket_types tt on tt.id = i.ticket_type_id
     where o.event_id = p_event and o.status = 'pagada' and o.promoter_id is not null and tt.commission_pct is not null
     group by 1
  ), base as (
    select pr.user_id, pr.name, coalesce(s.entries, 0) as entries, coalesce(s.checked_in, 0) as checked_in,
           coalesce(v.units, 0) as vip_units, coalesce(v.amount, 0) as vip_amount, coalesce(v.commission, 0) as vip_commission,
           coalesce((select sum(amount) from promoter_payouts po where po.event_id = p_event and po.promoter_id = pr.user_id), 0) as paid
      from prom pr left join sold s on s.promoter_id = pr.user_id left join vip v on v.promoter_id = pr.user_id
  ), goals as (
    select b.*,
      (select case when v_mode = 'acumulado' then coalesce(sum(g.reward), 0) else coalesce(max(g.reward), 0) end
         from promoter_goals g where g.event_id = p_event and g.active and (g.promoter_id is null or g.promoter_id = b.user_id)
          and g.min_count <= case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as goal_reward,
      (select min(g.min_count) from promoter_goals g where g.event_id = p_event and g.active
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > b.entries) as next_goal,
      (select g.reward from promoter_goals g where g.event_id = p_event and g.active
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > b.entries order by g.min_count limit 1) as next_reward
    from base b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'promoter_id', g.user_id, 'name', g.name, 'entries', g.entries, 'checked_in', g.checked_in, 'vip_units', g.vip_units,
      'next_goal', g.next_goal, 'next_reward', g.next_reward, 'me', g.user_id = auth.uid())
    -- La plata: solo la propia (o todo, para los dueños).
    || case when v_owner or g.user_id = auth.uid() then jsonb_build_object(
      'vip_amount', g.vip_amount, 'vip_commission', g.vip_commission, 'goal_reward', g.goal_reward,
      'earned', g.vip_commission + g.goal_reward, 'paid', g.paid, 'owed', g.vip_commission + g.goal_reward - g.paid) else '{}'::jsonb end
    order by g.entries desc, g.vip_units desc, g.name), '[]'::jsonb)
    into v_rows from goals g;
  return jsonb_build_object('mode', v_mode, 'basis', v_basis, 'rows', v_rows);
end $$;
revoke execute on function public.promoter_board(uuid) from public, anon;
grant execute on function public.promoter_board(uuid) to authenticated;

-- Evento real: 10% en mesas y vouchers; modo y base de objetivos por defecto (editables en el panel).
update public.ticket_types set commission_pct = 10
 where event_id = 'd7138412-78d0-4091-831a-7864c674dc00' and (kind = 'mesa' or name = 'Voucher VIP') and commission_pct is null;
update public.events set settings = settings || '{"goal_mode":"mayor","goal_basis":"pagadas"}'::jsonb
 where id = 'd7138412-78d0-4091-831a-7864c674dc00' and not settings ? 'goal_mode';
