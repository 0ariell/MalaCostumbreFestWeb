-- APLICADA en Supabase (versión 20261115032059).
-- Mesas y vouchers: cada producto define si admite seña o se paga completo (por defecto, completo).
--
-- · ticket_types.allow_deposit: false = se paga completo (lo nuevo y lo que ya existe arranca así).
-- · create_sales_link: no deja armar un link con seña si el producto no la admite (lo frena la base, no solo el panel).
-- · create_sales_link_order_for: un link con seña armado antes del cambio tampoco se puede usar si ahora el producto
--   se paga completo; el comprador ve que tiene que pedir un link nuevo.
-- Las compras con seña que ya existen no se tocan: siguen con su saldo pendiente como hasta ahora.

alter table public.ticket_types add column allow_deposit boolean not null default false;
comment on column public.ticket_types.allow_deposit is 'true = mesas y vouchers VIP admiten seña en links de venta; false = se paga completo.';

do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.create_sales_link(uuid,uuid,jsonb)'::regprocedure), chr(13), '');
  a := 'if v_deposit < v_b.price+v_b.service_fee and v_t.kind not in (''mesa'',''vip'') then raise exception ''Solo mesas y vouchers VIP admiten señas.''; end if;';
  b := 'if v_deposit < v_b.price+v_b.service_fee and (v_t.kind not in (''mesa'',''vip'') or not v_t.allow_deposit) then raise exception ''% se paga completo: no admite seña.'', v_t.name; end if;';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'Cambió create_sales_link, abortando'; end if;
  execute replace(v, a, b);

  v := replace(pg_get_functiondef('public.create_sales_link_order_for(uuid,uuid,jsonb)'::regprocedure), chr(13), '');
  a := '  perform 1 from promoters p where p.event_id=v_l.event_id and p.user_id=v_l.promoter_id and p.can_sell for share;';
  b := '  if v_l.pay_now < v_l.full_total and exists (select 1 from jsonb_array_elements(v_l.items) x join ticket_types t on t.id = (x->>''ticketTypeId'')::uuid where not t.allow_deposit) then
    raise exception ''Este link era con seña y ahora la mesa se paga completa. Pedí un link nuevo.'';
  end if;
' || a;
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'Cambió create_sales_link_order_for, abortando'; end if;
  execute replace(v, a, b);
end $d$;
