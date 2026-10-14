-- APLICADA en Supabase el 14/10/2026 (versión 20261014025105) · catálogo real.
-- Plan 14 · N1.2: catálogo real de Mala Costumbre (20/11 en Sucht), cargado de base.
-- Es el punto de partida: todo se edita después desde el panel. Solo actúa sobre el evento real
-- (en la base de pruebas local no existe y no hace nada). Sin borrados: lo viejo queda oculto.
do $$
declare
  v_ev uuid := 'd7138412-78d0-4091-831a-7864c674dc00';
  v_t uuid;
  m record;
begin
  if not exists (select 1 from events where id = v_ev) then return; end if;

  -- Aforo por sector y transferencias.
  update events set capacity = 400,
    settings = settings || jsonb_build_object('sector_capacity', jsonb_build_object('comun', 300, 'vip', 100),
                                              'transfer_reservation_minutes', 120)
                        || case when settings ? 'transfer_alias' then '{}'::jsonb else jsonb_build_object('transfer_alias', '') end
   where id = v_ev;

  -- Lo de prueba y la mesa genérica quedan ocultos (no se borran: hay una compra de prueba).
  update ticket_types set active = false, sellable = false where event_id = v_ev and name in ('Prueba (borrar)', 'Mesa VIP');

  -- Entrada de la sala común: 50 QR gratis (hasta 02:30) → 135 con consumición → 100 sin consumición.
  update ticket_types set name = 'Entrada', kind = 'general', sector = 'comun', vip = false, group_pass = true,
         max_per_order = 10, sort_order = 1, people_per_unit = 1, bar_credit = 0,
         description = 'Entrada a la fiesta. Primero salen los QR gratis, después la tanda con consumición y por último la entrada sola.'
   where event_id = v_ev and name = 'General' returning id into v_t;
  if v_t is not null then
    update batches set name = 'QR gratis', free = true, price = 10000, service_fee = 0, quota = 50, entry_until = '02:30', max_per_dni = 1, bar_credit = null
     where ticket_type_id = v_t and sort_order = 1;
    update batches set name = 'Entrada + consumición', free = false, price = 10000, service_fee = 0, quota = 135, bar_credit = 10000, entry_until = null
     where ticket_type_id = v_t and sort_order = 2;
    update batches set name = 'Entrada', free = false, price = 10000, service_fee = 0, quota = 100, bar_credit = null, entry_until = null
     where ticket_type_id = v_t and sort_order = 3;
  end if;

  -- Vouchers VIP: $100.000 → 5 ingresos VIP y $80.000 de consumo. 5 vouchers (25 personas del VIP).
  update ticket_types set name = 'Voucher VIP', kind = 'vip', sector = 'vip', vip = true, group_pass = true,
         people_per_unit = 5, bar_credit = 80000, max_per_order = 2, sort_order = 20,
         description = '5 ingresos con acceso VIP y $80.000 para consumir en la barra.'
   where event_id = v_ev and name = 'Voucher' returning id into v_t;
  if v_t is not null then
    update batches set name = 'Voucher', price = 100000, service_fee = 0, quota = 5 where ticket_type_id = v_t and sort_order = (select min(sort_order) from batches where ticket_type_id = v_t);
  end if;

  -- Mesas VIP: cada una es única (cupo 1).
  for m in select * from (values
      ('Corral', 500000, 450000, 25, '2 mesas y lugar privado', 30),
      ('Mesa 4', 200000, 180000, 10, 'Sillón', 31),
      ('Mesa 5', 200000, 180000, 10, 'Sillón', 32),
      ('Mesa 6', 200000, 180000, 10, 'Sillón', 33),
      ('Mesa 7', 200000, 180000, 10, 'Sillón', 34),
      ('Mesa Roja A', 160000, 140000, 5, '', 35),
      ('Mesa Roja B', 160000, 140000, 5, '', 36)) as x(name, price, credit, people, detail, sort)
  loop
    insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sort_order, sector, vip, group_pass, detail)
    values (v_ev, m.name, 'mesa', m.people || ' ingresos VIP y $' || to_char(m.credit, 'FM999G999G999') || ' de consumo.', m.people, m.credit, 1, m.sort, 'vip', true, true, m.detail)
    on conflict do nothing returning id into v_t;
    if v_t is not null then
      insert into batches (ticket_type_id, name, sort_order, price, service_fee, quota) values (v_t, 'Mesa', 1, m.price, 0, 1);
    end if;
  end loop;

  -- QR de premios: 15 de la sala común, solo se regalan (Beneficios), no se venden.
  insert into ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sort_order, sector, vip, group_pass, sellable)
  values (v_ev, 'QR de premio', 'general', 'Entrada regalada (sorteos y beneficios).', 1, 0, 1, 90, 'comun', false, true, false)
  on conflict do nothing returning id into v_t;
  if v_t is not null then
    insert into batches (ticket_type_id, name, sort_order, price, service_fee, quota, free) values (v_t, 'Premios', 1, 1, 0, 15, true);
  end if;

  -- Carta de la barra (Sucht Castelar). Lo que había de prueba queda oculto.
  update bar_products set active = false where event_id = v_ev;
  insert into bar_products (event_id, name, category, price, active)
  select v_ev, x.name, x.category, x.price, true from (values
    ('Smirnoff Saborizado', 'vodka', 11000), ('Sex on the Beach', 'vodka', 10000), ('Vodka c/ speed', 'vodka', 10000), ('Destornillador', 'vodka', 10000),
    ('Gin Tonic', 'gin', 10000),
    ('Cuba Libre', 'ron', 10000),
    ('Fernet Branca', 'aperitivos', 10000), ('Campari', 'aperitivos', 10000), ('Gancia', 'aperitivos', 10000), ('Aperol', 'aperitivos', 10000),
    ('Cosecha Tardía', 'espumantes', 45000), ('Federico Alvear', 'espumantes', 45000), ('Chandon', 'espumantes', 60000),
    ('Chandon Magnum 1.5L', 'espumantes', 140000), ('Nuvo', 'espumantes', 300000),
    ('Lata Cerveza 473ml', 'cervezas', 10000), ('Porrón Corona', 'cervezas', 10000), ('Botella Agua 500ml', 'sin_alcohol', 5000),
    ('Speed / Tónica', 'sin_alcohol', 5000), ('Vaso Coca / Sprite', 'sin_alcohol', 4000), ('Jugo Naranja 1L', 'sin_alcohol', 10000),
    ('2 Tragos a elección', 'promos', 15000), ('2 Federico Alvear', 'promos', 70000),
    ('Absolut + 4 Speed', 'botellas', 150000), ('Absolut + 1 Jugo 1L', 'botellas', 140000), ('Smirnoff + 4 Speed', 'botellas', 80000),
    ('Smirnoff + 1 Jugo 1L', 'botellas', 70000), ('Red Label + 4 Speed', 'botellas', 150000), ('Malibu + 1 Jugo', 'botellas', 130000),
    ('Beefeater + 4 Speed', 'botellas', 150000), ('Grey Goose + 6 Speed', 'botellas', 300000),
    ('2 Absolut + 8 Speed', 'botellas_x2', 280000), ('2 Absolut + 2 Jugo 1L', 'botellas_x2', 260000), ('2 Smirnoff + 8 Speed', 'botellas_x2', 150000),
    ('2 Smirnoff + 2 Jugo 1L', 'botellas_x2', 130000), ('2 Red Label + 8 Speed', 'botellas_x2', 280000), ('2 Malibu + 2 Jugo', 'botellas_x2', 250000),
    ('2 Beefeater + 8 Speed', 'botellas_x2', 280000)) as x(name, category, price)
  on conflict (event_id, lower(btrim(name))) do update set category = excluded.category, price = excluded.price, active = true;
end $$;
