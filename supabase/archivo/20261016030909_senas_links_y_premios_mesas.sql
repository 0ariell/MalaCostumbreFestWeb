-- Cotizaciones de un solo uso. Los importes vienen del servidor y no de la URL.
create table public.sales_links (
  token uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  promoter_id uuid not null references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  items jsonb not null,
  full_total int not null check (full_total > 0),
  pay_now int not null check (pay_now > 0 and pay_now <= full_total),
  expires_at timestamptz not null default now() + interval '7 days',
  order_id uuid references public.orders(id),
  created_at timestamptz not null default now()
);
create index sales_links_event_idx on public.sales_links(event_id);
create index sales_links_promoter_idx on public.sales_links(promoter_id);
create index sales_links_created_by_idx on public.sales_links(created_by);
create index sales_links_order_idx on public.sales_links(order_id);
alter table public.sales_links enable row level security;
-- El token es una capacidad: se consulta por RPC y nunca se enumera públicamente.
revoke all on public.sales_links from anon, authenticated;

alter table public.orders
  add column contract_total int,
  add column balance_paid int not null default 0 check (balance_paid >= 0),
  add column balance_pay_method text check (balance_pay_method in ('efectivo','transferencia')),
  add column balance_paid_at timestamptz,
  add constraint orders_balance_check check (contract_total is null or (contract_total >= total and balance_paid <= contract_total - total));

create function public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_t ticket_types; v_b batches; v_i jsonb; v_q int; v_deposit int;
  v_total int := 0; v_now int := 0; v_items jsonb := '[]'; v_token uuid; v_seen uuid[] := '{}';
begin
  if v_uid is null or not (
    private.is_owner(p_event)
    or (p_promoter = v_uid and (private.has_role(p_event,'rrpp') or private.has_role(p_event,'organizador')))
    or (private.has_role(p_event,'organizador') and exists(select 1 from event_roles where event_id=p_event and user_id=p_promoter and parent_id=v_uid and role='rrpp' and active))
  ) then raise exception 'No podés crear links para esta pública.' using errcode='42501'; end if;
  if not exists(select 1 from promoters p join event_roles r on r.event_id=p.event_id and r.user_id=p.user_id
    where p.event_id=p_event and p.user_id=p_promoter and r.active and r.role in ('rrpp','organizador')) then
    raise exception 'La pública no tiene un código activo.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Elegí entre 1 y 20 productos.'; end if;
  for v_i in select value from jsonb_array_elements(p_items) loop
    select * into v_t from ticket_types where id=(v_i->>'ticketTypeId')::uuid and event_id=p_event and archived_at is null and sellable;
    if not found then raise exception 'Producto no disponible.'; end if;
    if v_t.id=any(v_seen) then raise exception 'Producto repetido.'; end if;
    v_seen := array_append(v_seen,v_t.id);
    v_q := (v_i->>'quantity')::int;
    if v_q is null or v_q < 1 or v_q > least(100,v_t.max_per_order) then raise exception 'Cantidad inválida.'; end if;
    select * into v_b from batches where ticket_type_id=v_t.id and quota-sold-reserved >= v_q
      and (opens_at is null or opens_at<=now()) and (closes_at is null or closes_at>now()) order by sort_order limit 1;
    if not found or v_b.free then raise exception 'La seña requiere un producto con precio y cupo disponible.'; end if;
    v_deposit := coalesce((v_i->>'deposit')::int,v_b.price+v_b.service_fee);
    if v_deposit < v_b.price+v_b.service_fee and v_t.kind not in ('mesa','vip') then raise exception 'Solo mesas y vouchers VIP admiten señas.'; end if;
    if v_deposit <= v_b.service_fee or v_deposit > v_b.price+v_b.service_fee then raise exception 'La seña debe superar el cargo de servicio y no exceder el precio.'; end if;
    v_total := v_total+(v_b.price+v_b.service_fee)*v_q;
    v_now := v_now+v_deposit*v_q;
    v_items := v_items || jsonb_build_array(jsonb_build_object('ticketTypeId',v_t.id,'quantity',v_q,'name',v_t.name,'fullAmount',(v_b.price+v_b.service_fee)*v_q));
  end loop;
  insert into sales_links(event_id,promoter_id,created_by,items,full_total,pay_now)
    values(p_event,p_promoter,v_uid,v_items,v_total,v_now) returning token into v_token;
  perform private.audit(p_event,'seña.link','sales_link',v_token::text,jsonb_build_object('total',v_total,'ahora',v_now));
  return v_token;
end $$;
revoke all on function public.create_sales_link(uuid,uuid,jsonb) from public,anon;
grant execute on function public.create_sales_link(uuid,uuid,jsonb) to authenticated;

create function public.sales_link_preview(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_l sales_links; v_code text;
begin
  select * into v_l from sales_links where token=p_token;
  if not found or v_l.expires_at<=now() or v_l.order_id is not null then raise exception 'Este link venció o ya fue utilizado. Pedí uno nuevo.'; end if;
  select slug into v_code from promoters where event_id=v_l.event_id and user_id=v_l.promoter_id;
  return jsonb_build_object('token',v_l.token,'total',v_l.full_total,'payNow',v_l.pay_now,'balance',v_l.full_total-v_l.pay_now,'items',v_l.items,'promoterCode',v_code);
end $$;
revoke all on function public.sales_link_preview(uuid) from public;
grant execute on function public.sales_link_preview(uuid) to anon,authenticated;

-- Mantener las validaciones y bloqueos de inventario del checkout existente.
-- Un token verificado habilita productos ocultos solo dentro de su cotización.
do $$ declare v_def text;
begin
  select pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure) into v_def;
  if strpos(v_def,'and active and sellable')=0 then raise exception 'Cambió create_order_for: revisar integración de links.'; end if;
  v_def := replace(v_def,'and active and sellable', $sql$and sellable and archived_at is null and (active or exists(
    select 1 from sales_links sl where sl.token::text=p_buyer->>'sales_link_token' and sl.event_id=p_event and sl.order_id is null and sl.expires_at>now()
      and exists(select 1 from jsonb_array_elements(sl.items) z where (z->>'ticketTypeId')::uuid=v_line.type_id)
  ))$sql$);
  execute v_def;
end $$;

create function public.create_sales_link_order_for(p_user uuid,p_token uuid,p_buyer jsonb) returns uuid
language plpgsql security definer set search_path = public,extensions as $$
declare v_l sales_links; v_id uuid; v_full int; v_items jsonb; v_slug text;
begin
  select * into v_l from sales_links where token=p_token for update;
  if not found or v_l.expires_at<=now() then raise exception 'Este link venció.'; end if;
  if v_l.order_id is not null then raise exception 'Este link ya tiene una compra. Revisá Mis entradas o pedí uno nuevo.'; end if;
  select slug into v_slug from promoters where event_id=v_l.event_id and user_id=v_l.promoter_id;
  select jsonb_agg(jsonb_build_object('ticket_type_id',x->>'ticketTypeId','quantity',(x->>'quantity')::int)) into v_items from jsonb_array_elements(v_l.items) x;
  v_id := create_order_for(p_user,v_l.event_id,v_items,p_buyer || jsonb_build_object('sales_link_token',v_l.token),v_slug,null);
  select total into v_full from orders where id=v_id for update;
  if v_full<>v_l.full_total then raise exception 'Cambió el precio. Pedí un nuevo link antes de pagar.'; end if;
  update orders set contract_total=v_full, subtotal=v_l.pay_now-fees,total=v_l.pay_now where id=v_id;
  update sales_links set order_id=v_id where token=p_token;
  return v_id;
end $$;
revoke all on function public.create_sales_link_order_for(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.create_sales_link_order_for(uuid,uuid,jsonb) to service_role;

-- Reutilizar la emisión real de QR al completar el saldo, sin duplicar cupos ni cobros.
do $$ declare v_def text; v_start int; v_end int; v_issue text; v_decl text;
begin
  select pg_get_functiondef('public.confirm_payment(uuid,text,boolean)'::regprocedure) into v_def;
  v_start := strpos(v_def,'  v_first :=');
  v_end := strpos(v_def,'  insert into audit_log');
  if v_start=0 or v_end<=v_start then raise exception 'Cambió confirm_payment: revisar emisión.'; end if;
  v_issue := substr(v_def,v_start,v_end-v_start);
  v_decl := 'declare v_o orders; v_i order_items; v_t ticket_types; v_b batches; v_w uuid; v_shared uuid; v_leader uuid; v_id uuid; v_credit int; v_people int; n int; m int; v_first text; v_tid uuid;';
  execute 'create function private.issue_settled_order(p_order uuid) returns void language plpgsql security definer set search_path=public,extensions as $body$ '
    ||v_decl||' begin select * into v_o from orders where id=p_order for update; '
    ||'if v_o.status<>''pagada'' or coalesce(v_o.contract_total,v_o.total)>v_o.total+v_o.balance_paid or exists(select 1 from tickets where order_id=p_order) then return; end if; '
    ||v_issue||' end $body$';
  execute replace(v_def,v_issue,'  perform private.issue_settled_order(p_order);'||chr(10));
end $$;
revoke all on function private.issue_settled_order(uuid) from public,anon,authenticated;

create function public.settle_order_balance(p_order uuid,p_amount int,p_method text,p_reference text) returns void
language plpgsql security definer set search_path=public,extensions as $$
declare v_o orders; v_due int;
begin
  select * into v_o from orders where id=p_order for update;
  if not found or not private.is_owner(v_o.event_id) then raise exception 'Solo un Owner puede registrar el saldo.' using errcode='42501'; end if;
  if v_o.status<>'pagada' or v_o.contract_total is null then raise exception 'Primero hay que confirmar la seña.'; end if;
  v_due := v_o.contract_total-v_o.total-v_o.balance_paid;
  if v_due=0 then return; end if;
  if p_amount is distinct from v_due or p_method not in ('efectivo','transferencia') or nullif(btrim(p_reference),'') is null then raise exception 'Indicá el saldo exacto, medio y comprobante del cobro.'; end if;
  update orders set balance_paid=balance_paid+v_due,balance_pay_method=p_method,balance_paid_at=now() where id=p_order;
  perform private.issue_settled_order(p_order);
  perform private.mail_enqueue(v_o.event_id,'compra',v_o.buyer_email,p_order,null,'compra:'||p_order);
  perform private.audit(v_o.event_id,'seña.saldo_cobrado','orders',p_order::text,jsonb_build_object('monto',v_due,'medio',p_method,'comprobante',btrim(p_reference)));
end $$;
revoke all on function public.settle_order_balance(uuid,int,text,text) from public,anon;
grant execute on function public.settle_order_balance(uuid,int,text,text) to authenticated;

-- No encolar un correo que promete QR mientras queda saldo por cobrar.
do $$ declare v_def text;
begin
  select pg_get_functiondef('private.trg_mail_order()'::regprocedure) into v_def;
  execute replace(v_def, 'if new.status = ''pagada'' and v_changed then', 'if new.status = ''pagada'' and v_changed and coalesce(new.contract_total,new.total)<=new.total+new.balance_paid then');
  -- Una devolución MP automática no debe ignorar un segundo cobro manual.
  select pg_get_functiondef('private.order_has_consumed_value(uuid)'::regprocedure) into v_def;
  execute replace(v_def,'select exists (','select exists(select 1 from public.orders where id=p_order and balance_paid>0) or exists (');
  -- Comisión VIP proporcional al dinero efectivamente cobrado; no al saldo adeudado.
  select pg_get_functiondef('public.promoter_board(uuid)'::regprocedure) into v_def;
  v_def := replace(v_def,'sum(i.quantity * i.unit_price) as amount','sum(round(i.quantity * i.unit_price * ((o.total+o.balance_paid)::numeric/coalesce(nullif(o.contract_total,0),o.total)))) as amount');
  v_def := replace(v_def,'i.quantity * i.unit_price * tt.commission_pct / 100.0','i.quantity * i.unit_price * tt.commission_pct / 100.0 * ((o.total+o.balance_paid)::numeric/coalesce(nullif(o.contract_total,0),o.total))');
  execute v_def;
end $$;

-- Objetivos con premio de producto (incluye mesas internas ocultas).
alter table public.promoter_goals add column reward_ticket_type_id uuid references public.ticket_types(id),
  add column reward_quantity int not null default 1 check(reward_quantity between 1 and 100);
create index promoter_goals_reward_type_idx on public.promoter_goals(reward_ticket_type_id);
create table public.goal_awards (
  goal_id uuid not null references public.promoter_goals(id),
  promoter_id uuid not null references public.profiles(id),
  order_id uuid not null references public.orders(id),
  created_at timestamptz not null default now(),
  primary key(goal_id,promoter_id)
);
create index goal_awards_promoter_idx on public.goal_awards(promoter_id);
create index goal_awards_order_idx on public.goal_awards(order_id);
alter table public.goal_awards enable row level security;
grant select on public.goal_awards to authenticated;
create policy goal_awards_read on public.goal_awards for select to authenticated using (
  promoter_id=(select auth.uid()) or exists(select 1 from promoter_goals g where g.id=goal_id and private.is_owner(g.event_id))
);

create function public.claim_goal_reward(p_goal uuid) returns uuid
language plpgsql security definer set search_path=public,extensions as $$
declare v_g promoter_goals; v_row jsonb; v_board jsonb; v_count int; v_b uuid; v_l uuid; v_order uuid;
begin
  select * into v_g from promoter_goals where id=p_goal for update;
  if not found or auth.uid() is null or not private.has_role(v_g.event_id,'rrpp') or not v_g.active
    or (v_g.promoter_id is not null and v_g.promoter_id<>auth.uid()) then raise exception 'No podés reclamar este objetivo.' using errcode='42501'; end if;
  select order_id into v_order from goal_awards where goal_id=p_goal and promoter_id=auth.uid();
  if found then return v_order; end if;
  if v_g.reward_ticket_type_id is null then raise exception 'Este objetivo no tiene un premio de entrada o mesa.'; end if;
  if not exists(select 1 from ticket_types where id=v_g.reward_ticket_type_id and event_id=v_g.event_id and archived_at is null) then raise exception 'El premio ya no está disponible.'; end if;
  v_board := promoter_board(v_g.event_id);
  select value into v_row from jsonb_array_elements(v_board->'rows') where (value->>'promoter_id')::uuid=auth.uid();
  v_count := coalesce((v_row->>case when v_board->>'basis'='ingresadas' then 'checked_in' else 'entries' end)::int,0);
  if v_count<v_g.min_count then raise exception 'Todavía no alcanzaste este objetivo.'; end if;
  insert into benefits(event_id,title,kind,ticket_type_id,quantity)
    values(v_g.event_id,'Premio por '||v_g.min_count||' entradas','entrada',v_g.reward_ticket_type_id,v_g.reward_quantity) returning id into v_b;
  insert into benefit_links(benefit_id,event_id,claimed_by,claimed_at) values(v_b,v_g.event_id,auth.uid(),now()) returning id into v_l;
  perform redeem_benefit(v_l);
  select order_id into v_order from benefit_links where id=v_l;
  insert into goal_awards(goal_id,promoter_id,order_id) values(p_goal,auth.uid(),v_order);
  perform private.audit(v_g.event_id,'objetivo.premio','goal',p_goal::text,jsonb_build_object('order_id',v_order));
  return v_order;
end $$;
revoke all on function public.claim_goal_reward(uuid) from public,anon;
grant execute on function public.claim_goal_reward(uuid) to authenticated;
