\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set org '00000000-0000-0000-0000-000000000002'
\set rrppa '00000000-0000-0000-0000-000000000003'
\set rrppb '00000000-0000-0000-0000-000000000004'
\set cli '00000000-0000-0000-0000-000000000007'
\set tt '70000000-0000-0000-0000-000000000001'
\set tt2 '70000000-0000-0000-0000-000000000002'
\set bt 'b0000000-0000-0000-0000-000000000001'
\set bt2 'b0000000-0000-0000-0000-000000000003'
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlstate; end $$;
grant all on all tables in schema pg_temp to authenticated, anon;
\echo 'Página de Ventas calculada en la base (06/12, F5.3)'

begin;
-- Roles conocidos para esta prueba: rrppa en el equipo del organizador, rrppb suelta.
update event_roles set active = true where event_id = :'ev' and user_id = :'org' and role = 'organizador';
update event_roles set active = true, parent_id = :'org' where event_id = :'ev' and user_id = :'rrppa' and role = 'rrpp';
update event_roles set active = true, parent_id = null where event_id = :'ev' and user_id = :'rrppb' and role = 'rrpp';

create or replace function pg_temp.page(who uuid, args text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claim.sub', who::text, true);
  set local role authenticated;
  execute format('select public.sales_page(%s)', args) into v;
  reset role;
  return v;
end $$;

select pg_temp.page(:'owner', format('%L', :'ev')) as o0 \gset
select pg_temp.page(:'org', format('%L, array[%L, %L]::uuid[]', :'ev', :'org', :'rrppa')) as g0 \gset

-- Compras conocidas (todas con "Spx" en el nombre para buscarlas).
insert into orders (id, event_id, status, subtotal, total, buyer_name, buyer_dni, buyer_email, pay_method, paid_at, buyer_id, created_by, channel, promoter_id, balance_paid, balance_pay_method, created_at) values
  ('ae000000-0000-4000-8000-000000000001', :'ev', 'pagada', 5000, 5000, 'Spx Uno', '30910001', 'uno@example.test', 'mp', now(), :'cli', :'cli', 'online', :'rrppa', 0, null, now() - interval '1 minute'),
  ('ae000000-0000-4000-8000-000000000002', :'ev', 'pagada', 3000, 3000, 'Spx Dos', '30910002', 'dos@example.test', 'transferencia', now(), :'cli', :'cli', 'online', :'rrppb', 2000, 'efectivo', now() - interval '2 minute'),
  ('ae000000-0000-4000-8000-000000000003', :'ev', 'pagada', 1000, 1000, 'Spx Tres', '30910003', 'tres@example.test', 'mp', now(), :'cli', :'cli', 'online', null, 700, 'transferencia', now() - interval '3 minute'),
  ('ae000000-0000-4000-8000-000000000004', :'ev', 'pendiente', 9999, 9999, 'Spx Cuatro', '30910004', 'cuatro@example.test', 'mp', null, :'cli', :'cli', 'online', :'rrppa', 0, null, now() - interval '4 minute'),
  ('ae000000-0000-4000-8000-000000000005', :'ev', 'reembolsada', 4000, 4000, 'Spx Cinco 100%', '30910005', 'cinco@example.test', 'mp', now(), :'cli', :'cli', 'online', :'org', 0, null, now() - interval '5 minute');
insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price) values
  ('ae000000-0000-4000-8000-000000000001', :'bt', :'tt', 1, 5000),
  ('ae000000-0000-4000-8000-000000000002', :'bt2', :'tt2', 1, 3000),
  ('ae000000-0000-4000-8000-000000000003', :'bt', :'tt', 1, 1000),
  ('ae000000-0000-4000-8000-000000000005', :'bt2', :'tt2', 2, 2000);

select pg_temp.page(:'owner', format('%L', :'ev')) as o1 \gset
create temp table d as select :'o0'::jsonb as a, :'o1'::jsonb as b;
create or replace function pg_temp.delta(path text[]) returns numeric language sql as $$ select (b #>> path)::numeric - (a #>> path)::numeric from d $$;
select pg_temp.check(pg_temp.delta('{paid,count}') = 3, 'dueño: 3 pagadas más');
select pg_temp.check(pg_temp.delta('{paid,gross}') = 5000 + 3000 + 2000 + 1000 + 700, 'recaudado: total + saldo de las pagadas');
select pg_temp.check(pg_temp.delta('{paid,mp}') = 5000 + 1000, 'MP');
select pg_temp.check(pg_temp.delta('{paid,transfer}') = 3000 + 700, 'transferencia: compra + saldo');
select pg_temp.check(pg_temp.delta('{paid,cash}') = 2000, 'saldo en efectivo');
select pg_temp.check(pg_temp.delta('{counts,confirmadas}') = 3 and pg_temp.delta('{counts,pendientes}') = 1 and pg_temp.delta('{counts,anuladas}') = 1, 'conteos por estado');

-- Búsqueda, filtros y orden (dueño). Sin estado: la pendiente aparece solo si p_owner.
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L', :'ev', 'spx'))->>'matching')::int = 4, 'sin estado y sin p_owner: sin la pendiente');
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L, p_owner => true', :'ev', 'SPX'))->>'matching')::int = 5, 'con p_owner: también la pendiente');
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L, p_status => %L', :'ev', 'spx', 'anuladas'))->>'matching')::int = 1, 'estado anuladas');
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L, p_type => %L', :'ev', 'spx', :'tt2'))->>'matching')::int = 2, 'tipo de entrada');
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L, p_promoter => %L', :'ev', 'spx', '-'))->>'matching')::int = 1, 'directo (sin pública)');
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L, p_promoter => %L', :'ev', 'spx', :'rrppb'))->>'matching')::int = 1, 'una pública');
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L', :'ev', '30910003'))->>'matching')::int = 1, 'busca por DNI');
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L', :'ev', 'ae000000-0000-4000-8000-000000000002'))->>'matching')::int = 1, 'busca por número');
select pg_temp.check((pg_temp.page(:'owner', format('%L, p_q => %L', :'ev', '100%'))->>'matching')::int = 1
  and (pg_temp.page(:'owner', format('%L, p_q => %L', :'ev', 'spx%uno'))->>'matching')::int = 0, 'el % se busca literal');

-- Páginas: de a 2, en orden, sin repetir ni saltear; con renglones.
select pg_temp.page(:'owner', format('%L, p_q => %L, p_owner => true, p_limit => 2', :'ev', 'spx')) as p1 \gset
select pg_temp.check(jsonb_array_length(:'p1'::jsonb->'rows') = 2 and :'p1'::jsonb #>> '{rows,0,id}' = 'ae000000-0000-4000-8000-000000000001'
  and :'p1'::jsonb #>> '{rows,1,id}' = 'ae000000-0000-4000-8000-000000000002' and :'p1'::jsonb->'next' is not null, 'página 1: las 2 más nuevas y hay siguiente');
select pg_temp.check(jsonb_array_length(:'p1'::jsonb #> '{rows,0,items}') = 1 and (:'p1'::jsonb #>> '{rows,0,items,0,unit_price}')::int = 5000
  and :'p1'::jsonb #>> '{rows,0,buyer_dni}' = '30910001', 'renglones y datos de la compra');
select pg_temp.page(:'owner', format('%L, p_q => %L, p_owner => true, p_limit => 2, p_after_created => %L, p_after_id => %L', :'ev', 'spx',
  :'p1'::jsonb #>> '{next,created}', :'p1'::jsonb #>> '{next,id}')) as p2 \gset
select pg_temp.check(:'p2'::jsonb #>> '{rows,0,id}' = 'ae000000-0000-4000-8000-000000000003'
  and :'p2'::jsonb #>> '{rows,1,id}' = 'ae000000-0000-4000-8000-000000000004' and :'p2'::jsonb->'next' is not null, 'página 2');
select pg_temp.page(:'owner', format('%L, p_q => %L, p_owner => true, p_limit => 2, p_after_created => %L, p_after_id => %L', :'ev', 'spx',
  :'p2'::jsonb #>> '{next,created}', :'p2'::jsonb #>> '{next,id}')) as p3 \gset
select pg_temp.check(jsonb_array_length(:'p3'::jsonb->'rows') = 1 and :'p3'::jsonb #>> '{rows,0,id}' = 'ae000000-0000-4000-8000-000000000005'
  and jsonb_typeof(:'p3'::jsonb->'next') = 'null', 'última página: sin siguiente');

-- Organizador con su equipo: ve lo suyo y lo de rrppa; nunca lo de rrppb ni lo directo, aunque lo pida.
select pg_temp.page(:'org', format('%L, array[%L, %L]::uuid[]', :'ev', :'org', :'rrppa')) as g1 \gset
select pg_temp.check((:'g1'::jsonb #>> '{paid,count}')::int - (:'g0'::jsonb #>> '{paid,count}')::int = 1, 'organizador: solo la pagada de su equipo');
select pg_temp.check((pg_temp.page(:'org', format('%L, null, p_q => %L, p_owner => true', :'ev', 'spx'))->>'matching')::int = 3,
  'organizador pidiendo todo: igual solo su equipo (RLS)');
select pg_temp.check((pg_temp.page(:'org', format('%L, array[%L]::uuid[], p_q => %L, p_owner => true', :'ev', :'rrppb', 'spx'))->>'matching')::int = 0,
  'organizador pidiendo otra pública: nada');
-- Pública suelta: solo lo suyo.
select pg_temp.check((pg_temp.page(:'rrppb', format('%L, null, p_q => %L, p_owner => true', :'ev', 'spx'))->>'matching')::int = 1, 'pública: solo lo suyo');
-- Comprador: ve sus compras como comprador, pero con alcance de públicas no ve nada ajeno.
select pg_temp.check((pg_temp.page(:'cli', format('%L, array[%L]::uuid[], p_q => %L, p_owner => true', :'ev', :'rrppa', 'spx'))->>'matching')::int = 2,
  'cliente: solo sus propias compras (RLS de comprador)');

-- Dueño de OTRA fecha: no ve nada de esta.
select id as other from events where id <> :'ev' order by id limit 1 \gset
insert into event_roles (event_id, user_id, role, active) values (:'other', :'rrppb', 'owner', true) on conflict do nothing;
select pg_temp.check((pg_temp.page(:'rrppb', format('%L, null, p_q => %L, p_owner => true', :'ev', 'spx'))->>'matching')::int = 1, 'dueño de otra fecha: nada extra de esta');

-- Entradas inválidas y anónimo.
select pg_temp.check(pg_temp.err(format('select pg_temp.page(%L, %L)', :'owner', format('%L, p_status => %L', :'ev', 'x'))) = '22023', 'estado desconocido');
select pg_temp.check(pg_temp.err(format('select pg_temp.page(%L, %L)', :'owner', format('%L, p_promoter => %L', :'ev', 'x'))) = '22023', 'pública desconocida');
set role anon;
select pg_temp.check(pg_temp.err(format('select public.sales_page(%L)', :'ev')) = '42501', 'anónimo: no');
reset role;
rollback;
