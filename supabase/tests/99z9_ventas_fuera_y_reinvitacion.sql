\set ON_ERROR_STOP on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set bar '00000000-0000-0000-0000-000000000006'
create or replace function pg_temp.check(cond boolean,msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALLÓ: %',msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;

begin;
insert into ticket_types(event_id,name,kind,people_per_unit,bar_credit,max_per_order,sector,sold_outside)
  values(:'ev','Mesa externa de prueba','mesa',10,200000,1,'vip',true) returning id as tt \gset
insert into batches(ticket_type_id,name,price,quota,sort_order) values(:'tt','Mesa',250000,1,1);
set role authenticated;
select set_config('request.jwt.claim.sub',:'owner',true);
select record_outside_sale(:'tt',250000,'otro') as sale \gset
select pg_temp.check(record_outside_sale(:'tt',250000,'otro')=:'sale','repetir el registro conserva su identidad');
select pg_temp.check((select count(*)=1 and sum(amount)=250000 from outside_sales where ticket_type_id=:'tt'),'se suma una sola vez');
select pg_temp.check(jsonb_array_length(outside_sales_list(:'ev'))>=1,'el dueño ve el cobro');
select pg_temp.check(pg_temp.err(format('select record_outside_sale(%L,0,%L)',:'tt','otro')) like '%Revisá%','monto inválido rechazado');
select pg_temp.check(pg_temp.err(format('select record_outside_sale(%L,250000,%L)',:'tt','mp')) like '%Revisá%','no inventa un pago de MP');
select record_outside_sale(:'tt',240000,'efectivo');
select pg_temp.check((select count(*)=1 and sum(amount)=240000 from outside_sales where ticket_type_id=:'tt'),'corregir el cobro reemplaza el importe, no agrega otra venta');
reset role;
update batches set price=300000 where ticket_type_id=:'tt';
select pg_temp.check((select amount=240000 from outside_sales where id=:'sale'),'el cambio de precio no altera lo cobrado');
select pg_temp.check(not exists(select 1 from tickets where ticket_type_id=:'tt'),'registrar el cobro no emite QR');
select pg_temp.check((select sold=0 and reserved=0 from batches where ticket_type_id=:'tt'),'no inventa unidades vendidas en la web');
set role authenticated;
select set_config('request.jwt.claim.sub',:'bar',true);
select pg_temp.check((select count(*)=0 from outside_sales),'otro rol no puede leer los importes');
select pg_temp.check(pg_temp.err(format('select outside_sales_list(%L)',:'ev')) like '%dueño%','la RPC de lectura exige dueño');
select pg_temp.check(pg_temp.err(format('select record_outside_sale(%L,1,%L)',:'tt','otro')) like '%dueño%','la RPC de escritura exige dueño');
reset role;
set role anon;
select pg_temp.check(pg_temp.err('select * from outside_sales')<>'SIN ERROR','el público no puede leer el registro privado');
reset role;

insert into auth.users(id,email) values('a1100000-0000-4000-8000-000000000001','reinvite@example.test');
insert into profiles(id,name,email,dni) values('a1100000-0000-4000-8000-000000000001','Reinvitación','reinvite@example.test','45678901') on conflict(id) do update set name=excluded.name,email=excluded.email;
insert into event_roles(user_id,event_id,role,active) values('a1100000-0000-4000-8000-000000000001',:'ev','rrpp',false);
insert into promoters(user_id,event_id,code,slug,can_sell) values('a1100000-0000-4000-8000-000000000001',:'ev','REINVTEST','reinvtest',false);
insert into event_invitations(event_id,email,name,role,created_by,accepted_at,accepted_user)
  values(:'ev','reinvite@example.test','Reinvitación','rrpp',:'owner',now()-interval '1 day','a1100000-0000-4000-8000-000000000001') returning id as inv \gset
set role authenticated;
select set_config('request.jwt.claim.sub',:'owner',true);
select pg_temp.check((owner_reinvite_team_member(:'ev','reinvite@example.test','rrpp')->>'applied')::boolean,'se puede reinvitar después de quitar el acceso');
select pg_temp.check((select active from event_roles where event_id=:'ev' and user_id='a1100000-0000-4000-8000-000000000001' and role='rrpp'),'el acceso vuelve a estar activo');
select pg_temp.check((select count(*)=1 and min(id::text)=:'inv' from event_invitations where email='reinvite@example.test'),'se reutiliza la invitación anterior');
select pg_temp.check((select code='REINVTEST' and not can_sell from promoters where event_id=:'ev' and user_id='a1100000-0000-4000-8000-000000000001'),'se conservan el código y los permisos de venta');
select pg_temp.check(pg_temp.err(format('select owner_reinvite_team_member(%L,%L,%L)',:'ev','reinvite@example.test','rrpp')) like '%activo%','un segundo intento no manda otra invitación a alguien activo');
select set_config('request.jwt.claim.sub',:'bar',true);
select pg_temp.check(pg_temp.err(format('select owner_reinvite_team_member(%L,%L,%L)',:'ev','reinvite@example.test','rrpp')) like '%dueño%','otros roles no pueden reactivar accesos');
reset role;
rollback;
\echo 'OK: cobros externos privados, sin duplicados, y reinvitación de accesos inactivos'
