-- Excepción comercial solo para owner activo del evento, basada en la base y no en metadata.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set buyer '00000000-0000-0000-0000-0000000000f1'
insert into auth.users (id,email,raw_user_meta_data) values (:'buyer','owner-test-buyer@example.org','{"role":"owner"}') on conflict do nothing;
insert into profiles (id,name,email,dni) values (:'buyer','Comprador Prueba','owner-test-buyer@example.org','45111111') on conflict (id) do nothing;
update events set status='en_venta',capacity=100000,settings=settings || '{"sector_capacity":{"comun":100000,"vip":100000}}' where id=:'ev';
insert into ticket_types (id,event_id,name,kind,people_per_unit,bar_credit,max_per_order,sector) values
 ('95000000-0000-0000-0000-000000000001',:'ev','Voucher prueba owner','vip',5,1000,2,'vip'),
 ('95000000-0000-0000-0000-000000000002',:'ev','Gratis prueba owner','general',1,0,10,'comun');
insert into batches (id,ticket_type_id,name,price,quota,free,max_per_dni) values
 ('95000000-0000-0000-0000-000000000011','95000000-0000-0000-0000-000000000001','Voucher',10000,50,false,null),
 ('95000000-0000-0000-0000-000000000012','95000000-0000-0000-0000-000000000002','Gratis',1,50,true,1);
\set vip '[{"ticket_type_id":"95000000-0000-0000-0000-000000000001","quantity":3}]'
\set free '[{"ticket_type_id":"95000000-0000-0000-0000-000000000002","quantity":3}]'
\set details '{"name":"Owner Prueba","dni":"45111112","email":"owner-test@example.org"}'

select create_order_for(:'owner',:'ev',:'vip',:'details') as bulk \gset
select pg_temp.check((select total=30000 from orders where id=:'bulk'),'owner compra 3 con máximo 2 y precio real');
select create_order_for(:'owner',:'ev',:'free',:'details') as first_free \gset
select pg_temp.check((select total=0 and pay_method='gratis' from orders where id=:'first_free'),'owner obtiene varios QR gratis');
select create_order_for(:'owner',:'ev',:'free',:'details') as more_free \gset
select pg_temp.check((select sum(quantity)=6 from order_items where order_id in (:'first_free',:'more_free')),'owner repite DNI sin tope');
select create_order_for(:'owner',:'ev',:'vip',:'details') as fourth \gset
select pg_temp.check((select id is not null from orders where id=:'fourth'),'owner supera 3 compras pendientes');

select pg_temp.check(pg_temp.err(format('select create_order_for(%L,%L,%L,%L)',:'buyer',:'ev',:'vip',:'details')) like 'Podés comprar hasta 2%','metadata owner no da privilegios');
select pg_temp.check(pg_temp.err(format('select create_order_for(%L,%L,%L,%L)',:'buyer',:'ev',:'free',:'details')) like 'El QR gratis es uno por persona%','cliente conserva tope gratis');
update events set status='pausada' where id=:'ev';
select create_order_for(:'owner',:'ev',:'vip',:'details') as closed \gset
select pg_temp.check((select id is not null from orders where id=:'closed'),'owner puede probar con venta cerrada');
select pg_temp.check(pg_temp.err(format('select create_order_for(%L,%L,%L,%L)',:'buyer',:'ev','[{"ticket_type_id":"95000000-0000-0000-0000-000000000001","quantity":1}]',:'details')) like 'La venta no está abierta%','cliente no compra con venta cerrada');
update events set status='finalizado' where id=:'ev';
select pg_temp.check(pg_temp.err(format('select create_order_for(%L,%L,%L,%L)',:'owner',:'ev',:'vip',:'details')) = 'La fecha ya terminó.','ni el dueño puede iniciar una compra con la fecha terminada');
update events set status='en_venta' where id=:'ev';
-- Conservar otro owner: la regla del último dueño protege el acceso administrativo.
insert into event_roles (event_id,user_id,role,active) values (:'ev',:'buyer','owner',true) on conflict (event_id,user_id,role) do update set active=true;
update event_roles set active=false where event_id=:'ev' and user_id=:'owner' and role='owner';
select pg_temp.check(pg_temp.err(format('select create_order_for(%L,%L,%L,%L)',:'owner',:'ev',:'vip',:'details')) like 'Ya tenés compras sin terminar%','revocar owner quita excepción inmediatamente');
select pg_temp.check(not has_function_privilege('authenticated','public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)','execute'),'cliente no puede suplantar p_user');
rollback;
\echo 'Owner: permisos completos y compra sin topes comerciales, verificado.'
