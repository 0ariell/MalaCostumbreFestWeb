-- Una entrada suelta de un grupo no se lleva la billetera compartida; una billetera individual sí acompaña a su entrada.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
grant all on all tables in schema pg_temp to authenticated;
begin;
update events set status = 'en_venta', capacity = 100000, starts_at = now() + interval '30 days', settings = settings || '{"sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = :'ev';
insert into ticket_types(event_id,name,kind,description,people_per_unit,bar_credit,max_per_order,sector,active,sellable,group_pass)
  values (:'ev','Test grupo wallet','general','',4,4000,4,'comun',true,true,true) returning id as gt \gset
insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order) values (:'gt','Test',10000,0,10,1);
select create_order_for('00000000-0000-0000-0000-0000000000b1', :'ev', format('[{"ticket_type_id":"%s","quantity":1}]', :'gt')::jsonb, '{"name":"Grupo Wallet","dni":"40888111","email":"comprador@mail.com"}') as o \gset
select confirm_mp_payment(:'o', 'MP-GW1', 'approved', (select total from orders where id = :'o'), 'ARS');
select id as member from tickets where order_id = :'o' and pass_id <> id limit 1 \gset
select pg_temp.check((select wallet_id is not null from tickets where id = :'member'), 'el acompañante arranca con la billetera del grupo');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select transfer_ticket(:'member', 'otra@mail.com', 'Otra Persona', '41222333');
reset role;
select pg_temp.check((select wallet_id is null and pass_id = id and holder_dni = '41222333' from tickets where id = :'member'), 'la entrada suelta pasa sin la billetera compartida');
select pg_temp.check((select count(*) from tickets where order_id = :'o' and wallet_id is not null) = 3, 'el resto del grupo conserva su billetera');
rollback;
\echo 'OK: transferir un acompañante no se lleva la billetera del grupo'
