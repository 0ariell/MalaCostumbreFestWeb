-- Copia fiel de lo aplicado en producción.
do $d$
declare v text; a text; b text;
begin
v:=replace(pg_get_functiondef('public.create_sales_link(uuid,uuid,jsonb)'::regprocedure),chr(13),'');
a:='  if not exists(select 1 from promoters p join event_roles r';
b:='  perform 1 from promoters p where p.user_id=p_promoter and p.event_id=p_event and p.can_sell for share;
  if not found then raise exception ''Esta publica tiene las ventas deshabilitadas'' using errcode=''42501''; end if;
  if not exists(select 1 from promoters p join event_roles r';
if (length(v)-length(replace(v,a,'')))<>length(a) then raise exception 'Funcion create_sales_link cambio, abortando'; end if;
execute replace(v,a,b);
end $d$;
