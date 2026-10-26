-- Regresiones B1/B3/B4/B6/B7/B14/B15 y API mínima. PostgreSQL 15+.
-- scripts/test-db.sh: migrations -> 10 -> pendientes -> tests [2-9]*.
-- Corre en scripts/test-db.sh / test-db.ps1 (PostgreSQL 15+).
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e2601026-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
\set rp '00000000-0000-0000-0000-000000000003'
\set rp2 '00000000-0000-0000-0000-000000000004'
\set buyer '00000000-0000-0000-0000-000000000007'
\set general '72601026-0000-0000-0000-000000000001'
\set mesa '72601026-0000-0000-0000-000000000002'
\set vip '72601026-0000-0000-0000-000000000003'
\set gratis '72601026-0000-0000-0000-000000000004'

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.expect_error(q text, pattern text, code text default null) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FALLÓ: se esperaba un error (%)', pattern;
exception when others then
  if sqlerrm like 'FALLÓ:%' or sqlerrm not like pattern or (code is not null and sqlstate <> code) then raise; end if;
end $$;
create or replace function pg_temp.row_for(p_event uuid, p_promoter uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.promoter_board(p_event)->'rows') x where x->>'promoter_id' = p_promoter::text;
$$;
-- Invoker: se usa como migrador para checkout/confirmación, nunca para eludir RLS.
create or replace function pg_temp.buy(p_event uuid, p_items jsonb, p_code text, p_coupon text default null, p_user uuid default '00000000-0000-0000-0000-000000000007')
returns uuid language plpgsql as $$
declare v uuid;
begin
  v := public.create_order_for(p_user, p_event, p_items,
    '{"name":"Compradora Arreglos","dni":"30999001","email":"arreglos@example.test"}', p_code, p_coupon);
  perform public.confirm_mp_payment(v, 'MP-ARREGLOS-' || v::text, 'approved', (select total from public.orders where id=v), 'ARS');
  return v;
end $$;

\echo 'RRPP: reaplicar la migración es idempotente'
create temporary table rrpp_defs as
select p.oid, pg_get_functiondef(p.oid) as def, p.proacl
  from pg_proc p where p.oid in (
    'public.owner_pay_promoter(uuid,uuid,integer,text)'::regprocedure,
    'public.promoter_board(uuid)'::regprocedure, 'private.visible_promoters(uuid)'::regprocedure,
    'public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure,
    'public.add_guest(uuid,text,text,guest_kind)'::regprocedure, 'public.promoter_public(uuid,text)'::regprocedure);
\ir ../migrations/20261026175708_rrpp_arreglos.sql
select pg_temp.check(not exists(select 1 from rrpp_defs d join pg_proc p on p.oid=d.oid
  where d.def <> pg_get_functiondef(p.oid) or d.proacl is distinct from p.proacl), 'reaplicación conserva definiciones y ACL');

-- Evento propio: no depende del estado comercial dejado por las otras pruebas.
begin;
insert into events(id,name,starts_at,venue,capacity,status,settings) values
  (:'ev','RRPP arreglos',now()+interval '30 days','Laboratorio',100000,'en_venta',
   '{"goal_mode":"mayor","goal_basis":"pagadas","sector_capacity":{"comun":100000,"vip":100000}}');
insert into event_roles(user_id,event_id,role,parent_id) values
  (:'owner',:'ev','owner',null), (:'org',:'ev','organizador',null),
  (:'rp',:'ev','rrpp',:'org'), (:'rp2',:'ev','rrpp',null), (:'buyer',:'ev','cliente',null);
insert into promoters(user_id,event_id,code,slug,can_sell,guest_quota) values
  (:'rp',:'ev','CODE-A-26','arreglos-a',true,20),
  (:'rp2',:'ev','ARREGLOS-B','arreglos-b',true,20),
  (:'org',:'ev','ARREGLOS-ORG','arreglos-org',true,20);
insert into ticket_types(id,event_id,name,kind,people_per_unit,bar_credit,max_per_order,sector,active,sellable,commission_pct) values
  (:'general',:'ev','General arreglos','general',1,0,100,'comun',true,true,null),
  (:'mesa',:'ev','Mesa arreglos','mesa',1,0,100,'vip',true,true,10),
  (:'vip',:'ev','VIP con cargo','vip',1,0,100,'vip',true,true,20),
  (:'gratis',:'ev','Mesa gratis','mesa',1,0,100,'vip',true,true,10);
insert into batches(ticket_type_id,name,price,service_fee,quota,sort_order,free) values
  (:'general','General',100000,0,1000,1,false), (:'mesa','Mesa',100000,0,1000,1,false),
  (:'vip','VIP',200000,1000,1000,1,false), (:'gratis','Gratis',100000,0,1000,1,true);
insert into coupons(event_id,code,kind,value,max_uses) values
  (:'ev','MITAD','porcentaje',50,100), (:'ev','FIJO','monto',60000,100),
  (:'ev','MIXTO','monto',90000,100), (:'ev','TODO','porcentaje',100,100);
select pg_temp.as_user(:'owner');

\echo 'B3: sin cupón, porcentaje, fijo mixto y 100% con cargo'
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'mesa','quantity',1)),'arreglos-a') as plain \gset
select pg_temp.check((pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=10000, 'sin descuento mantiene 10%');
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'mesa','quantity',1)),'arreglos-a','MITAD') as half \gset
select pg_temp.check((select total=50000 and subtotal=50000 from orders where id=:'half')
  and (pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=15000, '50% sobre mesa 100000 comisiona 5000');
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'mesa','quantity',1),
  jsonb_build_object('ticket_type_id',:'general','quantity',1)),'arreglos-a','FIJO') as fixed_mix \gset
select pg_temp.check((select total=140000 from orders where id=:'fixed_mix')
  and (pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=22000, '60000 se reparte entre general y mesa: mesa neta 70000');
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'mesa','quantity',1),
  jsonb_build_object('ticket_type_id',:'vip','quantity',1)),'arreglos-a','MIXTO') as multi_vip \gset
select pg_temp.check((select total=211000 from orders where id=:'multi_vip')
  and (pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=57000, 'VIP con porcentajes distintos y cargos: 7000+28000');
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'vip','quantity',1)),'arreglos-a','TODO') as full_discount \gset
select pg_temp.check((select subtotal=0 and total=1000 from orders where id=:'full_discount')
  and (pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=57000
  and (pg_temp.row_for(:'ev',:'rp')->>'vip_amount')::int=430000, '100% con cargo positivo no comisiona cargos ni precio original');
select create_order_for(:'buyer',:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'gratis','quantity',1)),
  '{"name":"Gratis Arreglos","dni":"30999002","email":"gratis@example.test"}','arreglos-a') as free_order \gset
select confirm_free_order(:'free_order');
select pg_temp.check((pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=57000, 'mesa gratuita no divide por cero ni suma comisión');

\echo 'B3: seña y saldo conservan la proporción cobrada'
set role authenticated;
select pg_temp.as_user(:'rp');
select create_sales_link(:'ev',:'rp',jsonb_build_array(jsonb_build_object('ticketTypeId',:'mesa','quantity',1,'deposit',40000))) as token \gset
reset role;
select create_sales_link_order_for(:'buyer',:'token','{"name":"Seña Arreglos","dni":"30999003","email":"sena@example.test"}') as deposit \gset
select confirm_mp_payment(:'deposit','MP-ARREGLOS-DEPOSIT','approved',40000,'ARS');
select pg_temp.as_user(:'owner');
select pg_temp.check((pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=61000, 'seña de 40000 suma 4000');
set role authenticated;
select settle_order_balance(:'deposit',60000,'transferencia','ARREGLOS-SALDO');
select pg_temp.check((pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=67000, 'saldo suma 6000, sin doble descuento');
select settle_order_balance(:'deposit',60000,'transferencia','ARREGLOS-SALDO');
select pg_temp.check((pg_temp.row_for(:'ev',:'rp')->>'vip_commission')::int=67000, 'saldo repetido no duplica comisión');
reset role;

\echo 'B6: código inválido se rechaza y checkout sin código sigue disponible'
select pg_temp.expect_error(format('select create_order_for(%L,%L,%L::jsonb,%L::jsonb,%L)', :'buyer',:'ev',
  jsonb_build_array(jsonb_build_object('ticket_type_id',:'general','quantity',1)),
  '{"name":"Sin Codigo","dni":"30999004","email":"codigo@example.test"}','no-existe'), '%Podés continuar sin código.%','22023');
update event_roles set active=false where event_id=:'ev' and user_id=:'rp' and role='rrpp';
insert into event_roles(user_id,event_id,role) values (:'rp',:'ev','cliente'),(:'rp',:'ev','puerta');
select pg_temp.expect_error(format('select create_order_for(%L,%L,%L::jsonb,%L::jsonb,%L)', :'buyer',:'ev',
  jsonb_build_array(jsonb_build_object('ticket_type_id',:'general','quantity',1)),
  '{"name":"Rol No Comercial","dni":"30999005","email":"rol@example.test"}','arreglos-a'), '%Podés continuar sin código.%','22023');
update event_roles set active=true where event_id=:'ev' and user_id=:'rp' and role='rrpp';
update promoters set can_sell=false where event_id=:'ev' and user_id=:'rp';
select pg_temp.expect_error(format('select create_order_for(%L,%L,%L::jsonb,%L::jsonb,%L)', :'buyer',:'ev',
  jsonb_build_array(jsonb_build_object('ticket_type_id',:'general','quantity',1)),
  '{"name":"Ventas Pausadas","dni":"30999006","email":"pausa@example.test"}','arreglos-a'), '%Podés continuar sin código.%','42501');
update promoters set can_sell=true where event_id=:'ev' and user_id=:'rp';
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'general','quantity',1)),null) as no_code \gset
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'general','quantity',1)),'   ') as blank_code \gset
select pg_temp.check((select promoter_id is null from orders where id=:'no_code')
  and (select promoter_id is null from orders where id=:'blank_code'), 'null y espacios permiten compra directa explícita');
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'general','quantity',1)),'  ARREGLOS-ORG  ') as org_order \gset
select pg_temp.check((select promoter_id=:'org' from orders where id=:'org_order'), 'organizador activo puede atribuir con trim y mayúsculas');

\echo 'B6: link de seña de una pública dada de baja se cobra sin atribución'
set role authenticated;
select pg_temp.as_user(:'rp');
select create_sales_link(:'ev',:'rp',jsonb_build_array(jsonb_build_object('ticketTypeId',:'mesa','quantity',1,'deposit',40000))) as token_baja \gset
reset role;
update event_roles set active=false where event_id=:'ev' and user_id=:'rp' and role='rrpp';
select create_sales_link_order_for(:'owner',:'token_baja','{"name":"Seña Baja","dni":"30999008","email":"baja@example.test"}') as baja_order \gset
select pg_temp.check((select promoter_id is null from orders where id=:'baja_order'), 'link vigente de pública revocada se puede pagar, sin atribuir');
update event_roles set active=true where event_id=:'ev' and user_id=:'rp' and role='rrpp';
select pg_temp.as_user(:'owner');

\echo 'B14: mayor umbral alcanzado, desempate por premio y acumulado intacto'
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'general','quantity',2)),'arreglos-b') as two_entries \gset
insert into promoter_goals(event_id,min_count,reward,promoter_id) values
  (:'ev',1,20000,:'rp2'),(:'ev',2,10000,:'rp2'),(:'ev',2,12000,:'rp2'),
  (:'ev',3,77777,:'rp2'),(:'ev',10,33333,:'rp'),(:'ev',2,44444,:'org'),(:'ev',100,500,null);
select pg_temp.check((pg_temp.row_for(:'ev',:'rp2')->>'goal_reward')::int=12000, 'mayor no elige el premio 20000 del escalón anterior');
update events set settings=settings || '{"goal_mode":"acumulado"}' where id=:'ev';
select pg_temp.check((pg_temp.row_for(:'ev',:'rp2')->>'goal_reward')::int=42000, 'acumulado conserva suma de todos los alcanzados');
update events set settings=settings || '{"goal_mode":"mayor","goal_basis":"ingresadas"}' where id=:'ev';
select pg_temp.check((pg_temp.row_for(:'ev',:'rp2')->>'goal_reward')::int=0
  and (pg_temp.row_for(:'ev',:'rp2')->>'next_goal')::int=1, 'base ingresadas conserva próximo objetivo con cero ingresos');
update tickets set status='usada',used_at=now() where order_id=:'two_entries';
select pg_temp.check((pg_temp.row_for(:'ev',:'rp2')->>'goal_reward')::int=12000
  and (pg_temp.row_for(:'ev',:'rp2')->>'next_goal')::int=3, 'base ingresadas usa umbral alcanzado también');
update events set settings=settings || '{"goal_basis":"pagadas"}' where id=:'ev';

\echo 'B7: privacidad del tablero y de objetivos bajo RLS real'
set role authenticated;
select pg_temp.as_user(:'rp');
select pg_temp.check((pg_temp.row_for(:'ev',:'rp')->>'next_reward')::int=33333
  and not (pg_temp.row_for(:'ev',:'rp2') ? 'next_reward')
  and not (pg_temp.row_for(:'ev',:'rp2') ? 'owed')
  and (pg_temp.row_for(:'ev',:'rp2')->>'entries')::int=2, 'solo cantidades ajenas y próximo premio propio');
select pg_temp.check((select count(*)=2 from promoter_goals where event_id=:'ev')
  and not exists(select 1 from promoter_goals where event_id=:'ev' and promoter_id=:'rp2'), 'RRPP solo ve objetivos generales y propios');
select pg_temp.as_user(:'org');
select pg_temp.check((select count(*)=2 from promoter_goals where event_id=:'ev')
  and not exists(select 1 from promoter_goals where event_id=:'ev' and promoter_id=:'rp'), 'organizador tampoco lee objetivos privados del equipo');
select pg_temp.as_user(:'buyer');
select pg_temp.check(not exists(select 1 from promoter_goals where event_id=:'ev'), 'cliente no obtiene objetivos por ser generales');
select pg_temp.as_user(:'owner');
select pg_temp.check((select count(*)=7 from promoter_goals where event_id=:'ev')
  and (pg_temp.row_for(:'ev',:'rp2')->>'next_reward')::int=77777, 'owner ve todos los objetivos y próximos premios');

\echo 'B1: pago toma el bloqueo por evento+pública hasta fin de transacción'
-- Regresión observable sin extensiones ni sesiones externas: sin B1 no existe
-- este bloqueo en pg_locks. La carrera real A/B está detallada en el informe.
select owner_pay_promoter(:'ev',:'rp2',12000,'  Arreglos  ') as payout \gset
select pg_temp.check(exists(select 1 from pg_locks where locktype='advisory' and pid=pg_backend_pid()
  and mode='ExclusiveLock' and granted and objsubid=1
  and classid::bigint=((hashtextextended('rrpp:payout:' || :'ev' || ':' || :'rp2',0) >> 32) & 4294967295::bigint)
  and objid::bigint=(hashtextextended('rrpp:payout:' || :'ev' || ':' || :'rp2',0) & 4294967295::bigint)), 'bloqueo transaccional del par liquidado sigue retenido');
select pg_temp.expect_error(format('select owner_pay_promoter(%L,%L,1)',:'ev',:'rp2'), '%no se puede pagar de más%','22023');
select pg_temp.check((pg_temp.row_for(:'ev',:'rp2')->>'paid')::int=12000
  and (pg_temp.row_for(:'ev',:'rp2')->>'owed')::int=0
  and exists(select 1 from promoter_payouts where id=:'payout' and note='Arreglos')
  and exists(select 1 from audit_log where event_id=:'ev' and action='liquidacion.pago' and entity_id=:'payout'), 'pago limitado y auditado conserva historial');
select pg_temp.as_user(:'rp2');
select pg_temp.expect_error(format('select owner_pay_promoter(%L,%L,1)',:'ev',:'rp2'), 'Solo un dueño%','42501');
reset role;

\echo 'B4/B15: revocación retira órdenes, ítems y listas, pero conserva compras'
set role authenticated;
select pg_temp.as_user(:'rp');
select add_guest(:'ev','Invitada Activa','30999100','free') as guest \gset
select pg_temp.check(exists(select 1 from orders where id=:'half')
  and exists(select 1 from order_items where order_id=:'half')
  and exists(select 1 from guest_list where id=:'guest'), 'RRPP activa ve su atribución y lista');
reset role;
select pg_temp.as_user(:'owner');
select pg_temp.buy(:'ev',jsonb_build_array(jsonb_build_object('ticket_type_id',:'general','quantity',1)),null,null,:'rp') as own_purchase \gset
update event_roles set active=false where event_id=:'ev' and user_id=:'rp' and role='rrpp';
set role authenticated;
select pg_temp.as_user(:'rp');
select pg_temp.check(not exists(select 1 from orders where id=:'half')
  and not exists(select 1 from order_items where order_id=:'half')
  and not exists(select 1 from guest_list where id=:'guest')
  and exists(select 1 from orders where id=:'own_purchase'), 'cliente/puerta activos no conservan datos de compradores ajenos; compra propia sí');
select pg_temp.expect_error(format('select add_guest(%L,%L,%L,%L)',:'ev','Inactiva Con Ventas','30999101','free'), '%no está habilitada%','42501');
reset role;
update promoters set can_sell=false where event_id=:'ev' and user_id=:'rp';
set role authenticated;
select pg_temp.expect_error(format('select add_guest(%L,%L,%L,%L)',:'ev','Inactiva Sin Ventas','30999102','free'), '%no está habilitada%','42501');
reset role;
update event_roles set active=true where event_id=:'ev' and user_id=:'rp' and role='rrpp';
set role authenticated;
select add_guest(:'ev','Activa Sin Ventas','30999103','free'); -- pausar ventas no cierra la lista
reset role;
update promoters set can_sell=true where event_id=:'ev' and user_id=:'rp';
set role authenticated;
select add_guest(:'ev','Activa Con Ventas','30999104','descuento');
select pg_temp.as_user(:'org');
select add_guest(:'ev','Lista Organizador','30999105','free');
select pg_temp.check(exists(select 1 from orders where id=:'half'), 'organizador activo conserva lectura del equipo');
select pg_temp.as_user(:'owner');
select add_guest(:'ev','Lista Owner','30999106','free');
select pg_temp.check(exists(select 1 from guest_list where id=:'guest'), 'owner sin fila promoters conserva lista y acceso');
reset role;
update event_roles set active=false where event_id=:'ev' and user_id=:'rp2' and role='rrpp';
set role authenticated;
select pg_temp.check((pg_temp.row_for(:'ev',:'rp2')->>'paid')::int=12000
  and (pg_temp.row_for(:'ev',:'rp2')->>'entries')::int=2, 'owner conserva inactiva con ventas y pagos en liquidación');
reset role;
update event_roles set active=false where event_id=:'ev' and user_id=:'org' and role='organizador';
set role authenticated;
select pg_temp.as_user(:'org');
select pg_temp.check(not exists(select 1 from orders where id=:'org_order')
  and not exists(select 1 from orders where id=:'half'), 'organizador revocado pierde atribución propia y alcance del equipo');
select pg_temp.expect_error(format('select add_guest(%L,%L,%L,%L)',:'ev','Organizador Revocado','30999107','free'), '%no está habilitada%','42501');
reset role;
update event_roles set active=true where event_id=:'ev' and user_id=:'org' and role='organizador';

\echo 'promoter_public: anon/authenticated, respuesta mínima, roles y evento'
select pg_temp.check(has_function_privilege('anon','public.promoter_public(uuid,text)','execute')
  and has_function_privilege('authenticated','public.promoter_public(uuid,text)','execute'), 'ACL explícita para navegador');
select name as rp_name from profiles where id=:'rp' \gset
select name as org_name from profiles where id=:'org' \gset
set role anon;
select pg_temp.as_user(null);
select pg_temp.check(promoter_public(:'ev','  ARREGLOS-A  ')=jsonb_build_object('name',split_part(:'rp_name',' ',1),'can_sell',true)
  and promoter_public(:'ev','  code-a-26  ')=jsonb_build_object('name',split_part(:'rp_name',' ',1),'can_sell',true), 'anon resuelve slug y code normalizados, devuelve exactamente dos campos');
select pg_temp.check(promoter_public(:'ev','ARREGLOS-ORG')=jsonb_build_object('name',split_part(:'org_name',' ',1),'can_sell',true), 'organizador comercial activo se publica');
select pg_temp.check(promoter_public(:'ev','no-existe') is null and promoter_public(:'ev',null) is null
  and promoter_public(:'ev','   ') is null
  and promoter_public('e0000000-0000-0000-0000-000000000001','arreglos-a') is null
  and promoter_public(:'ev','arreglos-b') is null, 'desconocido, vacío, otro evento y pública inactiva devuelven null');
reset role;
update promoters set can_sell=false where event_id=:'ev' and user_id=:'rp';
set role anon;
select pg_temp.check(promoter_public(:'ev','arreglos-a')=jsonb_build_object('name',split_part(:'rp_name',' ',1),'can_sell',false), 'rol activo con venta pausada devuelve can_sell false');
reset role;
update event_roles set active=false where event_id=:'ev' and user_id=:'rp' and role='rrpp';
set role anon;
select pg_temp.check(promoter_public(:'ev','arreglos-a') is null, 'cliente y puerta activos no hacen público un vendedor revocado');
reset role;
insert into promoters(user_id,event_id,code,slug,can_sell) values(:'owner',:'ev','OWNER-ARREGLOS','owner-arreglos',true);
set role authenticated;
select pg_temp.as_user(:'buyer');
select pg_temp.check(promoter_public(:'ev','arreglos-org')=jsonb_build_object('name',split_part(:'org_name',' ',1),'can_sell',true)
  and promoter_public(:'ev','owner-arreglos') is null, 'authenticated recibe respuesta mínima y rol owner solo no habilita código comercial');
reset role;
rollback;
\echo 'OK: arreglos RRPP'
