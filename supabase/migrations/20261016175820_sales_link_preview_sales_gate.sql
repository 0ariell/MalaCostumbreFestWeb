-- Copia fiel de lo aplicado en producción.
create or replace function public.sales_link_preview(p_token uuid) returns jsonb language plpgsql security definer set search_path=public as $f$
declare v_l sales_links; v_code text;
begin
select * into v_l from sales_links where token=p_token;
if not found or v_l.expires_at<=now() or v_l.order_id is not null then raise exception 'Este link vencio o ya fue utilizado. Pedi uno nuevo.'; end if;
select p.slug into v_code from promoters p where p.event_id=v_l.event_id and p.user_id=v_l.promoter_id and p.can_sell;
if not found then raise exception 'Esta publica tiene las ventas deshabilitadas. Pedi otro link.' using errcode='42501'; end if;
return jsonb_build_object('token',v_l.token,'total',v_l.full_total,'payNow',v_l.pay_now,'balance',v_l.full_total-v_l.pay_now,'items',v_l.items,'promoterCode',v_code);
end $f$;
revoke all on function public.sales_link_preview(uuid) from public;
grant execute on function public.sales_link_preview(uuid) to anon,authenticated;
