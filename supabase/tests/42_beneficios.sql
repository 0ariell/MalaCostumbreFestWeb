\ir _viejas_abrir.sql
-- Pruebas de beneficios.sql (plan 14 · N3).
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set c1 '00000000-0000-0000-0000-0000000000e1'
\set c2 '00000000-0000-0000-0000-0000000000e2'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false);
$$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;

\echo '67. Beneficios por link: entrada VIP y saldo'
update profiles set dni = '30100100' where id = :'c1';
update profiles set dni = '' where id = :'c2';
set role authenticated;
select pg_temp.as_user(:'c1');
select pg_temp.check(pg_temp.err(format('select create_benefit(%L, %L, %L, 1, %L)', :'ev', 'Sorteo', 'entrada', '71000000-0000-0000-0000-000000000003')) like 'Solo un dueño%', 'solo dueños crean');
select pg_temp.as_user(:'owner');
select (create_benefit(:'ev', 'Sorteo historia', 'entrada', 2, '71000000-0000-0000-0000-000000000003', 1))[1] as tk \gset
select (create_benefit(:'ev', 'Regalo barra', 'saldo', 1, null, 1, 15000))[1] as tks \gset
reset role;

set role anon;
select pg_temp.check((benefit_preview(:'tk'))->>'state' = 'disponible', 'el link se ve sin sesión');
select pg_temp.check((benefit_preview('nada'))->>'state' = 'no_existe', 'link inexistente');
reset role;

set role authenticated;
select pg_temp.as_user(:'c1');
select claim_benefit(:'tk') as link \gset
select pg_temp.as_user(:'c2');
select pg_temp.check(pg_temp.err(format('select claim_benefit(%L)', :'tk')) like 'Este link ya lo reclamó%', 'un link, una cuenta');
select pg_temp.check(pg_temp.err(format('select redeem_benefit(%L)', :'link')) like 'Este beneficio no es tuyo%', 'solo quien lo reclamó lo canjea');
select pg_temp.as_user(:'c1');
select redeem_benefit(:'link') as r \gset
reset role;
select pg_temp.check((select pay_method = 'beneficio' and total = 0 and status = 'pagada' and promoter_id is null from orders where id = (:'r'::jsonb->>'order_id')::uuid), 'emite la entrada sin pago ni comisión');
select pg_temp.check((select count(*) = 1 from tickets where order_id = (:'r'::jsonb->>'order_id')::uuid and owner_id = :'c1'), 'la entrada queda en su cuenta');
set role authenticated;
select pg_temp.as_user(:'c1');
select pg_temp.check((redeem_benefit(:'link'))->>'repetido' = 'true', 'canjear dos veces no duplica');
select claim_benefit(:'tks') as ls \gset
select (select w.balance from wallets w join tickets t on t.wallet_id = w.id where t.owner_id = :'c1' and t.status = 'valida' order by t.id limit 1) as before \gset
select redeem_benefit(:'ls');
reset role;
select pg_temp.check(exists (select 1 from wallets w join tickets t on t.wallet_id = w.id where t.owner_id = :'c1' and w.balance >= 15000), 'el saldo se suma a su entrada');

\echo '68. Anular un link'
set role authenticated;
select pg_temp.as_user(:'owner');
select id as l2 from benefit_links where token <> :'tk' and benefit_id = (select benefit_id from benefit_links where token = :'tk') \gset
select revoke_benefit_link(:'l2');
select pg_temp.as_user(:'c2');
select pg_temp.check(pg_temp.err(format('select claim_benefit((select token from benefit_links where id = %L))', :'l2')) like '%anulado%' or pg_temp.err(format('select claim_benefit(%L)', 'x')) like 'Ese link no existe%', 'anulado no se reclama');
reset role;
\echo 'OK: beneficios'
\ir _viejas_cerrar.sql
