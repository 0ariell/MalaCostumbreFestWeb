-- Entrega de la última entrada de $10.000, autorizada por el dueño.
begin;
do $repair$
declare o public.orders; p public.mp_payments; r text;
begin
  select * into strict o from public.orders where id='408c276b-4caa-4eeb-b3fd-d4fb41b09dfc' for update;
  select * into strict p from public.mp_payments where id='188583667365' for update;
  if p.status<>'approved' or p.refunded<>0 or p.amount<>10000 or p.external_reference<>o.id::text
    or p.event_id<>o.event_id or p.fetched_at<now()-interval '10 minutes' then
    raise exception 'El pago cambió';
  end if;
  if o.status='pagada' and o.mp_payment_id=p.id then return; end if;
  if o.status<>'expirada' or o.total<>10000 or o.mp_payment_id is not null
    or exists(select 1 from tickets where order_id=o.id) then raise exception 'La compra cambió'; end if;
  r:=public.confirm_mp_payment(o.id,p.id,'approved',p.amount,'ARS');
  if r<>'aprobado' or (select count(*) from tickets where order_id=o.id and status='valida')<>1 then
    raise exception 'No se pudo entregar: %',r;
  end if;
end $repair$;
commit;
