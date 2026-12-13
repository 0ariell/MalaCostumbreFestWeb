-- F2.6 (cierre) · Códigos de error estables: los 28 avisos que quedaban sin código en 13 funciones (docs/errores.md).
-- Solo se agrega `using errcode = '...'` a cada `raise exception`: el texto y la lógica no cambian (se generó desde la
-- definición publicada, idéntica en el repo y en producción el 13/12, md5 de pg_get_functiondef).
-- Nuevos: compra MC102–MC110, panel MC402–MC403, pagos MC501–MC503; el resto, datos inválidos (22023).
-- Antes devolvían P0001 (genérico). Nadie decidía por P0001 ni por estos textos (web, Edge Functions y base revisadas).
--
-- Volver atrás: volver a crear cada función como está en su migración anterior (baseline
-- 00000000000000_baseline.sql o la última que la redefine: buscar "function public.<nombre>" en supabase/migrations/).
-- Sin datos que restaurar.

CREATE OR REPLACE FUNCTION private.deposit_due_at(p_event uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_start timestamp; v_time time; v_date date;
begin
  select e.starts_at at time zone 'America/Argentina/Buenos_Aires',
         coalesce(nullif(e.settings->>'deposit_due_time','')::time,time '04:00')
    into v_start,v_time from events e where e.id=p_event;
  if v_start is null then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  v_date:=v_start::date;
  if v_start::time>=v_time then v_date:=v_date+1; end if;
  return (v_date+v_time) at time zone 'America/Argentina/Buenos_Aires';
end $function$;

CREATE OR REPLACE FUNCTION private.web_guard(p_scope text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not private.is_any_owner() then raise exception 'Solo un dueño puede editar la web.' using errcode = '42501'; end if;
  if not private.web_scope_ok(p_scope) then raise exception 'No encontramos esa fecha.' using errcode = '22023'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_total int; v_bal int := 0; v_from int := 0; v_sale uuid;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select sum(p.price * (i->>'quantity')::int) into v_total
    from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event and p.active;
  if v_total is null or v_total <= 0 then raise exception 'Pedido inválido' using errcode = '22023'; end if;
  if p_wallet is not null then
    select balance into v_bal from wallets where id = p_wallet and event_id = p_event for update;
    v_from := least(coalesce(v_bal, 0), v_total);
    update wallets set balance = balance - v_from where id = p_wallet;
  end if;
  insert into bar_sales (event_id, station, items, total, from_wallet, wallet_id, paid_extra, extra_method, by)
  values (p_event, p_station, p_items, v_total, v_from, p_wallet, v_total - v_from,
          case when v_total > v_from then p_method end, auth.uid())
  returning id into v_sale;
  if v_from > 0 then
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (p_wallet, -v_from, 'consumo', v_sale, auth.uid());
  end if;
  return jsonb_build_object('sale_id', v_sale, 'total', v_total, 'from_wallet', v_from, 'extra', v_total - v_from, 'balance', v_bal - v_from);
end $function$;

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
  v_count := coalesce((v_row->>case when v_board->>'basis'='ingresadas' then 'checked_in' else 'entries' end)::int,0);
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

CREATE OR REPLACE FUNCTION public.confirm_payment(p_order uuid, p_mp_payment_id text, p_approved boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_o orders; v_i order_items; v_t ticket_types; v_b batches; v_w uuid; v_shared uuid; v_leader uuid; v_id uuid;
        v_credit int; v_people int; n int; m int; v_first text; v_tid uuid;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Orden inexistente' using errcode = 'MC501'; end if;
  if v_o.status = 'pagada' then return; end if;
  if v_o.status <> 'pendiente' then raise exception 'Orden no pendiente' using errcode = 'MC502'; end if;

  for v_i in select * from order_items where order_id = p_order loop
    update batches set reserved = greatest(0, reserved - v_i.quantity),
                       sold = sold + case when p_approved then v_i.quantity else 0 end
     where id = v_i.batch_id;
  end loop;

  if not p_approved then
    update orders set status = 'expirada' where id = p_order;
    update sales_links set order_id = null where order_id = p_order;
    return;
  end if;

  update orders set status = 'pagada', paid_at = now(), mp_payment_id = p_mp_payment_id where id = p_order;
  update coupons set uses = least(uses + 1, max_uses) where event_id = v_o.event_id and code = v_o.coupon_code;
  perform private.issue_settled_order(p_order);
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, null, 'orden.pagada', 'order', p_order::text, jsonb_build_object('pago', p_mp_payment_id, 'total', v_o.total, 'medio', v_o.pay_method));
end $function$;

CREATE OR REPLACE FUNCTION public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_uid uuid := auth.uid(); v_t ticket_types; v_b batches; v_i jsonb; v_q int; v_deposit int;
  v_total int := 0; v_now int := 0; v_items jsonb := '[]'; v_token uuid; v_seen uuid[] := '{}';
begin
  if v_uid is null or not (
    private.is_owner(p_event)
    or (p_promoter = v_uid and (private.has_role(p_event,'rrpp') or private.has_role(p_event,'organizador')))
    or (private.has_role(p_event,'organizador') and exists(select 1 from event_roles where event_id=p_event and user_id=p_promoter and parent_id=v_uid and role='rrpp' and active))
  ) then raise exception 'No podés crear links para esta pública.' using errcode='42501'; end if;
  perform 1 from promoters p where p.user_id=p_promoter and p.event_id=p_event and p.can_sell for share;
  if not found then raise exception 'Esta publica tiene las ventas deshabilitadas' using errcode='42501'; end if;
  if not exists(select 1 from promoters p join event_roles r on r.event_id=p.event_id and r.user_id=p.user_id
    where p.event_id=p_event and p.user_id=p_promoter and r.active and r.role in ('rrpp','organizador')) then
    raise exception 'La pública no tiene un código activo.' using errcode = 'MC108'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Elegí entre 1 y 20 productos.' using errcode = '22023'; end if;
  for v_i in select value from jsonb_array_elements(p_items) loop
    select * into v_t from ticket_types where id=(v_i->>'ticketTypeId')::uuid and event_id=p_event and archived_at is null and sellable;
    if not found then raise exception 'Producto no disponible.' using errcode = 'MC106'; end if;
    if v_t.id=any(v_seen) then raise exception 'Producto repetido.' using errcode = '22023'; end if;
    v_seen := array_append(v_seen,v_t.id);
    v_q := (v_i->>'quantity')::int;
    if v_q is null or v_q < 1 or v_q > least(100,v_t.max_per_order) then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_b from batches where ticket_type_id=v_t.id and quota-sold-reserved >= v_q
      and (opens_at is null or opens_at<=now()) and (closes_at is null or closes_at>now()) order by sort_order limit 1;
    if not found or v_b.free then raise exception 'La seña requiere un producto con precio y cupo disponible.' using errcode = '22023'; end if;
    v_deposit := coalesce((v_i->>'deposit')::int,v_b.price+v_b.service_fee);
    if v_deposit < v_b.price+v_b.service_fee and (v_t.kind not in ('mesa','vip') or not v_t.allow_deposit) then raise exception '% se paga completo: no admite seña.', v_t.name using errcode = 'MC107'; end if;
    if v_deposit <= v_b.service_fee or v_deposit > v_b.price+v_b.service_fee then raise exception 'La seña debe superar el cargo de servicio y no exceder el precio.' using errcode = '22023'; end if;
    v_total := v_total+(v_b.price+v_b.service_fee)*v_q;
    v_now := v_now+v_deposit*v_q;
    v_items := v_items || jsonb_build_array(jsonb_build_object('ticketTypeId',v_t.id,'quantity',v_q,'name',v_t.name,'fullAmount',(v_b.price+v_b.service_fee)*v_q));
  end loop;
  insert into sales_links(event_id,promoter_id,created_by,items,full_total,pay_now)
    values(p_event,p_promoter,v_uid,v_items,v_total,v_now) returning token into v_token;
  perform private.audit(p_event,'seña.link','sales_link',v_token::text,jsonb_build_object('total',v_total,'ahora',v_now));
  return v_token;
end $function$;

CREATE OR REPLACE FUNCTION public.create_sales_link_order_for(p_user uuid, p_token uuid, p_buyer jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_l sales_links; v_id uuid; v_full int; v_items jsonb; v_slug text;
begin
  select * into v_l from sales_links where token=p_token for update;
  if not found or v_l.expires_at<=now() then raise exception 'Este link venció.' using errcode = 'MC104'; end if;
  if v_l.order_id is not null then raise exception 'Este link ya tiene una compra. Revisá Mis entradas o pedí uno nuevo.' using errcode = 'MC105'; end if;
  if v_l.pay_now < v_l.full_total and exists (select 1 from jsonb_array_elements(v_l.items) x join ticket_types t on t.id = (x->>'ticketTypeId')::uuid where not t.allow_deposit) then
    raise exception 'Este link era con seña y ahora la mesa se paga completa. Pedí un link nuevo.' using errcode = 'MC102';
  end if;
  perform 1 from promoters p where p.event_id=v_l.event_id and p.user_id=v_l.promoter_id and p.can_sell for share;
  if not found then raise exception 'Esta publica tiene las ventas deshabilitadas' using errcode='42501'; end if;
  select slug into v_slug from promoters where event_id=v_l.event_id and user_id=v_l.promoter_id;
  select jsonb_agg(jsonb_build_object('ticket_type_id',x->>'ticketTypeId','quantity',(x->>'quantity')::int)) into v_items from jsonb_array_elements(v_l.items) x;
  v_id := create_order_for(p_user,v_l.event_id,v_items,p_buyer || jsonb_build_object('sales_link_token',v_l.token),v_slug,null);
  select total into v_full from orders where id=v_id for update;
  if v_full<>v_l.full_total then raise exception 'Cambió el precio. Pedí un nuevo link antes de pagar.' using errcode = 'MC103'; end if;
  update orders set contract_total=v_full, subtotal=v_l.pay_now-fees,total=v_l.pay_now, balance_due_at=case when v_full>v_l.pay_now then private.deposit_due_at(v_l.event_id) end where id=v_id;
  update sales_links set order_id=v_id where token=p_token;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.owner_web_publish(p_scope text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_draft jsonb;
begin
  perform private.web_guard(p_scope);
  select draft into v_draft from web_content where scope = p_scope for update;
  if v_draft is null then raise exception 'No hay cambios para publicar.' using errcode = 'MC402'; end if;
  update web_content set published = v_draft, published_at = now(), published_by = auth.uid(),
    draft = null, draft_at = null, draft_by = null where scope = p_scope;
  insert into web_versions (scope, content, published_by) values (p_scope, v_draft, auth.uid());
  perform private.audit(case when p_scope = 'marca' then null else p_scope::uuid end,
    'web.publicar', 'web', p_scope, '{}'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.owner_web_restore(p_version bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v web_versions;
begin
  select * into v from web_versions where id = p_version;
  if v.id is null then raise exception 'No encontramos esa versión.' using errcode = '22023'; end if;
  perform private.web_guard(v.scope);
  insert into web_content (scope, draft, draft_at, draft_by) values (v.scope, v.content, now(), auth.uid())
  on conflict (scope) do update set draft = excluded.draft, draft_at = now(), draft_by = auth.uid();
  return v.content;
end $function$;

CREATE OR REPLACE FUNCTION public.owner_web_save(p_scope text, p_content jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform private.web_guard(p_scope);
  if p_content is null or jsonb_typeof(p_content) <> 'object' then raise exception 'El contenido no es válido.' using errcode = '22023'; end if;
  if octet_length(p_content::text) > 200000 then raise exception 'Es demasiado contenido para una sola página.' using errcode = 'MC403'; end if;
  insert into web_content (scope, draft, draft_at, draft_by) values (p_scope, p_content, now(), auth.uid())
  on conflict (scope) do update set draft = excluded.draft, draft_at = now(), draft_by = auth.uid();
end $function$;

CREATE OR REPLACE FUNCTION public.receive_cash(p_event uuid, p_promoter uuid, p_amount integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_owed int; v_parent uuid;
begin
  select parent_id into v_parent from event_roles where user_id = p_promoter and event_id = p_event and role = 'rrpp';
  if not (private.is_owner(p_event) or (private.has_role(p_event, 'organizador') and v_parent = auth.uid())) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  perform 1 from promoters where user_id = p_promoter and event_id = p_event for update;
  select coalesce(sum(amount) filter (where kind in ('venta', 'ajuste')), 0) - coalesce(sum(amount) filter (where kind = 'rendicion'), 0)
    into v_owed from cash_ledger where event_id = p_event and promoter_id = p_promoter;
  if p_amount <= 0 or p_amount > v_owed then raise exception 'Monto inválido (debe %)', v_owed using errcode = '22023'; end if;
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, by)
  values (p_event, 'rendicion', p_amount, p_promoter, coalesce(v_parent, auth.uid()), auth.uid());
  perform private.audit(p_event, 'caja.rendicion', 'cash', p_promoter::text, jsonb_build_object('monto', p_amount));
end $function$;

CREATE OR REPLACE FUNCTION public.sales_link_preview(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_l sales_links; v_code text;
begin
select * into v_l from sales_links where token=p_token;
if not found or v_l.expires_at<=now() or v_l.order_id is not null then raise exception 'Este link vencio o ya fue utilizado. Pedi uno nuevo.' using errcode = 'MC104'; end if;
select p.slug into v_code from promoters p where p.event_id=v_l.event_id and p.user_id=v_l.promoter_id and p.can_sell;
if not found then raise exception 'Esta publica tiene las ventas deshabilitadas. Pedi otro link.' using errcode='42501'; end if;
return jsonb_build_object('token',v_l.token,'total',v_l.full_total,'payNow',v_l.pay_now,'balance',v_l.full_total-v_l.pay_now,'items',v_l.items,'promoterCode',v_code);
end $function$;

CREATE OR REPLACE FUNCTION public.settle_order_balance(p_order uuid, p_amount integer, p_method text, p_reference text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_o orders; v_due int;
begin
  select * into v_o from orders where id=p_order for update;
  if not found or not private.is_owner(v_o.event_id) then raise exception 'Solo un Owner puede registrar el saldo.' using errcode='42501'; end if;
  if v_o.status<>'pagada' or v_o.contract_total is null then raise exception 'Primero hay que confirmar la seña.' using errcode = 'MC503'; end if;
  v_due := v_o.contract_total-v_o.total-v_o.balance_paid;
  if v_due=0 then return; end if;
  if p_amount is distinct from v_due or p_method not in ('efectivo','transferencia') or nullif(btrim(p_reference),'') is null then raise exception 'Indicá el saldo exacto, medio y comprobante del cobro.' using errcode = '22023'; end if;
  update orders set balance_paid=balance_paid+v_due,balance_pay_method=p_method,balance_paid_at=now() where id=p_order;
  perform private.issue_settled_order(p_order);
  perform private.mail_enqueue(v_o.event_id,'compra',v_o.buyer_email,p_order,null,'compra:'||p_order);
  perform private.audit(v_o.event_id,'seña.saldo_cobrado','orders',p_order::text,jsonb_build_object('monto',v_due,'medio',p_method,'comprobante',btrim(p_reference)));
end $function$;
