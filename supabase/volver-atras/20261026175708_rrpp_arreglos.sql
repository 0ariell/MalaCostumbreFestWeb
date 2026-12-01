-- VOLVER ATRÁS de 20261026175708_rrpp_arreglos (solo si hace falta, NO es una migración). Restaura
-- las definiciones de producción tomadas el 2026-10-26 antes de aplicar. No toca datos.
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure), chr(13), '');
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
  a := $old$  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active) for share of p;
  if v_promoter is not null and not (select p.can_sell from promoters p where p.user_id=v_promoter and p.event_id=p_event) then
    raise exception 'Este codigo de publica tiene las ventas deshabilitadas. Podes continuar sin codigo.' using errcode='42501';
  end if;$old$;
  if (length(v) - length(replace(v, b, ''))) = length(b) then execute replace(v, b, a); end if;
end $d$;

create or replace function public.owner_pay_promoter(p_event uuid, p_promoter uuid, p_amount integer, p_note text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_owed int; v_id uuid;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar pagos.' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'El monto tiene que ser mayor a 0.' using errcode = '22023'; end if;
  select coalesce((x->>'owed')::int, 0) into v_owed
    from jsonb_array_elements(public.promoter_board(p_event)->'rows') x where x->>'promoter_id' = p_promoter::text;
  if v_owed is null then raise exception 'Esa pública no figura en la liquidación.' using errcode = '22023'; end if;
  if p_amount > v_owed then raise exception 'Se le debe % y estás registrando %: no se puede pagar de más.', v_owed, p_amount using errcode = '22023'; end if;
  insert into public.promoter_payouts(event_id, promoter_id, amount, note) values (p_event, p_promoter, p_amount, nullif(btrim(coalesce(p_note, '')), '')) returning id into v_id;
  perform private.audit(p_event, 'liquidacion.pago', 'promoter_payouts', v_id::text, jsonb_build_object('pública', p_promoter, 'monto', p_amount, 'debía', v_owed));
  return v_id;
end $$;

create or replace function private.visible_promoters(p_event uuid)
returns setof uuid language sql stable security definer set search_path = public, extensions as $$
  select auth.uid()
  union
  select user_id from event_roles
   where event_id = p_event and role = 'rrpp' and parent_id = auth.uid() and private.has_role(p_event, 'organizador');
$$;

-- promoter_board: comisión sin reparto de cupón, max(reward) y next_reward visible para todos.
do $d$
declare v text;
begin
  v := replace(pg_get_functiondef('public.promoter_board(uuid)'::regprocedure), chr(13), '');
  v := replace(v, ' * net.factor', '');
  v := replace(v, $x$
      -- subtotal ya descuenta el cupón, sin los cargos. El denominador incluye
      -- TODAS las líneas, también generales, para repartir proporcionalmente.
      -- En señas subtotal es el primer cobro menos cargos: no es un descuento;
      -- se conserva su proporción cobrada/contrato, incluido balance_paid.
      cross join lateral (
        select case when o.contract_total is null then
          o.subtotal::numeric / greatest(1, (select sum(oi.quantity::numeric * oi.unit_price) from order_items oi where oi.order_id = o.id))
          else 1::numeric end as factor
      ) net$x$, '');
  v := replace(v, 'else coalesce((array_agg(g.reward order by g.min_count desc, g.reward desc))[1], 0) end', 'else coalesce(max(g.reward), 0) end');
  v := replace(v, '''next_goal'', g.next_goal, ''me''', '''next_goal'', g.next_goal, ''next_reward'', g.next_reward, ''me''');
  v := replace(v, E'jsonb_build_object(\n      ''next_reward'', g.next_reward,\n', E'jsonb_build_object(\n');
  execute v;
end $d$;

alter policy goals_read on public.promoter_goals to authenticated using (
  event_id in (select private.my_owned_events()) or private.has_role(event_id, 'rrpp') or private.has_role(event_id, 'organizador'));

-- add_guest: quitar el control de rol comercial agregado.
do $d$
declare v text;
begin
  v := replace(pg_get_functiondef('public.add_guest(uuid,text,text,guest_kind)'::regprocedure), chr(13), '');
  v := replace(v, $x$  -- Pausar ventas (can_sell) no cierra la lista: eso queda como decisión del dueño.
  if not v_owner and not (private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Tu lista no está habilitada.' using errcode = '42501';
  end if;
$x$, '');
  execute v;
end $d$;

drop function if exists public.promoter_public(uuid, text);
