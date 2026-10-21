-- Entorno de pruebas completo: cupones, comisiones, objetivos, regalos y bloqueados en la fiesta de prueba.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
grant execute on all functions in schema pg_temp to authenticated;

begin;
insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values (:'ev', 'Entrada Q', 'general', '', 1, 0, 10, 'comun', true, true, 0) returning id as tq \gset
insert into batches (ticket_type_id, name, price, service_fee, quota, sold, sort_order) values (:'tq', 'T', 10000, 0, 100, 3, 1);
insert into coupons (event_id, code, kind, value, max_uses, uses) values (:'ev', 'REALQ', 'porcentaje', 10, 10, 4);
insert into blacklist (event_id, dni, name, reason, "by") values (:'ev', '22333444', 'Real Bloqueado', 'test', :'owner') on conflict do nothing;
insert into benefits (event_id, title, kind, ticket_type_id, quantity) values (:'ev', 'Regalo real Q', 'entrada', :'tq', 1);

\echo '99q. Entorno de pruebas completo'
set role authenticated;
select pg_temp.as_user(:'owner');
select sandbox_reset(:'ev') as sb \gset
select sandbox_overview(:'sb') as ov \gset
reset role;
select pg_temp.check((select uses = 0 from coupons where event_id = :'sb' and code = 'REALQ'), 'cupón real copiado sin usos');
select pg_temp.check((select uses = 4 from coupons where event_id = :'ev' and code = 'REALQ'), 'el cupón real no se toca');
select pg_temp.check((select count(*) >= 5 from coupons where event_id = :'sb'), 'códigos de ejemplo creados');
select pg_temp.check(exists (select 1 from coupons where event_id = :'sb' and code = 'AGOTADO' and uses = max_uses), 'hay un código agotado para probar');
select pg_temp.check((select b.ticket_type_id <> :'tq' and t.event_id = :'sb' from benefits b join ticket_types t on t.id = b.ticket_type_id where b.event_id = :'sb' and b.title = 'Regalo real Q'),
  'el regalo real apunta a la entrada de la prueba');
select pg_temp.check((select count(*) = 3 from benefit_links l join benefits b on b.id = l.benefit_id where b.event_id = :'sb' and b.title = 'Regalo real Q' and l.claimed_by is null), 'tres links libres por regalo');
select pg_temp.check((select count(distinct kind) >= 3 from benefits where event_id = :'sb' and title like 'Prueba ·%'), 'regalos de ejemplo de cada tipo');
select pg_temp.check(exists (select 1 from blacklist where event_id = :'sb' and dni = '22333444') and exists (select 1 from blacklist where event_id = :'sb' and dni = '11111111'), 'bloqueados copiados y de ejemplo');
select pg_temp.check(jsonb_array_length(:'ov'::jsonb->'cupones') >= 5 and jsonb_array_length(:'ov'::jsonb->'regalos') >= 4
  and jsonb_array_length((:'ov'::jsonb->'regalos'->0->'libres')) = 3 and jsonb_array_length(:'ov'::jsonb->'bloqueados') >= 2, 'el panel ve cupones, regalos con links y bloqueados');
\echo 'OK: entorno de pruebas completo'
rollback;
