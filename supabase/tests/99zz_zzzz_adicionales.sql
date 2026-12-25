\ir _viejas_abrir.sql
\set ON_ERROR_STOP on
\echo 'Adicionales y elecciones obligatorias (decisión 023)'
begin;
create function pg_temp.falla(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
do $$
declare v_u uuid; v_ev uuid; v_ev2 uuid; v_buyer jsonb; v_g uuid; v_grp uuid; v_rem uuid; v_pan uuid; v_vaso uuid; v_auto uuid; v_ids uuid[]; v_o uuid; v_r jsonb; v_x jsonb; v_e text; v_t uuid; v_slug text; v_tot int; v_link uuid; v_n int; v_foreign uuid;
begin
  select r.user_id, r.event_id into v_u, v_ev from event_roles r where r.role = 'owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_u::text, true);
  update events set status = 'en_venta', is_sandbox = false, starts_at = now() + interval '30 days', ends_at = null, capacity = 5000,
    settings = (settings - 'web_hidden' - 'site_gate_until') || '{"sector_capacity":{}}'::jsonb where id = v_ev;
  v_buyer := '{"name":"Prueba Extra","dni":"12345678","email":"prueba@example.test"}'::jsonb;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector) values (v_ev, 'T con prenda', 'general', '', 1, 0, 10, 'comun') returning id into v_g;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector) values (v_ev, 'T grupo', 'general', '', 5, 0, 2, 'comun') returning id into v_grp;
  insert into batches(ticket_type_id, name, price, service_fee, quota, sort_order) values (v_g, 'T', 10000, 0, 100, 1), (v_grp, 'T', 50000, 0, 100, 1);

  -- Alta con variantes: un adicional por talle, cada uno con su cupo; "no se vende suelto" queda guardado.
  v_ids := create_extra_with_batch(v_ev, 'retiro', 'T prenda', 1, 4000, 8, false, false, 'Se retira en la barra', array['Remera', 'Pantalón']);
  v_rem := v_ids[1]; v_pan := v_ids[2];
  if (select count(*) from ticket_types where id = any(v_ids) and sector = 'extra' and extra_kind = 'retiro' and not sellable) <> 2
     or (select name from ticket_types where id = v_rem) <> 'T prenda Remera' then raise exception 'FALLÓ: variantes'; end if;
  v_vaso := (create_extra_with_batch(v_ev, 'retiro', 'T vaso', 10, 0, 50, true))[1];
  if (select max_per_dni from batches where ticket_type_id = v_vaso) is distinct from 1 then raise exception 'FALLÓ: un adicional gratis suelto es uno por persona'; end if;
  v_auto := (create_extra_with_batch(v_ev, 'estacionamiento', 'T auto', 10, 3000, 50))[1];

  -- Reglas mal armadas: no se guardan.
  v_e := pg_temp.falla(format('update ticket_types set choices = %L where id = %L', jsonb_build_array(jsonb_build_object('id', 'a', 'title', 'Prenda', 'pick', 1, 'options', '[]'::jsonb)), v_g));
  if v_e not like '22023%' then raise exception 'FALLÓ: regla sin opciones (%)', v_e; end if;
  v_e := pg_temp.falla(format('update ticket_types set choices = %L where id = %L', jsonb_build_array(jsonb_build_object('id', 'a', 'title', 'Prenda', 'pick', 1, 'options', jsonb_build_array(v_grp))), v_g));
  if v_e not like '22023%' then raise exception 'FALLÓ: una entrada como opción (%)', v_e; end if;
  v_e := pg_temp.falla(format('update ticket_types set choices = %L where id = %L', jsonb_build_array(jsonb_build_object('id', 'a', 'title', 'Prenda', 'pick', 0, 'options', jsonb_build_array(v_rem))), v_g));
  if v_e not like '22023%' then raise exception 'FALLÓ: elegir 0 (%)', v_e; end if;

  update ticket_types set choices = jsonb_build_array(jsonb_build_object('id', 'prenda', 'title', ' Elegí tu prenda ', 'pick', 1, 'per', 'entrada', 'included', true, 'options', jsonb_build_array(v_rem, v_pan)),
    jsonb_build_object('id', 'vaso', 'title', 'Tu vaso', 'pick', 1, 'included', true, 'options', jsonb_build_array(v_vaso))) where id = v_g;
  if (select choices->0->>'title' from ticket_types where id = v_g) <> 'Elegí tu prenda' or (select choices->1->>'per' from ticket_types where id = v_g) <> 'entrada' then raise exception 'FALLÓ: la regla no quedó prolija'; end if;
  -- El grupo: una prenda por persona, que se paga aparte.
  update ticket_types set choices = jsonb_build_array(jsonb_build_object('id', 'prenda', 'title', 'Prenda de cada uno', 'pick', 1, 'per', 'persona', 'included', false, 'options', jsonb_build_array(v_rem, v_pan))) where id = v_grp;

  -- Sin elegir no se compra; con menos, con más o con algo de otra regla, tampoco.
  v_e := pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 2)), v_buyer));
  if v_e not like 'MC111%Elegí tu prenda%son 2 y elegiste 0%' then raise exception 'FALLÓ: compró sin elegir (%)', v_e; end if;
  foreach v_x in array array[
    jsonb_build_array(jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 1)),
    jsonb_build_array(jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 3)),
    jsonb_build_array(jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_auto, 'quantity', 2)),
    jsonb_build_array(jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 3), jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_pan, 'quantity', -1)),
    jsonb_build_array(jsonb_build_object('rule', 'otra', 'ticket_type_id', v_rem, 'quantity', 2))] loop
    v_e := pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 2, 'choices', v_x)), v_buyer));
    if v_e is null or v_e not like 'MC111%' then raise exception 'FALLÓ: aceptó % (%)', v_x, v_e; end if;
  end loop;
  if exists (select 1 from batches where ticket_type_id in (v_g, v_rem, v_pan, v_vaso) and reserved > 0) then raise exception 'FALLÓ: un rechazo dejó cupo tomado'; end if;

  -- Bien elegido: 2 entradas, 1 remera y 1 pantalón incluidos, 2 vasos solos (única opción) y un auto suelto que se paga.
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 2, 'choices', jsonb_build_array(
      jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 1), jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_pan, 'quantity', 1))),
    jsonb_build_object('ticket_type_id', v_auto, 'quantity', 1)), v_buyer);
  if (select total from orders where id = v_o) <> 23000 then raise exception 'FALLÓ: total % (20.000 + 3.000)', (select total from orders where id = v_o); end if;
  if (select sum(quantity) from order_items where order_id = v_o and included and unit_price = 0 and unit_fee = 0) <> 4 then raise exception 'FALLÓ: los incluidos van a $0'; end if;
  if (select reserved from batches where ticket_type_id = v_rem) <> 1 or (select reserved from batches where ticket_type_id = v_vaso) <> 2 then raise exception 'FALLÓ: lo incluido tiene que gastar cupo'; end if;
  perform confirm_mp_payment(v_o, 'T023-A', 'approved', 23000, 'ARS');
  if (select count(*) from tickets where order_id = v_o) <> 7 then raise exception 'FALLÓ: 2 entradas + 4 incluidos + 1 auto = 7 QR'; end if;

  -- Cada QR en su lugar.
  select id into v_t from tickets where order_id = v_o and ticket_type_id = v_rem;
  if check_in(v_t, 'Puerta 1', 'c')->>'reason' <> 'es_retiro' or check_in(v_t, 'Estacionamiento', 'c')->>'reason' <> 'es_retiro' then raise exception 'FALLÓ: la remera pasó por otro lado'; end if;
  if (check_in(v_t, 'Retiro', 'c')->>'type') is distinct from (select tt.name from tickets k join ticket_types tt on tt.id = k.ticket_type_id where k.id = v_t) then raise exception 'FALLÓ: el retiro no dice qué entregar'; end if;
  if check_in(v_t, 'Retiro', 'c')->>'reason' <> 'usada' then raise exception 'FALLÓ: se entrega una sola vez'; end if;
  select id into v_t from tickets where order_id = v_o and ticket_type_id = v_g limit 1;
  if check_in(v_t, 'retiro', 'c')->>'reason' <> 'no_es_retiro' then raise exception 'FALLÓ: entregó con la entrada'; end if;
  if (select count(*) from door_list_v5(v_ev) d join tickets k on k.id = d.ticket_id where k.order_id = v_o and d.place = 'retiro') <> 4
     or (select count(*) from door_list_v5(v_ev) d join tickets k on k.id = d.ticket_id where k.order_id = v_o and d.place = 'estacionamiento') <> 1
     or (select count(*) from door_list_v4(v_ev) d join tickets k on k.id = d.ticket_id where k.order_id = v_o) <> 2 then raise exception 'FALLÓ: listas por lugar'; end if;
  v_x := qr_scans_summary(v_ev);
  if not v_x->'adicionales' @> '[{"nombre":"T prenda Remera","vendidos":1,"usados":1},{"nombre":"T auto","clase":"estacionamiento","vendidos":1,"usados":0}]' then raise exception 'FALLÓ: resumen %', v_x->'adicionales'; end if;
  if (select private.mail_pass(id)->>'extra' from tickets where order_id = v_o and ticket_type_id = v_auto) <> 'estacionamiento' then raise exception 'FALLÓ: el mail no sabe qué es'; end if;

  -- Lo que ve el público: su máximo suelto (10) más lo que piden las entradas que lo llevan (10), nunca el stock real (48).
  if (select x->>'available_units' from jsonb_array_elements(catalog_batches(v_ev)) x where x->>'ticket_type_id' = v_vaso::text) <> '20' then raise exception 'FALLÓ: tope visible del vaso'; end if;

  -- Por persona y con cargo: grupo de 5 = 5 prendas, aunque el máximo suelto sea 1. Cupo: 8 de cada una.
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_grp, 'quantity', 1, 'choices', jsonb_build_array(
      jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 5)))), v_buyer);
  if (select total from orders where id = v_o) <> 70000 then raise exception 'FALLÓ: 50.000 + 5 × 4.000, dio %', (select total from orders where id = v_o); end if;
  v_e := pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_grp, 'quantity', 1, 'choices', jsonb_build_array(
      jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 5)))), v_buyer));
  if v_e not like '22023 Quedan 2 de T prenda Remera%' then raise exception 'FALLÓ: vendió más remeras que el cupo (%)', v_e; end if;
  perform confirm_payment(v_o, null, false);
  if (select reserved from batches where ticket_type_id = v_rem) <> 0 then raise exception 'FALLÓ: al vencer no devolvió el cupo'; end if;

  -- El mismo adicional incluido y suelto en una compra: dos renglones, cada uno con su precio.
  update ticket_types set sellable = true, max_per_order = 3 where id = v_rem;
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 1, 'choices', jsonb_build_array(
      jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 1))), jsonb_build_object('ticket_type_id', v_rem, 'quantity', 2)), v_buyer);
  if (select total from orders where id = v_o) <> 18000 or (select count(*) from order_items where order_id = v_o and ticket_type_id = v_rem) <> 2 then raise exception 'FALLÓ: incluido + suelto'; end if;
  if (select sum(chosen) from order_items where order_id = v_o and ticket_type_id = v_rem) <> 1 then raise exception 'FALLÓ: una elegida y dos sueltas'; end if;
  perform confirm_payment(v_o, null, false);
  -- Pago tardío con el cupo justo: 1 incluida + 2 sueltas no entran en 2 lugares. Queda anulada y para devolver, no un error.
  update batches set quota = sold + reserved + 2 where ticket_type_id = v_rem;
  v_e := confirm_mp_payment(v_o, 'T023-B', 'approved', 18000, 'ARS');
  if v_e <> 'sin_cupo' or (select status from orders where id = v_o) <> 'anulada'
     or not exists (select 1 from audit_log where entity_id = v_o::text and action = 'pago.sin_cupo') then raise exception 'FALLÓ: el pago tardío sin cupo no quedó para devolver (%, %)', v_e, (select status from orders where id = v_o); end if;
  update batches set quota = 20 where ticket_type_id = v_rem;

  -- Lo elegido con una entrada, aunque se pague, no gasta el máximo suelto (3).
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_grp, 'quantity', 1, 'choices', jsonb_build_array(
      jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 5))), jsonb_build_object('ticket_type_id', v_rem, 'quantity', 1)), v_buyer);
  if (select quantity || '/' || chosen from order_items where order_id = v_o and ticket_type_id = v_rem) <> '6/5' then raise exception 'FALLÓ: elegidas y sueltas'; end if;
  -- Un renglón negativo no puede restar de lo que hay que llevar.
  v_e := pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_grp, 'quantity', 1, 'choices', jsonb_build_array(
      jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_rem, 'quantity', 5))), jsonb_build_object('ticket_type_id', v_rem, 'quantity', -4)), v_buyer));
  if v_e is distinct from '22023 Cantidad inválida.' then raise exception 'FALLÓ: aceptó una cantidad negativa (%)', v_e; end if;
  -- Oculto: tampoco se puede elegir con una entrada.
  update ticket_types set active = false where id = v_pan;
  v_e := pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 1, 'choices', jsonb_build_array(
      jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_pan, 'quantity', 1)))), v_buyer));
  if v_e not like 'MC111%' then raise exception 'FALLÓ: eligió algo oculto (%)', v_e; end if;
  update ticket_types set active = true where id = v_pan;
  -- Con seña vencida, la remera ya entregada no vuelve al cupo.
  perform confirm_mp_payment(v_o, 'T023-C', 'approved', (select total from orders where id = v_o), 'ARS');
  select sold into v_n from batches where ticket_type_id = v_rem;
  if not (check_in((select id from tickets where order_id = v_o and ticket_type_id = v_rem limit 1), 'Retiro', 'c')->>'ok')::boolean then raise exception 'FALLÓ: no entregó'; end if;
  update orders set contract_total = total + 1000, balance_due_at = now() - interval '1 minute' where id = v_o;
  perform expire_reservations();
  if (select status from orders where id = v_o) <> 'expirada' or (select sold from batches where ticket_type_id = v_rem) <> v_n - 5 then raise exception 'FALLÓ: devolvió al cupo algo entregado'; end if;

  -- En efectivo no se vende una entrada que pide elegir.
  v_e := pg_temp.falla(format('select cash_sale(p_event => %L, p_ticket_type => %L, p_quantity => 1, p_buyer => %L)', v_ev, v_g, v_buyer));
  if v_e not like '22023%lleva una elección%' then raise exception 'FALLÓ: efectivo sin elegir (%)', v_e; end if;
  update ticket_types set sellable = false where id = v_rem;
  v_e := pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_rem, 'quantity', 1)), v_buyer));
  if v_e not like '22023%' then raise exception 'FALLÓ: vendió suelto algo que solo viene con la entrada (%)', v_e; end if;

  -- El adicional que alguien tiene que elegir no se archiva ni se borra; el que no, sí.
  v_e := pg_temp.falla(format('update ticket_types set archived_at = now() where id = %L', v_pan));
  if v_e not like '22023%se elige con%' then raise exception 'FALLÓ: archivó una opción en uso (%)', v_e; end if;
  v_e := pg_temp.falla(format('update ticket_types set extra_kind = %L where id = %L', 'bus', v_auto));
  if v_e not like '22023%' then raise exception 'FALLÓ: cambió de clase con ventas (%)', v_e; end if;

  -- Links de reserva: con cargo no se arma; incluido se elige al pagar.
  insert into event_roles(user_id, event_id, role) values (v_u, v_ev, 'rrpp') on conflict (user_id, event_id, role) do update set active = true;
  insert into promoters(user_id, event_id, code, slug, can_sell) values (v_u, v_ev, 'PROMO023', 'promo023', true) on conflict (user_id, event_id) do update set can_sell = true;
  v_e := pg_temp.falla(format('select create_sales_link(%L, %L, %L)', v_ev, v_u, jsonb_build_array(jsonb_build_object('ticketTypeId', v_grp, 'quantity', 1))));
  if v_e not like 'MC112%' then raise exception 'FALLÓ: link con adicional pago (%)', v_e; end if;
  v_link := create_sales_link(v_ev, v_u, jsonb_build_array(jsonb_build_object('ticketTypeId', v_g, 'quantity', 1)));
  v_e := pg_temp.falla(format('select create_sales_link_order_for(%L, %L, %L)', v_u, v_link, v_buyer));
  if v_e not like 'MC111%' then raise exception 'FALLÓ: el link compró sin elegir (%)', v_e; end if;
  v_o := create_sales_link_order_for(v_u, v_link, v_buyer, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 99, 'choices', jsonb_build_array(jsonb_build_object('rule', 'prenda', 'ticket_type_id', v_pan, 'quantity', 1)))));
  if (select quantity from order_items where order_id = v_o and ticket_type_id = v_g) <> 1 or (select total from orders where id = v_o) <> 10000 then raise exception 'FALLÓ: la cantidad la manda el link'; end if;

  -- Copiar la fecha: las elecciones apuntan a los adicionales de la fecha nueva.
  v_ev2 := owner_create_event(v_ev, jsonb_build_object('name', 'T copia', 'starts_at', now() + interval '60 days'), '{}'::jsonb);
  select choices into v_x from ticket_types where event_id = v_ev2 and name = 'T con prenda';
  if jsonb_array_length(v_x) <> 2 or exists (select 1 from jsonb_array_elements(v_x) r, jsonb_array_elements_text(r->'options') o
       where not exists (select 1 from ticket_types t where t.id::text = o and t.event_id = v_ev2 and t.sector = 'extra')) then raise exception 'FALLÓ: la copia apunta a la fecha vieja: %', v_x; end if;
  select id into v_foreign from ticket_types where event_id = v_ev2 and name = 'T vaso';
  v_e := pg_temp.falla(format('update ticket_types set choices = %L where id = %L', jsonb_build_array(jsonb_build_object('id', 'a', 'title', 'Vaso', 'pick', 1, 'options', jsonb_build_array(v_foreign))), v_g));
  if v_e not like '22023%' then raise exception 'FALLÓ: opción de otra fecha (%)', v_e; end if;

  -- Lugar guardado y cargado en otra fecha: también se remapea.
  v_t := owner_save_venue(v_ev, 'T lugar 023');
  v_ev2 := owner_create_event(v_ev, jsonb_build_object('name', 'T vacía', 'starts_at', now() + interval '70 days'), '{"entradas":false}'::jsonb);
  perform owner_apply_venue(v_ev2, v_t);
  select count(*) into v_n from ticket_types e, jsonb_array_elements(e.choices) r, jsonb_array_elements_text(r->'options') o
    join ticket_types t on t.id::text = o where e.event_id = v_ev2 and t.event_id = v_ev2;
  if v_n <> 5 then raise exception 'FALLÓ: el lugar cargó % opciones de 5', v_n; end if;
end $$;
do $$ begin
  if has_function_privilege('anon', 'public.door_list_v5(uuid)', 'execute') or not has_function_privilege('authenticated', 'public.door_list_v5(uuid)', 'execute')
    or has_function_privilege('authenticated', 'public.create_sales_link_order_for(uuid, uuid, jsonb, jsonb)', 'execute') or has_function_privilege('anon', 'public.create_sales_link_order_for(uuid, uuid, jsonb, jsonb)', 'execute')
    or has_function_privilege('authenticated', 'private.choice_lines(uuid, jsonb)', 'execute') or has_function_privilege('authenticated', 'public.create_order_for(uuid, uuid, jsonb, jsonb, text, text)', 'execute')
    then raise exception 'FALLÓ: permisos'; end if;
end $$;
rollback;
\echo 'OK: adicionales'
\ir _viejas_cerrar.sql
