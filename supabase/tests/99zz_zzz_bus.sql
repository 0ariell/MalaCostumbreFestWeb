\set ON_ERROR_STOP on
\echo 'Bus: el pasaje no es una entrada (decisión 022)'
begin;
do $$
declare v_u uuid; v_ev uuid; v_buyer jsonb; v_slug text; v_g uuid; v_bus uuid; v_bb uuid; v_o uuid; v_r jsonb; v_pass uuid; v_ent uuid; v_x jsonb; v_code text; v_n int;
begin
  select r.user_id, r.event_id into v_u, v_ev from event_roles r where r.role = 'owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_u::text, true);
  insert into event_roles(user_id, event_id, role) values (v_u, v_ev, 'rrpp') on conflict (user_id, event_id, role) do update set active = true;
  insert into promoters(user_id, event_id, code, slug, can_sell) values (v_u, v_ev, 'PROMO022', 'promo022', true) on conflict (user_id, event_id) do update set can_sell = true;
  select slug into v_slug from promoters where user_id = v_u and event_id = v_ev;
  -- Las tandas que ya trae la base de prueba no molestan: el aforo queda justo para 1 persona más.
  select coalesce(sum((b.sold + b.reserved) * t.people_per_unit), 0) into v_n from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_ev;
  update events set status = 'en_venta', is_sandbox = false, starts_at = now() + interval '30 days', ends_at = null, capacity = v_n + 1,
    settings = (settings - 'web_hidden' - 'site_gate_until') || '{"goal_basis":"pagadas"}'::jsonb || '{"sector_capacity":{}}'::jsonb where id = v_ev;
  v_buyer := '{"name":"Prueba Bus","dni":"12345678","email":"prueba@example.test"}'::jsonb;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector) values (v_ev, 'T general', 'general', '', 1, 0, 10, 'comun') returning id into v_g;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, extra_kind) values (v_ev, 'T bus', 'general', '', 1, 0, 10, 'extra', 'bus') returning id into v_bus;
  -- Sin ventas sí se puede corregir el sector, en los dos sentidos.
  update ticket_types set sector = 'comun' where id = v_bus; update ticket_types set sector = 'extra', extra_kind = 'bus' where id = v_bus;
  -- Un voucher que pasa a bus pierde sello, consumo, comisión y seña.
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, vip, commission_pct, allow_deposit) values (v_ev, 'T voucher', 'vip', '', 5, 5000, 10, 'vip', true, 10, true) returning id into v_o;
  update ticket_types set sector = 'extra', extra_kind = 'bus' where id = v_o;
  if not exists (select 1 from ticket_types where id = v_o and kind = 'general' and people_per_unit = 1 and not vip and bar_credit = 0 and commission_pct is null and not allow_deposit) then raise exception 'FALLÓ: el bus quedó con ajustes de voucher'; end if;
  -- Con un regalo pendiente no se convierte en entrada.
  insert into benefits(event_id, kind, title, ticket_type_id, quantity, created_by) values (v_ev, 'entrada', 'T pasaje', v_o, 1, v_u);
  v_code := null;
  begin update ticket_types set sector = 'comun' where id = v_o; exception when others then v_code := sqlstate; end;
  if v_code is distinct from '22023' then raise exception 'FALLÓ: un pasaje regalado se volvió entrada (%)', v_code; end if;
  -- Alta en un paso: nace como bus.
  v_o := (create_extra_with_batch(v_ev, 'bus', 'T bus alta', 10, 8000, 5))[1];
  if (select extra_kind from ticket_types where id = v_o) is distinct from 'bus' then raise exception 'FALLÓ: el bus nació como entrada'; end if;
  insert into batches(ticket_type_id, name, price, service_fee, quota, sort_order) values (v_g, 'T', 1000, 0, 100, 1);
  insert into batches(ticket_type_id, name, price, service_fee, quota, sort_order) values (v_bus, 'Bus', 8000, 0, 3, 1) returning id into v_bb;

  -- Entrada + 2 pasajes en la misma compra: el aforo tiene lugar para 1 sola persona y alcanza.
  v_o := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 1), jsonb_build_object('ticket_type_id', v_bus, 'quantity', 2)), v_buyer, v_slug, null);
  perform confirm_mp_payment(v_o, 'T022-A', 'approved', 17000, 'ARS');
  select id into v_pass from tickets where order_id = v_o and ticket_type_id = v_bus and pass_id = id;
  select id into v_ent from tickets where order_id = v_o and ticket_type_id = v_g;
  if v_pass is null or v_ent is null or (select count(*) from tickets where order_id = v_o) <> 3 then raise exception 'FALLÓ: 1 entrada y 2 pasajes con QR separados'; end if;

  -- Con la fiesta llena, el bus se sigue vendiendo hasta su propio cupo.
  select x into v_x from jsonb_array_elements(event_sale_offer(v_ev)) x where x->>'typeId' = v_g::text;
  if (v_x->>'maxUnits')::int <> 0 then raise exception 'FALLÓ: sin lugar para entradas: %', v_x; end if;
  select x into v_x from jsonb_array_elements(event_sale_offer(v_ev)) x where x->>'typeId' = v_bus::text;
  if (v_x->>'maxUnits')::int <> 1 then raise exception 'FALLÓ: queda 1 asiento: %', v_x; end if;
  v_code := null;
  begin perform create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_bus, 'quantity', 2)), v_buyer, null, null);
  exception when others then v_code := sqlstate; end;
  if v_code not in ('22023', '23514') or v_code is null then raise exception 'FALLÓ: vendió más asientos que el cupo (%)', v_code; end if;

  -- Premios y ranking: solo cuenta la entrada.
  select x into v_x from jsonb_array_elements(promoter_board(v_ev)->'rows') x where (x->>'me')::boolean;
  if (v_x->>'entries')::int <> 1 or (v_x->>'reward_points')::int <> 1 or (v_x->>'vip_units')::int <> 0 then raise exception 'FALLÓ: el bus sumó para la pública: %', v_x; end if;

  -- Puerta: el pasaje no entra ni solo ni como grupo; el bus no acepta entradas.
  v_r := check_in(v_pass, 'Puerta 1', 'cel');
  if (v_r->>'ok')::boolean or v_r->>'reason' <> 'es_bus' then raise exception 'FALLÓ: el pasaje pasó la puerta: %', v_r; end if;
  v_r := private.pass_enter(v_pass, null, 'Puerta 1', 'cel', false, now());
  if (v_r->>'ok')::boolean or v_r->>'reason' <> 'es_bus' then raise exception 'FALLÓ: el grupo del bus pasó la puerta: %', v_r; end if;
  v_r := private.pass_enter(v_pass, 2, null, 'cel', false, now());
  if (v_r->>'ok')::boolean then raise exception 'FALLÓ: sin nombre de puerta también es la puerta: %', v_r; end if;
  v_r := check_in(v_ent, ' bus ', 'cel');
  if (v_r->>'ok')::boolean or v_r->>'reason' <> 'no_es_bus' then raise exception 'FALLÓ: subió al bus con la entrada: %', v_r; end if;
  if exists (select 1 from tickets where order_id = v_o and status <> 'valida') then raise exception 'FALLÓ: un rechazo gastó el QR'; end if;
  v_r := private.pass_enter(v_pass, 2, 'Bus', 'cel', false, now());
  if not (v_r->>'ok')::boolean or (v_r->>'admitted')::int <> 2 then raise exception 'FALLÓ: no dejó subir: %', v_r; end if;
  v_r := private.pass_enter(v_pass, 1, 'Bus', 'cel', false, now());
  if v_r->>'reason' <> 'usada' then raise exception 'FALLÓ: el pasaje se usó dos veces: %', v_r; end if;
  if not (check_in(v_ent, 'Puerta 1', 'cel')->>'ok')::boolean then raise exception 'FALLÓ: la entrada tiene que pasar'; end if;

  -- Listas y resúmenes: adentro hay 1 persona, no 3.
  if (select count(*) from door_list_v4(v_ev) where bus) <> 2 then raise exception 'FALLÓ: la lista nueva marca los 2 pasajes'; end if;
  if (select count(*) from door_list_v4(v_ev) where not bus) <> (select count(*) from door_list_v3(v_ev)) then raise exception 'FALLÓ: v4 = v3 + pasajes'; end if;
  if exists (select 1 from door_list_v2(v_ev) where ticket_id = v_pass) or exists (select 1 from door_list_v3(v_ev) where ticket_id = v_pass) then raise exception 'FALLÓ: la lista vieja no trae pasajes'; end if;
  v_x := qr_scans_summary(v_ev);
  if not v_x->'adicionales' @> '[{"nombre":"T bus","clase":"bus","vendidos":2,"usados":2}]' or v_x->'por_tipo' @> '[{"nombre":"T bus"}]' then raise exception 'FALLÓ: resumen de escaneos: %', v_x; end if;
  if (owner_dashboard(v_ev)->>'inside')::int <> (select count(*) from tickets k join ticket_types t on t.id = k.ticket_type_id where k.event_id = v_ev and k.status = 'usada' and t.sector <> 'extra') then raise exception 'FALLÓ: adentro cuenta el bus'; end if;
  if not (private.mail_pass(v_pass) is null) then raise exception 'FALLÓ: un pasaje usado no se manda'; end if;

  if (select sum((x->>'cantidad')::int) from jsonb_array_elements(transactions_summary(v_ev, 'entradas')->'por_tipo') x where x->>'nombre' = 'T bus') <> 2 then raise exception 'FALLÓ: la plata del bus sí figura'; end if;
  -- Regalo de saldo: con solo el pasaje no hay dónde cargarlo (en la barra muestra su entrada).
  insert into benefits(event_id, kind, title, amount, quantity, created_by) values (v_ev, 'saldo', 'T saldo', 1000, 1, v_u) returning id into v_g;
  insert into benefit_links(benefit_id, event_id, token, claimed_by) values (v_g, v_ev, 'T022', v_u) returning id into v_g;
  update tickets set status = 'anulada' where event_id = v_ev and owner_id = v_u and id not in (select id from tickets where order_id = v_o and ticket_type_id = v_bus);
  update tickets set status = 'valida', used_at = null where order_id = v_o and ticket_type_id = v_bus;
  v_code := null;
  begin perform redeem_benefit(v_g); exception when others then v_code := sqlerrm; end;
  if v_code is null or v_code not like 'Primero necesitás una entrada%' then raise exception 'FALLÓ: saldo cargado en el pasaje (%)', v_code; end if;

  -- Seña vencida: haber subido al bus no la salva.
  update tickets set status = 'usada' where order_id = v_o and ticket_type_id = v_bus;
  update orders set contract_total = total + balance_paid + 5000, balance_due_at = now() - interval '1 hour' where id = v_o;
  perform expire_reservations();
  if (select status::text from orders where id = v_o) <> 'expirada' then raise exception 'FALLÓ: el bus evitó que venza la seña'; end if;

  -- Con ventas no se puede convertir en entrada.
  v_code := null;
  begin update ticket_types set sector = 'comun' where id = v_bus; exception when others then v_code := sqlstate; end;
  if v_code is distinct from '22023' then raise exception 'FALLÓ: un bus vendido se volvió entrada (%)', v_code; end if;
end $$;
do $$ begin
  if has_function_privilege('anon', 'public.create_extra_with_batch(uuid, text, text, integer, integer, integer, boolean, boolean, text, text[])', 'execute') then raise exception 'FALLÓ: un anónimo puede crear un bus'; end if;
  if has_function_privilege('anon', 'public.door_list_v4(uuid)', 'execute') or not has_function_privilege('authenticated', 'public.door_list_v4(uuid)', 'execute')
    or has_function_privilege('anon', 'private.wrong_place(uuid, text)', 'execute') then raise exception 'FALLÓ: permisos de la lista de puerta'; end if;
end $$;
rollback;
\echo 'OK: bus'
