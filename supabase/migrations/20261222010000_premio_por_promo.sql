-- Premios de entrada para públicas (decisión 021): cada 2 generales, o cada promo de grupo (de 2 o de 5), suman lo mismo.
-- `promoter_board` devuelve `reward_points` (entrada individual = 1, promo de grupo = 2) y `claim_goal_reward`
-- compara el objetivo con esos puntos. Los objetivos en plata siguen contando entradas (personas), igual que antes, y
-- ahora `goal_reward`, `next_goal` y `next_reward` miran solo los objetivos con plata: un premio de entrada no tapa a otro.
-- No cambia permisos ni datos.
--
-- Volver atrás (con CREATE OR REPLACE, sin borrar las funciones: perderían sus permisos): recrear `promoter_board` como en 00000000000000_baseline.sql y `claim_goal_reward` como en
-- 20261213170000_codigos_de_error.sql. Antes, pausar los objetivos de entrada de más de 2 (una Promo 5 daría 2).

CREATE OR REPLACE FUNCTION public.promoter_board(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_owner boolean := private.is_owner(p_event); v_mode text; v_basis text; v_rows jsonb;
begin
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select coalesce(settings->>'goal_mode', 'mayor'), coalesce(settings->>'goal_basis', 'pagadas') into v_mode, v_basis from events where id = p_event;
  with prom as (
    select r.user_id, p.name from event_roles r join profiles p on p.id = r.user_id
     where r.event_id = p_event and r.role = 'rrpp' and (v_owner or r.user_id in (select private.visible_promoters(p_event))) and (r.active or exists (select 1 from tickets tk where tk.event_id = p_event and tk.promoter_id = r.user_id) or exists (select 1 from promoter_payouts po where po.event_id = p_event and po.promoter_id = r.user_id))
  ), sold as (
    select t.promoter_id,
           count(*) filter (where tt.commission_pct is null and not b.free) as entries,
           count(*) filter (where tt.commission_pct is null and not b.free and t.status = 'usada') as checked_in
      from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
      join orders o on o.id = t.order_id
     where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
     group by 1
  ), puntos as (
    -- Para los premios de entrada: cada entrada individual vale 1 y cada promo de grupo vale 2, sea de 2 o de 5
    -- (por compra; alcanza con que quede válida, o haya ingresado, al menos una de sus personas).
    select x.promoter_id, sum(case when x.per_unit > 1 then 2 * ceil(x.n::numeric / x.per_unit) else x.n end)::int as points
      from (
        select t.promoter_id, greatest(1, tt.people_per_unit) as per_unit, count(*) as n
          from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
          join orders o on o.id = t.order_id
         where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
           and tt.commission_pct is null and not b.free and (v_basis <> 'ingresadas' or t.status = 'usada')
         group by t.promoter_id, t.order_id, tt.id, tt.people_per_unit
      ) x group by 1
  ), vip as (
    select o.promoter_id, sum(i.quantity) as units,
           sum(round(i.quantity * i.unit_price * net.factor * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total))))) as amount,
           sum(round(i.quantity * i.unit_price * net.factor * tt.commission_pct / 100.0 * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total)))))::int as commission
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
     where o.event_id = p_event and o.status = 'pagada' and o.promoter_id is not null and tt.commission_pct is not null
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
      'next_goal', g.next_goal, 'reward_points', g.reward_points, 'me', g.user_id = auth.uid())
    || case when v_owner or g.user_id = auth.uid() then jsonb_build_object(
      'next_reward', g.next_reward,
      'vip_amount', g.vip_amount, 'vip_commission', g.vip_commission, 'goal_reward', g.goal_reward,
      'earned', g.vip_commission + g.goal_reward, 'paid', g.paid, 'owed', g.vip_commission + g.goal_reward - g.paid) else '{}'::jsonb end
    order by g.entries desc, g.vip_units desc, g.name), '[]'::jsonb)
    into v_rows from goals g;
  return jsonb_build_object('mode', v_mode, 'basis', v_basis, 'rows', v_rows);
end $$;

CREATE OR REPLACE FUNCTION public.claim_goal_reward(p_goal uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_g promoter_goals; v_row jsonb; v_board jsonb; v_count int; v_b uuid; v_l uuid; v_order uuid;
begin
  select * into v_g from promoter_goals where id=p_goal for update;
  if not found or auth.uid() is null or not private.has_role(v_g.event_id,'rrpp') or not v_g.active
    or (v_g.promoter_id is not null and v_g.promoter_id<>auth.uid()) then raise exception 'No podés reclamar este objetivo.' using errcode='42501'; end if;
  select order_id into v_order from goal_awards where goal_id=p_goal and promoter_id=auth.uid();
  if found then return v_order; end if;
  if v_g.reward_ticket_type_id is null then raise exception 'Este objetivo no tiene un premio de entrada o mesa.' using errcode = '22023'; end if;
  if not exists(select 1 from ticket_types where id=v_g.reward_ticket_type_id and event_id=v_g.event_id and archived_at is null) then raise exception 'El premio ya no está disponible.' using errcode = 'MC110'; end if;
  v_board := promoter_board(v_g.event_id);
  select value into v_row from jsonb_array_elements(v_board->'rows') where (value->>'promoter_id')::uuid=auth.uid();
  v_count := coalesce((v_row->>'reward_points')::int,0);
  if v_count<v_g.min_count then raise exception 'Todavía no alcanzaste este objetivo.' using errcode = 'MC109'; end if;
  insert into benefits(event_id,title,kind,ticket_type_id,quantity)
    values(v_g.event_id,'Premio por '||v_g.min_count||' entradas','entrada',v_g.reward_ticket_type_id,v_g.reward_quantity) returning id into v_b;
  insert into benefit_links(benefit_id,event_id,claimed_by,claimed_at) values(v_b,v_g.event_id,auth.uid(),now()) returning id into v_l;
  perform redeem_benefit(v_l);
  select order_id into v_order from benefit_links where id=v_l;
  insert into goal_awards(goal_id,promoter_id,order_id) values(p_goal,auth.uid(),v_order);
  perform private.audit(v_g.event_id,'objetivo.premio','goal',p_goal::text,jsonb_build_object('order_id',v_order));
  return v_order;
end $function$;
