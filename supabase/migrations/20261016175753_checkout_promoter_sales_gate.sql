-- Copia fiel de lo aplicado en producción.
do $d$
declare v text; a text; b text;
begin
v:=replace(pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure),chr(13),'');
a:='     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active);';
b:='     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active) for share of p;
  if v_promoter is not null and not (select p.can_sell from promoters p where p.user_id=v_promoter and p.event_id=p_event) then
    raise exception ''Este codigo de publica tiene las ventas deshabilitadas. Podes continuar sin codigo.'' using errcode=''42501'';
  end if;';
if (length(v)-length(replace(v,a,'')))<>length(a) or position('sales_link_token' in v)=0 or position('archived_at is null' in v)=0 then
 raise exception 'Checkout cambiado: no se aplica migracion';
end if;
execute replace(v,a,b);
end $d$;
