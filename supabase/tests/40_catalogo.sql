-- Prueba de la carga del catálogo real: se simula el evento real y se corre la carga dos veces (no duplica).
\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
\echo '65. Catálogo real de Mala Costumbre'
insert into events (id, name, starts_at, venue, capacity, status) values ('d7138412-78d0-4091-831a-7864c674dc00', 'Mala Costumbre', '2026-11-21T02:00:00Z', 'Sucht', 400, 'borrador');
insert into ticket_types (id, event_id, name, kind, people_per_unit, bar_credit, sort_order) values
  ('72000000-0000-0000-0000-000000000001', 'd7138412-78d0-4091-831a-7864c674dc00', 'General', 'general', 1, 0, 1),
  ('72000000-0000-0000-0000-000000000002', 'd7138412-78d0-4091-831a-7864c674dc00', 'Voucher', 'vip', 1, 0, 2),
  ('72000000-0000-0000-0000-000000000003', 'd7138412-78d0-4091-831a-7864c674dc00', 'Mesa VIP', 'mesa', 6, 0, 3);
insert into batches (ticket_type_id, name, sort_order, price, quota) values
  ('72000000-0000-0000-0000-000000000001', 'Preventa 1', 1, 10000, 100), ('72000000-0000-0000-0000-000000000001', 'Preventa 2', 2, 12000, 100),
  ('72000000-0000-0000-0000-000000000001', 'Preventa 3', 3, 14500, 100), ('72000000-0000-0000-0000-000000000002', 'Tanda 1', 1, 35000, 88),
  ('72000000-0000-0000-0000-000000000003', '6 Personas', 1, 100000, 2);
insert into bar_products (event_id, name, category, price) values ('d7138412-78d0-4091-831a-7864c674dc00', 'Fernet Branca', 'tragos', 9000);
\i supabase/migrations/20261014025105_catalogo_mala_costumbre.sql
\i supabase/migrations/20261014025105_catalogo_mala_costumbre.sql
select pg_temp.check((select sum(b.quota * t.people_per_unit) from batches b join ticket_types t on t.id = b.ticket_type_id
  where t.event_id = 'd7138412-78d0-4091-831a-7864c674dc00' and t.active and t.sector = 'comun') = 300, 'sala común: 300 (50 + 135 + 100 + 15 premios)');
select pg_temp.check((select sum(b.quota * t.people_per_unit) from batches b join ticket_types t on t.id = b.ticket_type_id
  where t.event_id = 'd7138412-78d0-4091-831a-7864c674dc00' and t.active and t.sector = 'vip') = 100, 'VIP: 100 (mesas 75 + 5 vouchers)');
select pg_temp.check((select count(*) = 7 from ticket_types where event_id = 'd7138412-78d0-4091-831a-7864c674dc00' and kind = 'mesa' and active), '7 mesas a la venta');
select pg_temp.check((select free and entry_until = '02:30' and max_per_dni = 1 and quota = 50 from batches where ticket_type_id = '72000000-0000-0000-0000-000000000001' and sort_order = 1), 'QR gratis hasta 02:30');
select pg_temp.check((select bar_credit = 10000 and price = 10000 from batches where ticket_type_id = '72000000-0000-0000-0000-000000000001' and sort_order = 2), 'tanda con consumición');
select pg_temp.check((select count(*) = 38 from bar_products where event_id = 'd7138412-78d0-4091-831a-7864c674dc00' and active), 'carta: 38 productos');
select pg_temp.check((select price = 10000 and category = 'aperitivos' from bar_products where name = 'Fernet Branca'), 'actualiza lo que ya existía');
\echo 'OK: catálogo real'
