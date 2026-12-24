\set ON_ERROR_STOP on
\echo 'Nunca vender, regalar ni prometer algo que no hay (decisión 024)'
begin;
create function pg_temp.falla(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FALLÓ: %', m; end if; end $$;
do $$
declare v_u uuid; v_ev uuid; v_buyer jsonb; v_slug text; v_g uuid; v_grp uuid; v_vip uuid; v_vaso uuid; v_rem uuid; v_pan uuid; v_noche uuid; v_bg uuid; v_bv uuid; v_bvaso uuid;
  v_goal uuid; v_goal2 uuid; v_o uuid; v_o2 uuid; v_e text; v_tk text[]; v_l uuid; v_r jsonb; v_i int; v_ben uuid; v_t uuid;
begin
  select r.user_id, r.event_id into v_u, v_ev from event_roles r where r.role = 'owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_u::text, true);
  update profiles set dni = '12345678' where id = v_u;
  update promoter_goals set active = false where event_id = v_ev;
  update events set status = 'en_venta', is_sandbox = false, starts_at = now() + interval '30 days', ends_at = null, capacity = 100000,
    settings = (settings - 'web_hidden' - 'site_gate_until') || '{"goal_basis":"pagadas","sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = v_ev;
  insert into event_roles(user_id, event_id, role) values (v_u, v_ev, 'rrpp') on conflict (user_id, event_id, role) do update set active = true;
  insert into promoters(user_id, event_id, code, slug, can_sell, cash_limit) values (v_u, v_ev, 'PROMO024', 'promo024', true, 1000000)
    on conflict (user_id, event_id) do update set can_sell = true, cash_limit = 1000000;
  select slug into v_slug from promoters where user_id = v_u and event_id = v_ev;
  v_buyer := '{"name":"Prueba Lugares","dni":"12345678","email":"prueba@example.test"}'::jsonb;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector) values (v_ev, 'L general', 'general', '', 1, 0, 50, 'comun') returning id into v_g;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector) values (v_ev, 'L grupo', 'general', '', 5, 0, 50, 'comun') returning id into v_grp;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, vip, commission_pct) values (v_ev, 'L vip', 'vip', '', 1, 0, 50, 'vip', true, 0) returning id into v_vip;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector) values (v_ev, 'L temprano', 'general', '', 1, 0, 50, 'comun') returning id into v_noche;
  insert into batches(ticket_type_id, name, price, quota, sort_order, held) values (v_g, 'L', 1000, 5, 1, 4) returning id into v_bg;
  perform pg_temp.ok((select held = 0 from batches where id = v_bg), 'una tanda nueva nace sin lugares guardados');
  insert into batches(ticket_type_id, name, price, quota, sort_order) values (v_grp, 'L', 5000, 20, 1), (v_noche, 'L', 1000, 50, 1);
  insert into batches(ticket_type_id, name, price, quota, sort_order) values (v_vip, 'L', 3000, 20, 1) returning id into v_bv;
  v_vaso := (create_extra_with_batch(v_ev, 'retiro', 'L vaso', 50, 500, 10))[1];
  select id into v_bvaso from batches where ticket_type_id = v_vaso;
  update ticket_types set choices = jsonb_build_array(jsonb_build_object('id', 'vaso', 'title', 'Tu vaso', 'pick', 1, 'included', true, 'options', jsonb_build_array(v_vaso))) where id = v_vip;

  -- ── Premios: el lugar se guarda al ganarlo ──
  insert into promoter_goals(event_id, min_count, reward, reward_ticket_type_id, reward_quantity) values (v_ev, 2, 0, v_g, 1) returning id into v_goal;
  insert into promoter_goals(event_id, min_count, reward, reward_ticket_type_id, reward_quantity) values (v_ev, 4, 0, v_g, 1) returning id into v_goal2;
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_grp, 'quantity', 1)), v_buyer, v_slug);
  perform confirm_mp_payment(v_o, 'T024-A', 'approved', 5000, 'ARS');
  set constraints all immediate;
  perform pg_temp.ok((select reserved = 1 and held = 1 from batches where id = v_bg), 'ganado el premio, su lugar queda guardado');
  perform pg_temp.ok((select x->'held_goals' = jsonb_build_array(v_goal) from jsonb_array_elements(promoter_board(v_ev)->'rows') x where (x->>'me')::boolean), 'la pública ve que su lugar está guardado');
  v_e := pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 5)), v_buyer));
  perform pg_temp.ok(v_e like '22023 Quedan 4 de L general%', 'la venta no se lleva el lugar del premio: ' || coalesce(v_e, 'compró'));
  v_o2 := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 4)), v_buyer);
  perform confirm_mp_payment(v_o2, 'T024-B', 'approved', 4000, 'ARS');
  perform pg_temp.ok((select (x->>'maxUnits')::int = 0 from jsonb_array_elements(event_sale_offer(v_ev)) x where x->>'typeId' = v_g::text), 'la web la da por agotada');
  -- Devuelta la venta, el premio se cae y el lugar vuelve a la venta.
  set constraints all deferred;
  perform void_order(v_o, true, 'prueba');
  set constraints all immediate;
  perform pg_temp.ok((select reserved = 0 and held = 0 and sold = 4 from batches where id = v_bg), 'devuelta la venta, el lugar se suelta');
  -- La vuelve a ganar y, con todo agotado, igual la canjea.
  set constraints all deferred;
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_grp, 'quantity', 1)), v_buyer, v_slug);
  perform confirm_mp_payment(v_o, 'T024-C', 'approved', 5000, 'ARS');
  set constraints all immediate;
  v_o2 := claim_goal_reward(v_goal);
  perform pg_temp.ok((select sold = 5 and reserved = 0 and held = 0 from batches where id = v_bg) and (select count(*) = 1 from tickets where order_id = v_o2), 'el premio usa su lugar guardado');
  perform private.sync_goal_holds(v_ev);
  perform pg_temp.ok((select held = 0 from batches where id = v_bg), 'un premio canjeado no guarda otro lugar');
  -- Segundo premio con la entrada agotada: queda anotado, avisa y toma el primer lugar que aparece.
  set constraints all deferred;
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_grp, 'quantity', 1)), v_buyer, v_slug);
  perform confirm_mp_payment(v_o, 'T024-D', 'approved', 5000, 'ARS');
  set constraints all immediate;
  perform pg_temp.ok((select status = 'pagada' from orders where id = v_o), 'que no haya lugar para el premio no frena el pago');
  perform pg_temp.ok(exists (select 1 from private.health_problems() h where h.key = 'premio_sin_lugar:' || v_ev), 'avisa que hay un premio sin lugar');
  update batches set quota = 7 where id = v_bg;
  perform expire_reservations();
  perform pg_temp.ok((select held = 1 from batches where id = v_bg) and not exists (select 1 from private.health_problems() h where h.key = 'premio_sin_lugar:' || v_ev), 'con cupo nuevo, el premio pendiente va primero');
  update promoter_goals set active = false where id = v_goal2;
  perform pg_temp.ok((select held = 0 from batches where id = v_bg), 'objetivo pausado: suelta el lugar');
  update event_roles set active = false where user_id = v_u and event_id = v_ev and role = 'rrpp';
  update promoter_goals set active = true where id = v_goal2;
  perform pg_temp.ok((select held = 0 from batches where id = v_bg), 'una pública dada de baja no guarda lugares');
  update event_roles set active = true where user_id = v_u and event_id = v_ev and role = 'rrpp';
  update promoter_goals set active = false where id = v_goal2;

  -- ── Regalos: cada link guarda su lugar y todo lo que lleva la entrada ──
  v_e := pg_temp.falla(format('select create_benefit_v2(%L, %L, %L, 50, p_ticket_type => %L)', v_ev, 'Demasiados', 'entrada', v_g));
  perform pg_temp.ok(v_e like '22023 Hay lugar para 2 de los 50 links.%', 'no se crean más regalos que lugares: ' || coalesce(v_e, 'los creó'));
  perform pg_temp.ok((select reserved = 0 and held = 0 from batches where id = v_bg) and not exists (select 1 from benefits where title = 'Demasiados'), 'rechazado: no queda nada tomado');
  v_tk := create_benefit_v2(v_ev, 'VIP con vaso', 'entrada', 3, p_ticket_type => v_vip, p_quantity => 2);
  perform pg_temp.ok((select held = 6 from batches where id = v_bv) and (select held = 6 and reserved = 6 from batches where id = v_bvaso), 'guarda la entrada y el vaso');
  perform pg_temp.ok(benefit_preview(v_tk[1])->>'includes' = '2 × L vaso', 'el link dice lo que trae');
  v_l := claim_benefit(v_tk[1]);
  v_r := redeem_benefit(v_l);
  v_o := (v_r->>'order_id')::uuid;
  perform pg_temp.ok((select count(*) filter (where ticket_type_id = v_vip) = 2 and count(*) filter (where ticket_type_id = v_vaso) = 2 from tickets where order_id = v_o), 'el regalo entrega 2 VIP y 2 vasos');
  perform pg_temp.ok((select total = 0 from orders where id = v_o) and (select sold = 2 and held = 4 and reserved = 4 from batches where id = v_bvaso), 'a $0 y descontando el vaso');
  perform pg_temp.ok((redeem_benefit(v_l)->>'repetido')::boolean and (select sold = 2 from batches where id = v_bvaso), 'canjear dos veces no entrega dos veces');
  select l.id, l.benefit_id into v_t, v_ben from benefit_links l where l.token = v_tk[2];
  perform revoke_benefit_link(v_t);
  perform pg_temp.ok((select held = 2 and reserved = 2 from batches where id = v_bvaso) and (select held = 2 from batches where id = v_bv), 'anular un link suelta sus lugares');
  update benefits set claim_until = now() - interval '1 minute' where id = v_ben;
  perform expire_reservations();
  perform pg_temp.ok((select held = 0 and reserved = 0 from batches where id = v_bvaso), 'vencido el plazo, los que nadie reclamó se sueltan');
  v_tk := create_benefit_v2(v_ev, 'Para borrar', 'entrada', 2, p_ticket_type => v_vip);
  perform owner_delete_benefit((select benefit_id from benefit_links where token = v_tk[1]));
  perform pg_temp.ok((select held = 0 and reserved = 0 from batches where id = v_bvaso) and (select held = 0 from batches where id = v_bv), 'borrar el regalo suelta todo');
  -- El vaso se comparte: 8 VIP y 5 sueltos no entran en 8.
  v_e := pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_vip, 'quantity', 6), jsonb_build_object('ticket_type_id', v_vaso, 'quantity', 5)), v_buyer));
  perform pg_temp.ok(v_e like '22023%L vaso%', 'el stock compartido es uno: ' || coalesce(v_e, 'compró'));
  -- Con algo a elegir no se regala ni es premio: nadie podría elegir por la persona.
  v_rem := (create_extra_with_batch(v_ev, 'retiro', 'L remera', 5, 500, 10))[1]; v_pan := (create_extra_with_batch(v_ev, 'retiro', 'L pantalón', 5, 500, 10))[1];
  update ticket_types set choices = jsonb_build_array(jsonb_build_object('id', 'prenda', 'title', 'Tu prenda', 'pick', 1, 'included', true, 'options', jsonb_build_array(v_rem, v_pan))) where id = v_noche;
  perform pg_temp.ok(pg_temp.falla(format('select create_benefit_v2(%L, %L, %L, 1, p_ticket_type => %L)', v_ev, 'Elegir', 'entrada', v_noche)) like '22023%lleva una elección%', 'no se regala lo que pide elegir');
  perform pg_temp.ok(pg_temp.falla(format('insert into promoter_goals(event_id, min_count, reward, reward_ticket_type_id) values (%L, 9, 0, %L)', v_ev, v_noche)) like '22023%lleva una elección%', 'ni se pone de premio');
  perform pg_temp.ok(pg_temp.falla(format('select cash_sale(%L, %L, 1, %L)', v_ev, v_noche, v_buyer)) like '22023%lleva una elección%', 'ni se vende en efectivo');
  -- Al copiar una fecha, un objetivo así se copia pausado en vez de frenar la fecha nueva.
  perform set_config('mc.copiando_fecha', '1', true);
  insert into promoter_goals(event_id, min_count, reward, reward_ticket_type_id) values (v_ev, 9, 0, v_noche);
  perform set_config('mc.copiando_fecha', '', true);
  perform pg_temp.ok((select not active from promoter_goals where event_id = v_ev and min_count = 9), 'copiado, queda pausado');
  delete from promoter_goals where event_id = v_ev and min_count = 9;
  update ticket_types set choices = '[]'::jsonb where id = v_noche;

  -- ── Si se pierde la anotación de un premio, el repaso de cada minuto la recupera ──
  update promoter_goals set active = true where id = v_goal2;
  delete from private.place_holds where goal_id = v_goal2;
  perform pg_temp.ok((select held = 0 from batches where id = v_bg), 'sin anotación no hay lugar');
  perform expire_reservations();
  perform pg_temp.ok((select held = 1 from batches where id = v_bg), 'el repaso lo vuelve a guardar');
  update promoter_goals set active = false where id = v_goal2;
  -- Una cuenta borrada suelta el regalo que no canjeó.
  v_tk := create_benefit_v2(v_ev, 'De alguien que se fue', 'entrada', 1, p_ticket_type => v_vip);
  update benefit_links set claimed_by = private.ensure_deleted_account(), claimed_at = now() where token = v_tk[1];
  perform expire_reservations();
  perform pg_temp.ok((select held = 0 from batches where id = v_bv), 'cuenta borrada: su lugar vuelve');

  -- ── Efectivo: descuenta y entrega lo que lleva ──
  v_o := cash_sale(v_ev, v_vip, 2, v_buyer);
  perform pg_temp.ok((select total = 6000 from orders where id = v_o) and (select sold = 4 from batches where id = v_bvaso) and (select count(*) = 4 from tickets where order_id = v_o), 'efectivo: 2 VIP con sus 2 vasos, al precio del VIP');
  update batches set quota = 5 where id = v_bvaso;
  perform pg_temp.ok(pg_temp.falla(format('select cash_sale(%L, %L, 2, %L)', v_ev, v_vip, v_buyer)) like '22023 No alcanza el stock de L vaso%', 'efectivo: sin vasos no se vende');
  update batches set quota = 10 where id = v_bvaso;

  -- ── Aforo ──
  select coalesce(sum((b.sold + b.reserved) * t.people_per_unit), 0) into v_i from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_ev and t.sector <> 'extra';
  perform pg_temp.ok(pg_temp.falla(format('update events set capacity = %s where id = %L', v_i - 1, v_ev)) like '22023 El aforo no puede ser menor a ' || v_i || '%', 'el aforo no baja de lo vendido');
  update events set capacity = v_i where id = v_ev;
  update events set capacity = 100000 where id = v_ev;
  perform pg_temp.ok(pg_temp.falla(format('update events set settings = jsonb_set(settings, %L, %L) where id = %L', '{sector_capacity,vip}', '1', v_ev)) like '22023 Los lugares del VIP no pueden ser menos de%', 'el tope del VIP tampoco');
  update events set settings = jsonb_set(settings, '{sector_capacity,vip}', '90000') where id = v_ev;

  -- ── Contracargo con un vaso ya entregado ──
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_vaso, 'quantity', 3)), v_buyer);
  perform confirm_mp_payment(v_o, 'T024-V', 'approved', 1500, 'ARS');
  select sold into v_i from batches where id = v_bvaso;
  select id into v_t from tickets where order_id = v_o limit 1;
  perform pg_temp.ok((check_in(v_t, 'Retiro', 'c')->>'ok')::boolean, 'se entrega un vaso');
  update tickets set status = 'valida' where order_id = v_o and status = 'usada' and id <> (select id from tickets where order_id = v_o and status = 'usada' limit 1);
  perform confirm_mp_payment(v_o, 'T024-V', 'charged_back', 1500, 'ARS');
  perform pg_temp.ok((select status = 'reembolsada' from orders where id = v_o)
    and (select b.sold = v_i - 3 + (select count(*) from tickets where order_id = v_o and status = 'usada') from batches b where b.id = v_bvaso)
    and exists (select 1 from tickets where order_id = v_o and status = 'usada'), 'desconocido el pago, el vaso entregado no vuelve al stock');

  -- ── Hora límite: "hasta las HH:MM" ──
  update events set starts_at = now() - interval '3 hours' where id = v_ev;
  v_e := to_char((now() + interval '1 hour') at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI');
  update batches set entry_until = v_e where ticket_type_id = v_noche;
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_noche, 'quantity', 1)), v_buyer);
  v_tk := create_benefit_v2(v_ev, 'Temprano', 'entrada', 1, p_ticket_type => v_noche);
  v_l := claim_benefit(v_tk[1]);
  v_e := to_char((now() - interval '1 hour') at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI');
  update batches set entry_until = v_e where ticket_type_id = v_noche;
  perform pg_temp.ok(pg_temp.falla(format('select create_order_for(%L, %L, %L, %L)', v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_noche, 'quantity', 1)), v_buyer)) like '22023 L temprano está agotada%', 'pasada la hora no se vende');
  perform pg_temp.ok((select (x->>'maxUnits')::int = 0 from jsonb_array_elements(event_sale_offer(v_ev)) x where x->>'typeId' = v_noche::text), 'la web no la ofrece');
  perform pg_temp.ok(pg_temp.falla(format('select cash_sale(%L, %L, 1, %L)', v_ev, v_noche, v_buyer)) like '22023%', 'ni en efectivo');
  perform pg_temp.ok(pg_temp.falla(format('select redeem_benefit(%L)', v_l)) like 'MC114%', 'ni se canjea un regalo que ya no entra');
  -- Con otra tanda sin límite, el mismo regalo pasa a esa; y uno nuevo va directo a la que no tiene hora.
  insert into batches(ticket_type_id, name, price, quota, sort_order) values (v_noche, 'L tarde', 2000, 5, 2) returning id into v_t;
  v_o := (redeem_benefit(v_l)->>'order_id')::uuid;
  perform pg_temp.ok((select sold = 1 and held = 0 and reserved = 0 from batches where id = v_t) and (select held = 0 from batches where ticket_type_id = v_noche and id <> v_t)
    and (select count(*) = 1 from tickets where order_id = v_o), 'pasada la hora, el regalo usa la tanda que sigue abierta');
  update batches set entry_until = null where ticket_type_id = v_noche;
  update batches set entry_until = to_char((now() + interval '1 hour') at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI') where ticket_type_id = v_noche and id <> v_t;
  v_tk := create_benefit_v2(v_ev, 'Sin hora', 'entrada', 1, p_ticket_type => v_noche);
  perform pg_temp.ok((select held = 1 from batches where id = v_t), 'guarda primero en la tanda sin hora límite');

  -- Un premio que había quedado en una tanda con hora se muda solo cuando esa tanda cierra.
  update batches set entry_until = v_e where id = v_t;
  insert into promoter_goals(event_id, min_count, reward, reward_ticket_type_id) values (v_ev, 1, 0, v_noche) returning id into v_goal;
  perform pg_temp.ok((select batch_id <> v_t from private.place_holds where goal_id = v_goal), 'el premio toma la única tanda abierta');
  update batches set entry_until = case when id = v_t then null else v_e end where ticket_type_id = v_noche;
  perform private.sync_goal_holds(v_ev);
  perform pg_temp.ok((select batch_id = v_t from private.place_holds where goal_id = v_goal), 'cerrada su tanda, el premio pasa a la otra');

  -- ── Terminada la fiesta ──
  v_tk := create_benefit_v2(v_ev, 'Tarde', 'entrada', 2, p_ticket_type => v_g);
  v_l := claim_benefit(v_tk[1]);
  update events set starts_at = now() - interval '3 days' where id = v_ev;
  perform pg_temp.ok(pg_temp.falla(format('select redeem_benefit(%L)', v_l)) like 'MC113%', 'terminada, no se canjea');
  perform pg_temp.ok(pg_temp.falla(format('select claim_benefit(%L)', v_tk[2])) like 'MC113%' and benefit_preview(v_tk[2])->>'state' = 'terminado', 'ni se reclama');
  perform pg_temp.ok(pg_temp.falla(format('select create_benefit_v2(%L, %L, %L, 1, p_ticket_type => %L)', v_ev, 'Otro', 'entrada', v_g)) like '22023 La fiesta ya terminó%', 'ni se crea');
  perform expire_reservations();
  perform pg_temp.ok(not exists (select 1 from private.place_holds where event_id = v_ev) and not exists (select 1 from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_ev and b.held > 0), 'terminada, no queda nada guardado');
end $$;

-- Nadie de afuera ve ni toca los lugares guardados.
select pg_temp.ok(not has_table_privilege('authenticated', 'private.place_holds', 'select') and not has_table_privilege('anon', 'private.place_holds', 'select'), 'tabla cerrada');
select pg_temp.ok(not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute'), 'cerrada: ' || p.proname)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private'
   and p.proname in ('hold_places', 'sync_goal_holds', 'create_benefit_core', 'return_places', 'bundle_lines', 'held_extras', 'reward_points', 'guard_capacity', 'event_over', 'entry_open');
rollback;
\echo 'OK: lugares guardados'
