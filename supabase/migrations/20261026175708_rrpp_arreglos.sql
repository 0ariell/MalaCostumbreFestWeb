-- APLICADA en Supabase (versión 20261026175708). Arregla B1, B3, B4, B6, B7, B14 y B15 de la auditoría RRPP.
-- Para volver atrás: supabase/volver-atras/20261026175708_rrpp_arreglos.sql (probado).
-- Aditiva e idempotente: no modifica ventas ni pagos históricos. Aplicar completa.

-- B1. Definición vigente: 20261018195125_pagar_publica_con_tope_y_auditoria.
-- El bloqueo dura hasta COMMIT y se toma ANTES de consultar el saldo. La función
-- sigue siendo VOLATILE: en READ COMMITTED la consulta posterior al bloqueo ve
-- los pagos confirmados por el anterior titular del bloqueo.
create or replace function public.owner_pay_promoter(p_event uuid, p_promoter uuid, p_amount integer, p_note text default null)
returns uuid language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_owed int; v_id uuid;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar pagos.' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'El monto tiene que ser mayor a 0.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('rrpp:payout:' || p_event::text || ':' || p_promoter::text, 0));
  select coalesce((x->>'owed')::int, 0) into v_owed
    from jsonb_array_elements(public.promoter_board(p_event)->'rows') x where x->>'promoter_id' = p_promoter::text;
  if v_owed is null then raise exception 'Esa pública no figura en la liquidación.' using errcode = '22023'; end if;
  if p_amount > v_owed then raise exception 'Se le debe % y estás registrando %: no se puede pagar de más.', v_owed, p_amount using errcode = '22023'; end if;
  insert into public.promoter_payouts(event_id, promoter_id, amount, note) values (p_event, p_promoter, p_amount, nullif(btrim(coalesce(p_note, '')), '')) returning id into v_id;
  perform private.audit(p_event, 'liquidacion.pago', 'promoter_payouts', v_id::text, jsonb_build_object('pública', p_promoter, 'monto', p_amount, 'debía', v_owed));
  return v_id;
end $$;
revoke all on function public.owner_pay_promoter(uuid, uuid, integer, text) from public, anon;
grant execute on function public.owner_pay_promoter(uuid, uuid, integer, text) to authenticated;
revoke insert on public.promoter_payouts from anon, authenticated;

-- B4. Se conserva el alcance del organizador sobre su equipo. La atribución
-- propia requiere rol comercial activo; orders conserva aparte buyer_id.
create or replace function private.visible_promoters(p_event uuid)
returns setof uuid language sql stable security definer set search_path = public, extensions as $$
  select auth.uid()
   where private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')
  union
  select user_id from event_roles
   where event_id = p_event and role = 'rrpp' and parent_id = auth.uid() and private.has_role(p_event, 'organizador');
$$;

-- B6. Parche sobre la última definición compuesta de create_order_for:
-- owner_sin_topes + links + sales_gate + cupon_reserva + maximo_por_persona.
-- Se reconoce la forma anterior o la forma corregida completa, nunca un
-- reemplazo silencioso ni una marca que permita omitir controles faltantes.
-- Un link de seña trae el código desde la base: si la pública ya no vende, se
-- cobra sin atribución en vez de dejar la seña imposible de pagar.
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure), chr(13), '');
  a := $old$  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active) for share of p;
  if v_promoter is not null and not (select p.can_sell from promoters p where p.user_id=v_promoter and p.event_id=p_event) then
    raise exception 'Este codigo de publica tiene las ventas deshabilitadas. Podes continuar sin codigo.' using errcode='42501';
  end if;$old$;
  b := $new$  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active and r.role in ('rrpp', 'organizador')) for share of p;
  if nullif(btrim(p_promoter_code), '') is not null and v_promoter is null and nullif(p_buyer->>'sales_link_token', '') is null then
    raise exception 'Este código de pública no está disponible. Podés continuar sin código.' using errcode='22023';
  end if;
  if v_promoter is not null and not (select p.can_sell from promoters p where p.user_id=v_promoter and p.event_id=p_event) then
    raise exception 'Este código de pública tiene las ventas deshabilitadas. Podés continuar sin código.' using errcode='42501';
  end if;$new$;
  if (length(v) - length(replace(v, b, ''))) = length(b) then
    null; -- Ya aplicada.
  elsif (length(v) - length(replace(v, a, ''))) = length(a) then
    execute replace(v, a, b);
  else
    raise exception 'create_order_for cambió (atribución RRPP): revisar antes de aplicar';
  end if;
end $d$;

-- B3/B7/B14. Definición vigente reconstruida desde negocio_n2, señas,
-- comision_vip_gratuita y ranking_base_y_publicas_inactivas (último parche).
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
     where r.event_id = p_event and r.role = 'rrpp' and (r.active or exists (select 1 from tickets tk where tk.event_id = p_event and tk.promoter_id = r.user_id) or exists (select 1 from promoter_payouts po where po.event_id = p_event and po.promoter_id = r.user_id))
  ), sold as (
    select t.promoter_id,
           count(*) filter (where tt.commission_pct is null and not b.free) as entries,
           count(*) filter (where tt.commission_pct is null and not b.free and t.status = 'usada') as checked_in
      from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
      join orders o on o.id = t.order_id
     where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
     group by 1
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
    select pr.user_id, pr.name, coalesce(s.entries, 0) as entries, coalesce(s.checked_in, 0) as checked_in,
           coalesce(v.units, 0) as vip_units, coalesce(v.amount, 0) as vip_amount, coalesce(v.commission, 0) as vip_commission,
           coalesce((select sum(amount) from promoter_payouts po where po.event_id = p_event and po.promoter_id = pr.user_id), 0) as paid
      from prom pr left join sold s on s.promoter_id = pr.user_id left join vip v on v.promoter_id = pr.user_id
  ), goals as (
    select b.*,
      (select case when v_mode = 'acumulado' then coalesce(sum(g.reward), 0)
              else coalesce((array_agg(g.reward order by g.min_count desc, g.reward desc))[1], 0) end
         from promoter_goals g where g.event_id = p_event and g.active and (g.promoter_id is null or g.promoter_id = b.user_id)
          and g.min_count <= case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as goal_reward,
      (select min(g.min_count) from promoter_goals g where g.event_id = p_event and g.active
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as next_goal,
      (select g.reward from promoter_goals g where g.event_id = p_event and g.active
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end order by g.min_count limit 1) as next_reward
    from base b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'promoter_id', g.user_id, 'name', g.name, 'entries', g.entries, 'checked_in', g.checked_in, 'vip_units', g.vip_units,
      'next_goal', g.next_goal, 'me', g.user_id = auth.uid())
    || case when v_owner or g.user_id = auth.uid() then jsonb_build_object(
      'next_reward', g.next_reward,
      'vip_amount', g.vip_amount, 'vip_commission', g.vip_commission, 'goal_reward', g.goal_reward,
      'earned', g.vip_commission + g.goal_reward, 'paid', g.paid, 'owed', g.vip_commission + g.goal_reward - g.paid) else '{}'::jsonb end
    order by g.entries desc, g.vip_units desc, g.name), '[]'::jsonb)
    into v_rows from goals g;
  return jsonb_build_object('mode', v_mode, 'basis', v_basis, 'rows', v_rows);
end $$;
revoke execute on function public.promoter_board(uuid) from public, anon;
grant execute on function public.promoter_board(uuid) to authenticated;

-- B7. Se mantiene el requisito de rol comercial del lector para no abrir los
-- objetivos generales a clientes. Los owners siguen viendo todos.
alter policy goals_read on public.promoter_goals to authenticated using (
  event_id in (select private.my_owned_events())
  or ((private.has_role(event_id, 'rrpp') or private.has_role(event_id, 'organizador'))
      and (promoter_id is null or promoter_id = (select auth.uid())))
);

-- B15. Última definición: 20261013210620_efectivo_y_listas. Se conserva cupo,
-- normalización, blacklist, duplicados, reactivación, auditoría y excepción owner.
create or replace function public.add_guest(p_event uuid, p_name text, p_dni text, p_kind guest_kind)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_p promoters; v_n int; v_id uuid; v_owner boolean := private.is_owner(p_event);
  v_name text := btrim(coalesce(p_name, '')); v_dni text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
begin
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  select * into v_p from promoters where user_id = auth.uid() and event_id = p_event for update;
  if not found and not v_owner then raise exception 'No tenés lista asignada.' using errcode = '42501'; end if;
  -- Pausar ventas (can_sell) no cierra la lista: eso queda como decisión del dueño.
  if not v_owner and not (private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Tu lista no está habilitada.' using errcode = '42501';
  end if;
  if v_p.user_id is not null then
    select count(*) into v_n from guest_list where event_id = p_event and promoter_id = auth.uid() and removed_at is null;
    if v_n >= v_p.guest_quota then raise exception 'Llegaste a tu cupo de % invitados.', v_p.guest_quota using errcode = '22023'; end if;
  end if;
  if exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'Esa persona está bloqueada.' using errcode = '42501';
  end if;
  if exists (select 1 from guest_list where event_id = p_event and dni = v_dni and removed_at is null) then
    raise exception 'Esa persona ya está en una lista.' using errcode = '23505';
  end if;
  update guest_list set removed_at = null, promoter_id = auth.uid(), name = v_name, kind = p_kind, checked_in_at = null,
         valid_until = case p_kind when 'free' then '01:30' when 'descuento' then '02:00' end,
         discount_pct = case p_kind when 'descuento' then 50 end, created_at = now()
   where event_id = p_event and dni = v_dni and removed_at is not null
  returning id into v_id;
  if v_id is not null then
    perform private.audit(p_event, 'lista.agregar', 'guest', v_id::text, jsonb_build_object('nombre', v_name));
    return v_id;
  end if;
  insert into guest_list (event_id, promoter_id, name, dni, kind, valid_until, discount_pct)
  values (p_event, auth.uid(), v_name, v_dni, p_kind,
          case p_kind when 'free' then '01:30' when 'descuento' then '02:00' end,
          case p_kind when 'descuento' then 50 end)
  returning id into v_id;
  perform private.audit(p_event, 'lista.agregar', 'guest', v_id::text, jsonb_build_object('nombre', v_name));
  return v_id;
end $$;
revoke execute on function public.add_guest(uuid, text, text, guest_kind) from public, anon;
grant execute on function public.add_guest(uuid, text, text, guest_kind) to authenticated;

-- API pública mínima para el navegador ("Te atiende Juana"): solo el nombre de pila,
-- para no exponer nombres completos (promoters es legible por anon). can_sell=false se
-- devuelve como tal mientras el rol comercial siga activo; sin rol comercial, SQL NULL.
-- Normaliza igual que create_order_for.
create or replace function public.promoter_public(p_event uuid, p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', split_part(btrim(pr.name), ' ', 1), 'can_sell', p.can_sell)
    from public.promoters p join public.profiles pr on pr.id = p.user_id
   where p.event_id = p_event and nullif(btrim(p_code), '') is not null
     and (lower(p.slug) = lower(btrim(p_code)) or lower(p.code) = lower(btrim(p_code)))
     and exists (select 1 from public.event_roles r where r.event_id = p.event_id and r.user_id = p.user_id
                  and r.active and r.role in ('rrpp', 'organizador'))
   order by p.user_id limit 1;
$$;
revoke all on function public.promoter_public(uuid, text) from public;
grant execute on function public.promoter_public(uuid, text) to anon, authenticated;
