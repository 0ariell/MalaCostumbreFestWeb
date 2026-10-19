-- La venta guarda el precio cobrado y el resumen lo respeta aunque después cambie el precio.
begin;
do $$
declare v_owner uuid; v_event uuid; v_prod uuid; r jsonb; v_amount int; v_items jsonb;
begin
  select r.user_id, r.event_id into v_owner, v_event from event_roles r where r.role='owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  insert into bar_shifts(event_id, user_id, station, opening_float, open_ref) values (v_event, v_owner, 'Barra T', 0, gen_random_uuid());
  insert into bar_products(event_id, name, category, price, active) values (v_event, 'Test precio '||gen_random_uuid(), 'tragos', 1000, true) returning id into v_prod;
  r := bar_charge_v2(v_event, null, jsonb_build_array(jsonb_build_object('product_id', v_prod, 'quantity', 2)), 'efectivo', 'Barra T', gen_random_uuid(), null, null);
  select items into v_items from bar_sales where id = (r->>'sale_id')::uuid;
  if (v_items->0->>'unit_price')::int <> 1000 then raise exception 'FALLÓ: la venta no guardó el precio cobrado (%)', v_items; end if;
  update bar_products set price = 5000 where id = v_prod;       -- el dueño cambia el precio después
  select (x->>'amount')::int into v_amount from jsonb_array_elements(bar_summary(v_event)->'products') x where x->>'product_id' = v_prod::text;
  if v_amount <> 2000 then raise exception 'FALLÓ: el resumen usó el precio nuevo (%)', v_amount; end if;
end $$;
rollback;
\echo 'OK: barra guarda el precio cobrado'
