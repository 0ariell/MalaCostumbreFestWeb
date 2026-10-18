begin;
do $$
declare v_event uuid; a uuid; b uuid; c uuid;
begin
  select event_id into v_event from event_roles where role='owner' and active limit 1;
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,vip,active,sellable)
    values(v_event,'Mesa test '||gen_random_uuid(),'mesa','',10,0,1,'vip',true,true,true) returning id into a;
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable)
    values(v_event,'General test '||gen_random_uuid(),'general','',1,0,4,'comun',true,true) returning id into b;
  insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,vip,active,sellable,commission_pct)
    values(v_event,'Mesa 5 test '||gen_random_uuid(),'mesa','',10,0,1,'vip',true,true,true,5) returning id into c;
  if (select commission_pct from ticket_types where id=a) <> 10 then raise exception 'FALLÓ: la mesa nueva no arrancó con 10 %%'; end if;
  if (select commission_pct from ticket_types where id=b) is not null then raise exception 'FALLÓ: una entrada común recibió comisión'; end if;
  if (select commission_pct from ticket_types where id=c) <> 5 then raise exception 'FALLÓ: se pisó una comisión elegida a mano'; end if;
  update ticket_types set commission_pct = null where id=a;
  if (select commission_pct from ticket_types where id=a) is not null then raise exception 'FALLÓ: no se respeta dejarla vacía después'; end if;
end $$;
rollback;
\echo 'OK: comisión por defecto en mesas y vouchers'
