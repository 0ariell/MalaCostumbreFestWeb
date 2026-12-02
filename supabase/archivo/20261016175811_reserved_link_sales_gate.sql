-- Copia fiel de lo aplicado en producción.
do $d$
declare v text; a text; b text;
begin
v:=replace(pg_get_functiondef('public.create_sales_link_order_for(uuid,uuid,jsonb)'::regprocedure),chr(13),'');
a:='  select slug into v_slug from promoters where event_id=v_l.event_id and user_id=v_l.promoter_id;';
b:='  perform 1 from promoters p where p.event_id=v_l.event_id and p.user_id=v_l.promoter_id and p.can_sell for share;
  if not found then raise exception ''Esta publica tiene las ventas deshabilitadas'' using errcode=''42501''; end if;
  select slug into v_slug from promoters where event_id=v_l.event_id and user_id=v_l.promoter_id;';
if (length(v)-length(replace(v,a,'')))<>length(a) or position('balance_due_at' in v)=0 or position('deposit_due_at' in v)=0 then raise exception 'Funcion de senas cambio: abortando'; end if;
execute replace(v,a,b);
end $d$;
