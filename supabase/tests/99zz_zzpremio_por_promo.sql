\set ON_ERROR_STOP on
\echo 'Premios por promo: 2 generales, una Promo 2 o una Promo 5 valen 1 premio (22/12)'
begin;
do $$
declare v_u uuid; v_ev uuid; v_buyer jsonb; v_slug text; v_g uuid; v_p2 uuid; v_p5 uuid; v_vip uuid; v_goal uuid[]; v_id uuid;
  v_row jsonb; v_award uuid; v_code text; i int; v_free int; v_ent int;
begin
  select r.user_id, r.event_id into v_u, v_ev from event_roles r where r.role = 'owner' and r.active limit 1;
  perform set_config('request.jwt.claim.sub', v_u::text, true);
  update profiles set dni = '12345678' where id = v_u;
  insert into event_roles(user_id, event_id, role) values (v_u, v_ev, 'rrpp') on conflict (user_id, event_id, role) do update set active = true;
  insert into promoters(user_id, event_id, code, slug, can_sell) values (v_u, v_ev, 'PROMO021', 'promo021', true)
    on conflict (user_id, event_id) do update set can_sell = true;
  select slug into v_slug from promoters where user_id = v_u and event_id = v_ev;
  update events set status = 'en_venta', starts_at = now() + interval '30 days', ends_at = null, capacity = 100000,
    settings = settings || '{"goal_basis":"pagadas","goal_mode":"mayor","sector_capacity":{"comun":100000,"vip":100000}}'::jsonb where id = v_ev;
  update promoter_goals set active = false where event_id = v_ev;
  v_buyer := '{"name":"Prueba","dni":"12345678","email":"prueba@example.test"}'::jsonb;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable)
    values (v_ev, 'T general', 'general', '', 1, 0, 10, 'comun', true, true) returning id into v_g;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable)
    values (v_ev, 'T promo 2', 'general', '', 2, 0, 10, 'comun', true, true) returning id into v_p2;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable)
    values (v_ev, 'T promo 5', 'general', '', 5, 0, 10, 'comun', true, true) returning id into v_p5;
  insert into ticket_types(event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, vip, active, sellable)
    values (v_ev, 'T vip', 'vip', '', 1, 0, 10, 'vip', true, true, true) returning id into v_vip;
  insert into batches(ticket_type_id, name, price, service_fee, quota, sort_order)
    select x, 'T', 1000, 0, 100, 1 from unnest(array[v_g, v_p2, v_p5, v_vip]) x;
  for i in 1..4 loop
    insert into promoter_goals(event_id, min_count, reward, reward_ticket_type_id, reward_quantity) values (v_ev, i * 2, 0, v_g, 1) returning id into v_id;
    v_goal := v_goal || v_id;
  end loop;
  insert into promoter_goals(event_id, min_count, reward) values (v_ev, 5, 25000);
  select coalesce((x->>'reward_points')::int, -1), (x->>'entries')::int into v_free, v_ent
    from jsonb_array_elements(promoter_board(v_ev)->'rows') x where (x->>'me')::boolean;
  if v_free <> 0 or v_ent <> 0 then raise exception 'FALLÓ: el fixture ya tenía ventas (% %)', v_ent, v_free; end if;
  if (select (x->>'next_goal')::int from jsonb_array_elements(promoter_board(v_ev)->'rows') x where (x->>'me')::boolean) is distinct from 5 then
    raise exception 'FALLÓ: el próximo objetivo en plata es el de 5, no un premio de entrada'; end if;

  -- Una Promo 5: 5 entradas para la plata, 1 solo premio de entrada.
  v_id := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_p5, 'quantity', 1)), v_buyer, v_slug, null);
  perform confirm_mp_payment(v_id, 'T021-A', 'approved', 1000, 'ARS');
  select x into v_row from jsonb_array_elements(promoter_board(v_ev)->'rows') x where (x->>'me')::boolean;
  if (v_row->>'entries')::int <> v_ent + 5 or (v_row->>'reward_points')::int <> v_free + 2 then raise exception 'FALLÓ: Promo 5: %', v_row; end if;
  if (v_row->>'goal_reward')::int <> 25000 then raise exception 'FALLÓ: la plata cuenta personas y no la tapa un premio de entrada: %', v_row; end if;
  v_award := claim_goal_reward(v_goal[1]);
  if (select count(*) from tickets where order_id = v_award) <> 1 then raise exception 'FALLÓ: el premio es 1 General'; end if;
  if claim_goal_reward(v_goal[1]) <> v_award then raise exception 'FALLÓ: canjear dos veces no da otro premio'; end if;
  v_code := null;
  begin perform claim_goal_reward(v_goal[2]); exception when others then v_code := sqlstate; end;
  if v_code is distinct from 'MC109' then raise exception 'FALLÓ: con una Promo 5 no hay segundo premio (%)', v_code; end if;

  -- El premio canjeado y una VIP no suman; una Promo 2 da el segundo.
  v_id := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_vip, 'quantity', 2)), v_buyer, v_slug, null);
  perform confirm_mp_payment(v_id, 'T021-V', 'approved', 2000, 'ARS');
  select x into v_row from jsonb_array_elements(promoter_board(v_ev)->'rows') x where (x->>'me')::boolean;
  if (v_row->>'reward_points')::int <> 2 then raise exception 'FALLÓ: premio o VIP sumaron: %', v_row; end if;
  v_id := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_p2, 'quantity', 1)), v_buyer, v_slug, null);
  perform confirm_mp_payment(v_id, 'T021-B', 'approved', 1000, 'ARS');
  perform claim_goal_reward(v_goal[2]);

  -- 1 general no alcanza; con 2, el tercero.
  v_id := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 1)), v_buyer, v_slug, null);
  perform confirm_mp_payment(v_id, 'T021-C', 'approved', 1000, 'ARS');
  v_code := null;
  begin perform claim_goal_reward(v_goal[3]); exception when others then v_code := sqlstate; end;
  if v_code is distinct from 'MC109' then raise exception 'FALLÓ: 1 general sola dio premio (%)', v_code; end if;
  v_id := create_order_for(v_u, v_ev, jsonb_build_array(jsonb_build_object('ticket_type_id', v_g, 'quantity', 1)), v_buyer, v_slug, null);
  perform confirm_mp_payment(v_id, 'T021-D', 'approved', 1000, 'ARS');
  perform claim_goal_reward(v_goal[3]);

  -- Contando solo las que ingresaron: todavía no entró nadie.
  update events set settings = settings || '{"goal_basis":"ingresadas"}'::jsonb where id = v_ev;
  select x into v_row from jsonb_array_elements(promoter_board(v_ev)->'rows') x where (x->>'me')::boolean;
  if (v_row->>'reward_points')::int <> 0 then raise exception 'FALLÓ: ingresadas: %', v_row; end if;
  -- Entran 1 de la Promo 5, 1 de la Promo 2 y 1 general: 2 + 2 + 1.
  update tickets set status = 'usada' where id in (select distinct on (ticket_type_id) id from tickets
    where event_id = v_ev and promoter_id = v_u and ticket_type_id in (v_g, v_p2, v_p5) order by ticket_type_id, id);
  select x into v_row from jsonb_array_elements(promoter_board(v_ev)->'rows') x where (x->>'me')::boolean;
  if (v_row->>'reward_points')::int <> 5 or (v_row->>'checked_in')::int <> 3 then raise exception 'FALLÓ: ingresadas parciales: %', v_row; end if;
end $$;
rollback;
\echo 'OK: premios por promo'
