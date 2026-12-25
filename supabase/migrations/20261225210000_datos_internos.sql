-- F9.5 · Datos internos fuera de las tablas públicas (25/12/2026, pedido del dueño). La comisión de cada entrada, el % de Mercado
-- Pago y cómo se pagan los objetivos vivían en `ticket_types` y `events`, que cualquiera puede leer por la API. RLS filtra filas, no
-- columnas: pasan a dos tablas que solo leen los dueños.
--
-- Se siguen guardando igual (editando la entrada o con patch_event_settings): un disparador los lleva a su tabla y no quedan en la
-- pública; una restricción lo asegura. Así andan también un panel abierto con la web anterior y todas las altas existentes.
-- Las cuentas de comisiones, objetivos y premios no cambian: solo de dónde leen.
--
-- Volver atrás, en una transacción y en este orden:
--   1. Sacar las restricciones ticket_types_sin_comision y events_sin_internos y los disparadores ticket_types_private_*
--      (commission, keep, extra) y events_private_* (settings, keep).
--   2. Devolver los datos: update ticket_types t set commission_pct = p.commission_pct from ticket_type_private p where p.ticket_type_id = t.id;
--      update events e set settings = e.settings || private.event_internal(e.id);
--   3. Con CREATE OR REPLACE (sin borrarlas antes), volver a la versión anterior: account_delete_blockers, reward_points, promoter_board,
--      owner_dashboard, owner_save_venue, owner_create_event y sandbox_reset, cada una desde la última migración previa que la define.
--      A event_snapshot solo se le sacan las líneas 'event_private' y 'ticket_type_private': la versión completa de la línea base no
--      tiene devoluciones ni lugares guardados (se sumaron después). Recién ahí borrar las dos tablas.
--
-- Restaurar un respaldo a mano: con los disparadores apagados, o cargando ticket_type_private con on conflict do update.

-- Frena las compras un instante, en el orden del camino normal (primero la fecha). La compra por link y el vencimiento de reservas van
-- al revés: aplicar en una sola transacción y en un rato tranquilo. Si corta (3 s de espera o "deadlock"), no cambió nada: reintentar.
do $$ begin
  perform set_config('lock_timeout', '3s', true);
  lock table public.events, public.ticket_types in access exclusive mode;
end $$;

create table public.ticket_type_private (
  ticket_type_id uuid primary key,
  event_id uuid not null,
  commission_pct numeric(5,2) not null check (commission_pct between 0 and 100)
);
create table public.event_private (
  event_id uuid primary key,
  mp_fee_pct numeric,
  goal_mode text,
  goal_basis text
);
comment on table public.ticket_type_private is 'Comisión de las públicas por entrada. Solo dueños. Se escribe por ticket_types.commission_pct. Sin fila = sin comisión propia.';
comment on table public.event_private is 'Ajustes internos de la fecha. Solo dueños. Se escribe por events.settings.';
comment on column public.ticket_types.commission_pct is 'Solo para escribir: un disparador lo pasa a ticket_type_private y acá queda vacío. No usar on conflict do update con excluded.commission_pct: llega vacío.';
create index ticket_type_private_event on public.ticket_type_private (event_id);

alter table public.ticket_type_private enable row level security;
alter table public.event_private enable row level security;
revoke all on public.ticket_type_private, public.event_private from anon, authenticated;
grant select on public.ticket_type_private, public.event_private to authenticated;
create policy "solo dueños" on public.ticket_type_private for select to authenticated using (event_id in (select private.my_owned_events()));
create policy "solo dueños" on public.event_private for select to authenticated using (event_id in (select private.my_owned_events()));

-- Mudanza. El historial se frena solo para estas dos sentencias: si no, anotaría "comisión: 10 → vacío" en cada entrada, que es falso.
insert into public.ticket_type_private (ticket_type_id, event_id, commission_pct)
  select id, event_id, commission_pct from public.ticket_types where commission_pct is not null;
insert into public.event_private (event_id, mp_fee_pct, goal_mode, goal_basis)
  select id, nullif(settings->>'mp_fee_pct', '')::numeric, settings->>'goal_mode', settings->>'goal_basis'
    from public.events where settings ?| array['mp_fee_pct', 'goal_mode', 'goal_basis'];
alter table public.ticket_types disable trigger audit_ticket_types;
alter table public.events disable trigger audit_events;
update public.ticket_types set commission_pct = null where commission_pct is not null;
update public.events set settings = settings - '{mp_fee_pct,goal_mode,goal_basis}'::text[] where settings ?| array['mp_fee_pct', 'goal_mode', 'goal_basis'];
alter table public.ticket_types enable trigger audit_ticket_types;
alter table public.events enable trigger audit_events;

alter table public.ticket_type_private
  add constraint ticket_type_private_type_fk foreign key (ticket_type_id) references public.ticket_types (id) on delete cascade,
  add constraint ticket_type_private_event_fk foreign key (event_id) references public.events (id) on delete cascade;
alter table public.event_private
  add constraint event_private_event_fk foreign key (event_id) references public.events (id) on delete cascade;

-- Lectura desde las funciones del servidor.
create function private.type_commission(p_type uuid) returns numeric language sql stable security definer set search_path to '' as $$
  select commission_pct from public.ticket_type_private where ticket_type_id = p_type
$$;
create function private.event_internal(p_event uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce((select jsonb_strip_nulls(jsonb_build_object('mp_fee_pct', mp_fee_pct, 'goal_mode', goal_mode, 'goal_basis', goal_basis))
    from public.event_private where event_id = p_event), '{}'::jsonb)
$$;

create function private.store_type_commission() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_old numeric := private.type_commission(new.id);
begin
  -- Corre después de default_type_commission y guard_extra (orden alfabético): toma el valor ya definitivo.
  if tg_op = 'INSERT' then
    -- La fila todavía no existe y el alta puede quedar en nada (on conflict do nothing): lo guarda keep_type_commission al confirmarse.
    perform set_config('mc.ct' || replace(new.id::text, '-', ''), coalesce(new.commission_pct::text, ''), true);
    new.commission_pct := null;
    return new;
  end if;
  if new.commission_pct is null then
    delete from public.ticket_type_private where ticket_type_id = new.id;
  else
    insert into public.ticket_type_private (ticket_type_id, event_id, commission_pct) values (new.id, new.event_id, new.commission_pct)
      on conflict (ticket_type_id) do update set commission_pct = excluded.commission_pct;
  end if;
  if v_old is distinct from new.commission_pct then
    perform private.audit(new.event_id, 'update', 'ticket_types', new.id::text, jsonb_build_object('cambios', jsonb_build_object('commission_pct', jsonb_build_array(v_old, new.commission_pct))));
  end if;
  new.commission_pct := null;
  return new;
end $$;
create function private.keep_type_commission() returns trigger language plpgsql security definer set search_path to '' as $$
declare v text := nullif(current_setting('mc.ct' || replace(new.id::text, '-', ''), true), '');
begin
  if v is not null then
    insert into public.ticket_type_private (ticket_type_id, event_id, commission_pct) values (new.id, new.event_id, v::numeric);
    perform private.audit(new.event_id, 'update', 'ticket_types', new.id::text, jsonb_build_object('cambios', jsonb_build_object('commission_pct', jsonb_build_array(null, v::numeric))));
  end if;
  return null;
end $$;
create function private.clear_extra_commission() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_old numeric;
begin
  delete from public.ticket_type_private where ticket_type_id = new.id returning commission_pct into v_old;
  if v_old is not null then
    perform private.audit(new.event_id, 'update', 'ticket_types', new.id::text, jsonb_build_object('cambios', jsonb_build_object('commission_pct', jsonb_build_array(v_old, null))));
  end if;
  return null;
end $$;
create function private.store_event_internal() returns trigger language plpgsql security definer set search_path to '' as $$
declare v jsonb := new.settings; v_old jsonb := private.event_internal(new.id); v_new jsonb;
begin
  if tg_op = 'INSERT' then
    perform set_config('mc.ei' || replace(new.id::text, '-', ''), coalesce(v::text, ''), true);
    new.settings := v - '{mp_fee_pct,goal_mode,goal_basis}'::text[];
    return new;
  end if;
  if v is null or not (v ?| array['mp_fee_pct', 'goal_mode', 'goal_basis']) then return new; end if;
  -- Solo se tocan los que vienen: guardar el alias no borra el % de Mercado Pago.
  insert into public.event_private as p (event_id, mp_fee_pct, goal_mode, goal_basis)
    values (new.id, nullif(v->>'mp_fee_pct', '')::numeric, v->>'goal_mode', v->>'goal_basis')
    on conflict (event_id) do update set
      mp_fee_pct = case when v ? 'mp_fee_pct' then excluded.mp_fee_pct else p.mp_fee_pct end,
      goal_mode = case when v ? 'goal_mode' then excluded.goal_mode else p.goal_mode end,
      goal_basis = case when v ? 'goal_basis' then excluded.goal_basis else p.goal_basis end;
  new.settings := v - '{mp_fee_pct,goal_mode,goal_basis}'::text[];
  v_new := private.event_internal(new.id);
  if v_old is distinct from v_new then
    perform private.audit(new.id, 'update', 'events', new.id::text, jsonb_build_object('cambios', jsonb_build_object('settings', jsonb_build_array(v_old, v_new))));
  end if;
  return new;
end $$;
create function private.keep_event_internal() returns trigger language plpgsql security definer set search_path to '' as $$
declare v jsonb := nullif(current_setting('mc.ei' || replace(new.id::text, '-', ''), true), '')::jsonb;
begin
  if v ?| array['mp_fee_pct', 'goal_mode', 'goal_basis'] then
    insert into public.event_private (event_id, mp_fee_pct, goal_mode, goal_basis)
      values (new.id, nullif(v->>'mp_fee_pct', '')::numeric, v->>'goal_mode', v->>'goal_basis');
  end if;
  return null;
end $$;
revoke all on function private.type_commission(uuid), private.event_internal(uuid), private.store_type_commission(),
  private.clear_extra_commission(), private.store_event_internal(), private.keep_type_commission(), private.keep_event_internal() from public, anon, authenticated;

create trigger ticket_types_private_commission before insert or update of commission_pct on public.ticket_types
  for each row execute function private.store_type_commission();
create trigger ticket_types_private_keep after insert on public.ticket_types
  for each row execute function private.keep_type_commission();
create trigger ticket_types_private_extra after update of sector on public.ticket_types
  for each row when (new.sector = 'extra') execute function private.clear_extra_commission();
create trigger events_private_settings before insert or update of settings on public.events
  for each row execute function private.store_event_internal();

create trigger events_private_keep after insert on public.events
  for each row execute function private.keep_event_internal();

alter table public.ticket_types add constraint ticket_types_sin_comision check (commission_pct is null);
alter table public.events add constraint events_sin_internos check (not (settings ?| array['mp_fee_pct', 'goal_mode', 'goal_basis']));

-- Las funciones que los usan: mismo cuerpo, solo cambia de dónde leen (y las copias y el respaldo los incluyen).
CREATE OR REPLACE FUNCTION private.account_delete_blockers(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_p profiles; v jsonb := '[]'::jsonb;
begin
  select * into v_p from profiles where id = p_user;
  if not found then return jsonb_build_array(jsonb_build_object('code', 'no_existe', 'text', 'Esa cuenta ya no existe.')); end if;
  if p_user = private.deleted_account_id() then
    return jsonb_build_array(jsonb_build_object('code', 'cuenta_eliminada', 'text', 'Es la cuenta que guarda lo borrado.'));
  end if;
  if exists (select 1 from event_roles where user_id = p_user and role = 'owner' and active) then
    v := v || jsonb_build_object('code', 'dueno', 'text', 'Es dueño de una fecha: primero hay que sacarle ese rol.');
  end if;
  if exists (select 1 from bar_shifts where user_id = p_user and closed_at is null) then
    v := v || jsonb_build_object('code', 'caja', 'text', 'Tiene una caja de barra abierta.');
  end if;
  if exists (select 1 from tickets t join wallets w on w.id = t.wallet_id join events e on e.id = t.event_id
              where t.owner_id = p_user and w.balance > 0 and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null)) then
    v := v || jsonb_build_object('code', 'saldo', 'text', 'Tiene saldo para la barra sin usar.');
  end if;
  if exists (select 1 from orders where buyer_id = p_user and status = 'pagada' and contract_total is not null and contract_total > total + balance_paid) then
    v := v || jsonb_build_object('code', 'sena', 'text', 'Tiene una seña con saldo por pagar.');
  end if;
  if exists (select 1 from orders where buyer_id = p_user and status = 'pendiente') then
    v := v || jsonb_build_object('code', 'compra', 'text', 'Tiene una compra esperando el pago.');
  end if;
  if exists (select 1 from tickets t join events e on e.id = t.event_id
              where t.status = 'valida' and t.id in (select private.account_tickets(p_user))
                and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null) and e.starts_at > now() - interval '18 hours') then
    v := v || jsonb_build_object('code', 'entradas', 'text', 'Tiene entradas para una fecha que todavía no pasó.');
  end if;
  if exists (select 1 from orders o join events e on e.id = o.event_id
              where o.promoter_id = p_user and o.status = 'pagada' and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null))
     or exists (select 1 from goal_awards a join promoter_goals g on g.id = a.goal_id join events e on e.id = g.event_id
                 where a.promoter_id = p_user and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null))
     or exists (
       select 1 from events e
        where exists (select 1 from orders o where o.event_id = e.id and o.promoter_id = p_user)
          and coalesce((select sum(round(i.quantity * i.unit_price * private.type_commission(tt.id) / 100.0))
                          from orders o join order_items i on i.order_id = o.id join ticket_types tt on tt.id = i.ticket_type_id
                         where o.event_id = e.id and o.promoter_id = p_user and o.status = 'pagada' and private.type_commission(tt.id) is not null), 0)
            + coalesce((select sum(g.reward) from promoter_goals g
                         where g.event_id = e.id and (g.promoter_id is null or g.promoter_id = p_user)
                           and g.min_count <= (select count(*) from tickets t join orders o on o.id = t.order_id
                                                 where t.event_id = e.id and t.promoter_id = p_user and o.status = 'pagada' and t.status <> 'anulada')), 0)
            > coalesce((select sum(amount) from promoter_payouts where event_id = e.id and promoter_id = p_user), 0)) then
    v := v || jsonb_build_object('code', 'comision', 'text', 'Tiene comisiones o premios de pública sin liquidar.');
  end if;
  if exists (select 1 from cash_ledger where not reconciled and (promoter_id = p_user or organizer_id = p_user or "by" = p_user)) then
    v := v || jsonb_build_object('code', 'efectivo', 'text', 'Tiene efectivo a cargo sin rendir.');
  end if;
  if exists (select 1 from regret_requests where status = 'pendiente' and order_id in (select id from orders where buyer_id = p_user)) then
    v := v || jsonb_build_object('code', 'arrepentimiento', 'text', 'Tiene un pedido de arrepentimiento sin resolver.');
  end if;
  if exists (select 1 from goal_awards a where a.promoter_id = p_user
               and exists (select 1 from goal_awards b where b.goal_id = a.goal_id and b.promoter_id = private.deleted_account_id())) then
    v := v || jsonb_build_object('code', 'premio', 'text', 'Ya hay otra cuenta borrada con el mismo premio: avisá a quien mantiene el sistema.');
  end if;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION private.reward_points(p_event uuid, p_basis text)
 RETURNS TABLE(promoter_id uuid, points integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select x.promoter_id, sum(case when x.per_unit > 1 then 2 * ceil(x.n::numeric / x.per_unit) else x.n end)::int
    from (
      select t.promoter_id, greatest(1, tt.people_per_unit) as per_unit, count(*) as n
        from public.tickets t join public.ticket_types tt on tt.id = t.ticket_type_id join public.batches b on b.id = t.batch_id
        join public.orders o on o.id = t.order_id
       where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
         and private.type_commission(tt.id) is null and tt.sector <> 'extra' and not b.free and (p_basis <> 'ingresadas' or t.status = 'usada')
       group by t.promoter_id, t.order_id, tt.id, tt.people_per_unit
    ) x group by 1
$function$;

CREATE OR REPLACE FUNCTION public.promoter_board(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_owner boolean := private.is_owner(p_event); v_mode text; v_basis text; v_rows jsonb;
begin
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select coalesce(s->>'goal_mode', 'mayor'), coalesce(s->>'goal_basis', 'pagadas') into v_mode, v_basis from private.event_internal(p_event) s;
  with prom as (
    select r.user_id, p.name from event_roles r join profiles p on p.id = r.user_id
     where r.event_id = p_event and r.role = 'rrpp' and (v_owner or r.user_id in (select private.visible_promoters(p_event))) and (r.active or exists (select 1 from tickets tk where tk.event_id = p_event and tk.promoter_id = r.user_id) or exists (select 1 from promoter_payouts po where po.event_id = p_event and po.promoter_id = r.user_id))
  ), sold as (
    select t.promoter_id,
           count(*) filter (where private.type_commission(tt.id) is null and not b.free) as entries,
           count(*) filter (where private.type_commission(tt.id) is null and not b.free and t.status = 'usada') as checked_in
      from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
      join orders o on o.id = t.order_id
     where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada' and tt.sector <> 'extra'
     group by 1
  ), puntos as (
    select * from private.reward_points(p_event, v_basis)
  ), vip as (
    select o.promoter_id, coalesce(sum(i.quantity) filter (where tt.sector <> 'extra'), 0) as units,
           sum(round(i.quantity * i.unit_price * net.factor * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total))))) as amount,
           sum(round(i.quantity * i.unit_price * net.factor * private.type_commission(tt.id) / 100.0 * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total)))))::int as commission
      from orders o join order_items i on i.order_id = o.id join ticket_types tt on tt.id = i.ticket_type_id
      -- subtotal ya descuenta el cupón, sin los cargos. El denominador incluye
      -- TODAS las líneas, también generales, para repartir proporcionalmente.
      -- En señas subtotal es el primer cobro menos cargos: no es un descuento;
      -- se conserva su proporción cobrada/contrato, incluido balance_paid.
      cross join lateral (
        select case when o.contract_total is null then
          o.subtotal::numeric / greatest(1, (select sum(oi.quantity::numeric * oi.unit_price) from order_items oi where oi.order_id = o.id))
          else 1::numeric end as factor
      ) net
     where o.event_id = p_event and o.status = 'pagada' and o.promoter_id is not null and private.type_commission(tt.id) is not null
     group by 1
  ), base as (
    select pr.user_id, pr.name, coalesce(s.entries, 0) as entries, coalesce(s.checked_in, 0) as checked_in, coalesce(pt.points, 0) as reward_points,
           coalesce(v.units, 0) as vip_units, coalesce(v.amount, 0) as vip_amount, coalesce(v.commission, 0) as vip_commission,
           coalesce((select sum(amount) from promoter_payouts po where po.event_id = p_event and po.promoter_id = pr.user_id), 0) as paid
      from prom pr left join sold s on s.promoter_id = pr.user_id left join puntos pt on pt.promoter_id = pr.user_id left join vip v on v.promoter_id = pr.user_id
  ), goals as (
    select b.*,
      (select case when v_mode = 'acumulado' then coalesce(sum(g.reward), 0)
              else coalesce((array_agg(g.reward order by g.min_count desc, g.reward desc))[1], 0) end
         from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0 and (g.promoter_id is null or g.promoter_id = b.user_id)
          and g.min_count <= case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as goal_reward,
      (select min(g.min_count) from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as next_goal,
      (select g.reward from promoter_goals g where g.event_id = p_event and g.active and g.reward > 0
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end order by g.min_count limit 1) as next_reward
    from base b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'promoter_id', g.user_id, 'name', g.name, 'entries', g.entries, 'checked_in', g.checked_in, 'vip_units', g.vip_units,
      'next_goal', g.next_goal, 'reward_points', g.reward_points, 'me', g.user_id = auth.uid(),
      -- Premios ganados y sin canjear que ya tienen su lugar guardado.
      'held_goals', (select coalesce(jsonb_agg(distinct h.goal_id), '[]'::jsonb) from private.place_holds h where h.event_id = p_event and h.promoter_id = g.user_id and h.batch_id is not null))
    || case when v_owner or g.user_id = auth.uid() then jsonb_build_object(
      'next_reward', g.next_reward,
      'vip_amount', g.vip_amount, 'vip_commission', g.vip_commission, 'goal_reward', g.goal_reward,
      'earned', g.vip_commission + g.goal_reward, 'paid', g.paid, 'owed', g.vip_commission + g.goal_reward - g.paid) else '{}'::jsonb end
    order by g.entries desc, g.vip_units desc, g.name), '[]'::jsonb)
    into v_rows from goals g;
  return jsonb_build_object('mode', v_mode, 'basis', v_basis, 'over', private.event_over(p_event), 'rows', v_rows);
end $function$;

CREATE OR REPLACE FUNCTION public.owner_dashboard(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_capacity integer;
  v_fee numeric;
  v jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede ver el resumen.' using errcode = '42501';
  end if;
  select e.capacity, coalesce((private.event_internal(e.id)->>'mp_fee_pct')::numeric, 0) into v_capacity, v_fee
  from events e where e.id = p_event;

  with paid as (
    select o.* from orders o where o.event_id = p_event and o.status = 'pagada'
  ), outside as (
    select s.amount, s.pay_method from outside_sales s where s.event_id = p_event
  ), live as (
    select t.* from tickets t join ticket_types tt on tt.id = t.ticket_type_id
    where t.event_id = p_event and t.status <> 'anulada' and tt.sector <> 'extra'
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
end $function$;

CREATE OR REPLACE FUNCTION public.owner_save_venue(p_event uuid, p_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ev public.events;
  v_name text := btrim(coalesce(p_name, ''));
  v_types jsonb;
  v_plan jsonb;
  v_id uuid;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño de esta fecha puede guardar su lugar.' using errcode = '42501';
  end if;
  select * into v_ev from public.events where id = p_event;
  if v_ev.is_sandbox then raise exception 'Guardalo desde una fecha real, no desde la prueba.' using errcode = '22023'; end if;
  if char_length(v_name) not between 1 and 80 then raise exception 'Ponele un nombre al lugar.' using errcode = '22023'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'key', t.id, 'name', t.name, 'kind', t.kind, 'description', t.description, 'people_per_unit', t.people_per_unit,
      'bar_credit', t.bar_credit, 'max_per_order', t.max_per_order, 'sector', t.sector, 'vip', t.vip, 'active', t.active,
      'sellable', t.sellable, 'group_pass', t.group_pass, 'detail', t.detail, 'commission_pct', private.type_commission(t.id),
      'card_icon', t.card_icon, 'allow_deposit', t.allow_deposit, 'extra_kind', t.extra_kind, 'choices', t.choices,
      'batches', (select coalesce(jsonb_agg(jsonb_build_object(
          'name', b.name, 'price', b.price, 'service_fee', b.service_fee, 'quota', b.quota, 'free', b.free,
          'bar_credit', b.bar_credit, 'entry_until', b.entry_until, 'max_per_dni', b.max_per_dni, 'description', b.description
        ) order by b.sort_order), '[]'::jsonb) from public.batches b where b.ticket_type_id = t.id)
    ) order by t.sort_order), '[]'::jsonb)
    into v_types
    from public.ticket_types t where t.event_id = p_event and t.archived_at is null;

  -- El plano: las mesas que apuntan a una entrada que no se guarda (archivada) quedan como dibujo.
  v_plan := v_ev.settings->'venue_plan';
  if jsonb_typeof(v_plan) = 'object' and v_plan->>'layout' = 'image' then
    v_plan := v_plan || jsonb_build_object('tables', coalesce((
      select jsonb_agg(case when exists (select 1 from jsonb_array_elements(v_types) x where x->>'key' = s->>'ticketTypeId')
        then s else s - 'ticketTypeId' end order by n)
      from jsonb_array_elements(case when jsonb_typeof(v_plan->'tables') = 'array' then v_plan->'tables' else '[]'::jsonb end)
        with ordinality as a(s, n)), '[]'::jsonb));
  else
    v_plan := null;
  end if;

  insert into public.venues (name, address, capacity, template, created_by)
  values (v_name, coalesce(v_ev.address, ''), v_ev.capacity,
          jsonb_build_object('types', v_types, 'plan', v_plan, 'sector_capacity', v_ev.settings->'sector_capacity'), auth.uid())
  on conflict (lower(btrim(name))) do update
    set address = excluded.address, capacity = excluded.capacity, template = excluded.template, updated_at = now()
  returning id into v_id;

  insert into public.audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), 'lugar.guardado', 'venues', v_id::text,
          jsonb_build_object('nombre', v_name, 'entradas', jsonb_array_length(v_types), 'plano', v_plan is not null));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_src events; v_ev uuid := gen_random_uuid(); t ticket_types; b batches; p bar_products; v_new uuid;
  m_type jsonb := '{}'; m_batch jsonb := '{}'; m_prod jsonb := '{}';
  v_name text := nullif(btrim(p_data->>'name'), '');
  v_starts timestamptz;
  v_cover text := nullif(btrim(p_data->>'cover'), '');
  c_types boolean := coalesce((p_copy->>'entradas')::boolean, true);
  c_bar boolean := coalesce((p_copy->>'barra')::boolean, true);
  c_team boolean := coalesce((p_copy->>'equipo')::boolean, true);
  c_rules boolean := coalesce((p_copy->>'comisiones')::boolean, true);
  c_block boolean := coalesce((p_copy->>'bloqueados')::boolean, true);
  -- ¿Manejamos barra y puerta en esta fecha? (si el lugar maneja la barra, no se copia la carta)
  c_bar_on boolean := coalesce((p_data->>'bar_enabled')::boolean, true);
  c_door_on boolean := coalesce((p_data->>'door_enabled')::boolean, true);
begin
  if auth.uid() is null or not private.is_owner(p_from) then raise exception 'Solo un dueño puede crear una fecha.' using errcode = '42501'; end if;
  select * into v_src from events where id = p_from;
  if v_src.is_sandbox then raise exception 'Creala desde una fecha real, no desde la prueba.' using errcode = '22023'; end if;
  begin v_starts := (p_data->>'starts_at')::timestamptz; exception when others then v_starts := null; end;
  if v_starts is null then raise exception 'Falta el día y la hora.' using errcode = '22023'; end if;
  if v_starts < now() then raise exception 'La fecha ya pasó.' using errcode = '22023'; end if;
  if v_cover is not null and v_cover !~ '^https://' then raise exception 'La imagen de portada no es válida.' using errcode = '22023'; end if;
  -- Lo que se copia a la fecha nueva no se reparte a las otras fechas (el equipo compartido ya está en ellas, y la
  -- fecha de origen puede estar desactualizada si ya terminó).
  perform set_config('mc.copiando_fecha', '1', true);

  insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings)
  values (v_ev, coalesce(v_name, v_src.name), v_starts,
          coalesce(nullif(btrim(p_data->>'venue'), ''), v_src.venue),
          coalesce(nullif(btrim(p_data->>'address'), ''), v_src.address),
          coalesce(nullif(p_data->>'capacity', '')::int, v_src.capacity),
          coalesce(nullif(btrim(p_data->>'doors_open'), ''), v_src.doors_open),
          coalesce(nullif(p_data->>'min_age', '')::int, v_src.min_age),
          'borrador',
          (coalesce(v_src.settings, '{}'::jsonb) - 'site_gate_enabled' - 'site_gate_until' - 'sale_opens_at' - 'archived_types' - 'cover'
             - 'bar_enabled' - 'door_enabled' - 'venue_plan' - 'web_hidden')
            || private.event_internal(p_from)  -- el disparador los guarda aparte
            || case when v_cover is null then '{}'::jsonb else jsonb_build_object('cover', v_cover) end
            || jsonb_build_object('bar_enabled', c_bar_on, 'door_enabled', c_door_on));

  -- Dueños siempre (el que crea, y los demás dueños de la fecha de origen).
  insert into event_roles (user_id, event_id, role, active)
    select distinct r.user_id, v_ev, 'owner'::app_role, true from event_roles r where r.event_id = p_from and r.role = 'owner' and r.active
  on conflict (user_id, event_id, role) do nothing;
  insert into event_roles (user_id, event_id, role, active) values (auth.uid(), v_ev, 'owner', true)
  on conflict (user_id, event_id, role) do update set active = true;

  if c_types then
    for t in select * from ticket_types where event_id = p_from and archived_at is null order by sort_order loop
      v_new := gen_random_uuid(); m_type := m_type || jsonb_build_object(t.id, v_new);
      insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false, 'choices', '[]'::jsonb, 'commission_pct', private.type_commission(t.id)))).*;
      for b in select * from batches where ticket_type_id = t.id loop
        m_batch := m_batch || jsonb_build_object(b.id, gen_random_uuid());
        insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0,
          -- Las tandas con apertura o cierre programados se corren a la fecha nueva (mismo tiempo antes de la fiesta).
          'opens_at', b.opens_at + (v_starts - v_src.starts_at), 'closes_at', b.closes_at + (v_starts - v_src.starts_at)))).*;
      end loop;
    end loop;
    -- Las elecciones apuntan a los adicionales nuevos (recién ahora existen todos).
    update ticket_types n set choices = private.remap_choices(o.choices, m_type) from ticket_types o
     where o.event_id = p_from and o.choices <> '[]'::jsonb and m_type ? o.id::text and n.id = (m_type->>o.id::text)::uuid;
  end if;

  if c_bar and c_bar_on then
    for p in select * from bar_products where event_id = p_from loop
      m_prod := m_prod || jsonb_build_object(p.id, gen_random_uuid());
      insert into bar_products select (jsonb_populate_record(null::bar_products, to_jsonb(p) || jsonb_build_object('id', m_prod->>p.id::text, 'event_id', v_ev))).*;
    end loop;
    insert into bar_product_costs (product_id, event_id, unit_cost)
      select (m_prod->>c.product_id::text)::uuid, v_ev, c.unit_cost from bar_product_costs c where c.event_id = p_from and m_prod ? c.product_id::text;
  end if;

  if c_team then
    insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
      select r.user_id, v_ev, r.role, r.parent_id, true, r.bar_lead from event_roles r
       where r.event_id = p_from and r.active and r.role not in ('cliente', 'invitado')
    on conflict (user_id, event_id, role) do nothing;
    insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
      select p2.user_id, v_ev, p2.code, p2.slug, p2.guest_quota, p2.cash_limit, p2.can_sell from promoters p2
       where p2.event_id = p_from
         and exists (select 1 from event_roles r where r.event_id = p_from and r.user_id = p2.user_id and r.active and r.role in ('rrpp', 'organizador', 'owner'))
    on conflict do nothing;
    -- El equipo vigente es el de las fechas abiertas: si después de la fecha de origen hubo altas, bajas o cambios de link,
    -- manda eso (la de origen puede haber terminado y quedado vieja).
    insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
      select distinct on (r.user_id, r.role) r.user_id, v_ev, r.role, r.parent_id, r.active, r.bar_lead
        from event_roles r join events e on e.id = r.event_id
       where e.id in (select private.open_events()) and e.id <> v_ev and r.role not in ('cliente', 'invitado')
       order by r.user_id, r.role, e.starts_at
    on conflict (user_id, event_id, role) do update set parent_id = excluded.parent_id, active = excluded.active, bar_lead = excluded.bar_lead;
    insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
      select distinct on (p2.user_id) p2.user_id, v_ev, p2.code, p2.slug, p2.guest_quota, p2.cash_limit, p2.can_sell
        from promoters p2 join events e on e.id = p2.event_id
       where e.id in (select private.open_events()) and e.id <> v_ev
         and not exists (select 1 from promoters x where x.event_id = v_ev and x.user_id <> p2.user_id and (x.code = p2.code or x.slug = p2.slug))
       order by p2.user_id, e.starts_at
    on conflict (user_id, event_id) do update set code = excluded.code, slug = excluded.slug, guest_quota = excluded.guest_quota,
      cash_limit = excluded.cash_limit, can_sell = excluded.can_sell;
    -- Invitaciones que todavía no se aceptaron: siguen valiendo para la fecha nueva.
    insert into event_invitations (event_id, email, name, role, parent_id, created_by)
      select v_ev, i.email, i.name, i.role, i.parent_id, auth.uid() from event_invitations i
       where i.event_id = p_from and i.accepted_at is null and i.revoked_at is null and i.role <> 'invitado'
    on conflict (event_id, email, role) do nothing;
  end if;

  if c_rules then
    insert into commission_rules select (jsonb_populate_record(null::commission_rules, to_jsonb(r) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'ticket_type_id', m_type->>r.ticket_type_id::text, 'batch_id', m_batch->>r.batch_id::text))).*
      from commission_rules r where r.event_id = p_from and r.active
        and (r.ticket_type_id is null or m_type ? r.ticket_type_id::text) and (r.batch_id is null or m_batch ? r.batch_id::text)
        and (r.promoter_id is null or (c_team and exists (select 1 from promoters x where x.event_id = v_ev and x.user_id = r.promoter_id)));
    insert into promoter_goals select (jsonb_populate_record(null::promoter_goals, to_jsonb(g) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'reward_ticket_type_id', m_type->>g.reward_ticket_type_id::text))).*
      from promoter_goals g where g.event_id = p_from and g.active
        and (g.reward_ticket_type_id is null or m_type ? g.reward_ticket_type_id::text)
        and (g.promoter_id is null or (c_team and exists (select 1 from promoters x where x.event_id = v_ev and x.user_id = g.promoter_id)));
  end if;

  if c_block then
    insert into blacklist (event_id, dni, name, reason, at, "by")
      select v_ev, dni, name, reason, at, "by" from blacklist where event_id = p_from
    on conflict (event_id, dni) do nothing;
  end if;

  perform set_config('mc.copiando_fecha', '', true);
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_ev, auth.uid(), 'evento.creado', 'events', v_ev::text,
          jsonb_build_object('desde', p_from, 'copia', p_copy, 'nombre', coalesce(v_name, v_src.name), 'fecha', v_starts));
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_from, auth.uid(), 'evento.creado', 'events', v_ev::text, jsonb_build_object('fecha_nueva', v_ev, 'fecha', v_starts));
  
  update public.events set
    ends_at = nullif(p_data->>'ends_at', '')::timestamptz,
    settings = settings || jsonb_build_object(
      'web_hidden', coalesce((p_data->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((p_data->>'show_remaining')::boolean, false)
    )
    where id = v_ev;
  return v_ev;

end $function$;

CREATE OR REPLACE FUNCTION public.sandbox_reset(p_from uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_src events; v_ev uuid := gen_random_uuid(); t ticket_types; b batches; p bar_products; v_new uuid;
  m_type jsonb := '{}'; m_batch jsonb := '{}'; m_prod jsonb := '{}';
  v_benefit benefits; v_bid uuid; v_type uuid; v_product uuid; i int;
begin
  if auth.uid() is null or not private.is_owner(p_from) then raise exception 'Solo un dueño puede armar la fiesta de prueba.' using errcode = '42501'; end if;
  select * into v_src from events where id = p_from;
  if v_src.is_sandbox then raise exception 'Reiniciala desde la fiesta real.' using errcode = '22023'; end if;
  update events set sandbox_closed_at = now() where is_sandbox and sandbox_closed_at is null;
  insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings, is_sandbox)
  values (v_ev, 'PRUEBA · ' || v_src.name, v_src.starts_at, v_src.venue, v_src.address, v_src.capacity, v_src.doors_open, v_src.min_age, 'en_venta',
          coalesce(v_src.settings, '{}'::jsonb) - 'site_gate_enabled' - 'site_gate_until' - 'sale_opens_at' - 'archived_types' || private.event_internal(p_from), true);

  -- Catálogo (cupos en cero) y carta, anotando qué id nuevo corresponde a cada viejo.
  for t in select * from ticket_types where event_id = p_from and archived_at is null order by sort_order loop
    v_new := gen_random_uuid(); m_type := m_type || jsonb_build_object(t.id, v_new);
    insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false, 'choices', '[]'::jsonb, 'commission_pct', private.type_commission(t.id)))).*;
    for b in select * from batches where ticket_type_id = t.id loop
      m_batch := m_batch || jsonb_build_object(b.id, gen_random_uuid());
      insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0))).*;
    end loop;
  end loop;
  -- Las elecciones apuntan a los adicionales nuevos (recién ahora existen todos).
  update ticket_types n set choices = private.remap_choices(o.choices, m_type) from ticket_types o
   where o.event_id = p_from and o.choices <> '[]'::jsonb and m_type ? o.id::text and n.id = (m_type->>o.id::text)::uuid;
  for p in select * from bar_products where event_id = p_from loop
    m_prod := m_prod || jsonb_build_object(p.id, gen_random_uuid());
    insert into bar_products select (jsonb_populate_record(null::bar_products, to_jsonb(p) || jsonb_build_object('id', m_prod->>p.id::text, 'event_id', v_ev))).*;
  end loop;
  -- Lo que nos sale cada bebida cerrada, para ver la ganancia también en la prueba.
  insert into bar_product_costs (product_id, event_id, unit_cost)
    select (m_prod->>c.product_id::text)::uuid, v_ev, c.unit_cost from bar_product_costs c where c.event_id = p_from and m_prod ? c.product_id::text;
  insert into event_roles (user_id, event_id, role, active)
    select distinct r.user_id, v_ev, 'owner'::app_role, true from event_roles r where r.event_id = p_from and r.role = 'owner' and r.active;

  -- Códigos de descuento reales (sin usos) y comisiones/objetivos generales (no los de cada pública real).
  insert into coupons select (jsonb_populate_record(null::coupons, to_jsonb(c) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev, 'uses', 0, 'promoter_id', null))).*
    from coupons c where c.event_id = p_from;
  insert into commission_rules select (jsonb_populate_record(null::commission_rules, to_jsonb(r) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
      'ticket_type_id', m_type->>r.ticket_type_id::text, 'batch_id', m_batch->>r.batch_id::text))).*
    from commission_rules r where r.event_id = p_from and r.promoter_id is null
      and (r.ticket_type_id is null or m_type ? r.ticket_type_id::text) and (r.batch_id is null or m_batch ? r.batch_id::text);
  insert into promoter_goals select (jsonb_populate_record(null::promoter_goals, to_jsonb(g) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
      'reward_ticket_type_id', m_type->>g.reward_ticket_type_id::text))).*
    from promoter_goals g where g.event_id = p_from and g.promoter_id is null
      and (g.reward_ticket_type_id is null or m_type ? g.reward_ticket_type_id::text);
  insert into blacklist (event_id, dni, name, reason, at, "by")
    select v_ev, dni, name, reason, at, auth.uid() from blacklist where event_id = p_from;

  -- Regalos reales: los mismos, con 3 links nuevos sin usar cada uno.
  for v_benefit in select * from benefits where event_id = p_from
      and (ticket_type_id is null or m_type ? ticket_type_id::text) and (product_id is null or m_prod ? product_id::text) loop
    insert into benefits select (jsonb_populate_record(null::benefits, to_jsonb(v_benefit) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'ticket_type_id', m_type->>v_benefit.ticket_type_id::text, 'product_id', m_prod->>v_benefit.product_id::text, 'claim_until', null))).*
      returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end loop;

  -- Ejemplos para probar.
  insert into coupons (event_id, code, kind, value, max_uses, uses) values
    (v_ev, 'PRUEBA10', 'porcentaje', 10, 100, 0),
    (v_ev, 'PRUEBA50', 'porcentaje', 50, 5, 0),
    (v_ev, 'MENOS5000', 'monto', 5000, 50, 0),
    (v_ev, 'AGOTADO', 'porcentaje', 20, 1, 1),
    (v_ev, 'MALA' || upper(substr(md5(gen_random_uuid()::text), 1, 4)), 'porcentaje', 15, 20, 0)
  on conflict (event_id, code) do nothing;
  select id into v_type from ticket_types where event_id = v_ev and active and coalesce(sector, 'comun') = 'comun' order by sort_order limit 1;
  select id into v_product from bar_products where event_id = v_ev order by name limit 1;
  if v_type is not null then
    insert into benefits (event_id, title, kind, ticket_type_id, quantity, note) values (v_ev, 'Prueba · entrada de regalo', 'entrada', v_type, 1, 'Ejemplo del entorno de pruebas') returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end if;
  insert into benefits (event_id, title, kind, amount, note) values (v_ev, 'Prueba · $10.000 de saldo en la barra', 'saldo', 10000, 'Ejemplo del entorno de pruebas') returning id into v_bid;
  for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  if v_product is not null then
    insert into benefits (event_id, title, kind, product_id, quantity, note) values (v_ev, 'Prueba · producto de la barra', 'producto', v_product, 1, 'Ejemplo del entorno de pruebas') returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end if;
  insert into benefits (event_id, title, kind, pct, note) values (v_ev, 'Prueba · 20% de descuento en la barra', 'descuento', 20, 'Ejemplo del entorno de pruebas') returning id into v_bid;
  for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  insert into blacklist (event_id, dni, name, reason, "by") values (v_ev, '11111111', 'Persona bloqueada (ejemplo)', 'Ejemplo para probar la puerta y la compra', auth.uid())
    on conflict (event_id, dni) do nothing;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_from, auth.uid(), 'prueba.reiniciar', 'events', v_ev::text, jsonb_build_object('fiesta_de_prueba', v_ev));
  return v_ev;
end $function$;

CREATE OR REPLACE FUNCTION private.event_snapshot(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select jsonb_build_object(
    'tomado', now(),
    'evento', p_event,
    'events',            (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from events x where x.id = p_event),
    'ticket_types',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from ticket_types x where x.event_id = p_event),
    'event_private',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from event_private x where x.event_id = p_event),
    'ticket_type_private', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from ticket_type_private x where x.event_id = p_event),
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
    'place_holds',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from private.place_holds x where x.event_id = p_event),
    'event_roles',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from event_roles x where x.event_id = p_event),
    'event_invitations', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from event_invitations x where x.event_id = p_event),
    'blacklist',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from blacklist x where x.event_id = p_event),
    'regret_requests',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from regret_requests x where x.event_id = p_event),
    'mail_outbox',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from mail_outbox x where x.event_id = p_event),
    'refunds',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from refunds x where x.event_id = p_event),
    'audit_log',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from audit_log x where x.event_id = p_event),
    'profiles',          (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from profiles p where
      exists (select 1 from event_roles r where r.user_id = p.id and r.event_id = p_event)
      or exists (select 1 from orders o where o.buyer_id = p.id and o.event_id = p_event)
      or exists (select 1 from benefit_links l where l.claimed_by = p.id and l.event_id = p_event))
  )
$function$;
