-- APLICADA en Supabase (versión 20261019064257).
-- "Máximo por persona" es un solo número por entrada (ticket_types.max_per_order). Vale por compra y también sumando
-- todas las compras de la misma persona (mismo DNI o misma cuenta), pendientes o pagadas. Antes el tope por DNI
-- (batches.max_per_dni) solo se aplicaba a las tandas gratis; en las pagas no hacía nada. Los dueños y los links armados
-- por el equipo (señas) quedan afuera, igual que antes.
do $d$
declare v text; a text; b text;
begin
  -- Compra online
  v := replace(pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure), chr(13), '');
  a := 'if not v_owner and v_line.qty > v_type.max_per_order then raise exception ''Podés comprar hasta % de %.'', v_type.max_per_order, v_type.name using errcode = ''22023''; end if;';
  b := a || E'\n' ||
    '    if not v_owner and nullif(p_buyer->>''sales_link_token'', '''') is null and coalesce((' || E'\n' ||
    '         select sum(i.quantity) from order_items i join orders o on o.id = i.order_id' || E'\n' ||
    '          where i.ticket_type_id = v_type.id and o.status in (''pendiente'', ''pagada'')' || E'\n' ||
    '            and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + v_line.qty > v_type.max_per_order then' || E'\n' ||
    '      raise exception ''El máximo por persona de % es %, y ya tenés %.'', v_type.name, v_type.max_per_order, coalesce((' || E'\n' ||
    '         select sum(i.quantity) from order_items i join orders o on o.id = i.order_id' || E'\n' ||
    '          where i.ticket_type_id = v_type.id and o.status in (''pendiente'', ''pagada'')' || E'\n' ||
    '            and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) using errcode = ''22023'';' || E'\n' ||
    '    end if;';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'create_order_for (tope) cambió: no se aplica'; end if;
  v := replace(v, a, b);
  -- Las tandas gratis usan el mismo número del tipo en vez del suyo propio.
  a := 'coalesce(v_batch.max_per_dni, 1)';
  if (length(v) - length(replace(v, a, ''))) <> 2 * length(a) then raise exception 'create_order_for (gratis) cambió: no se aplica'; end if;
  execute replace(v, a, 'least(v_type.max_per_order, coalesce(v_batch.max_per_dni, v_type.max_per_order))');

  -- Venta en efectivo
  v := replace(pg_get_functiondef('public.cash_sale(uuid,uuid,integer,jsonb)'::regprocedure), chr(13), '');
  a := 'if p_quantity is null or p_quantity < 1 or p_quantity > v_type.max_per_order then raise exception ''Podés vender hasta % de %.'', v_type.max_per_order, v_type.name using errcode = ''22023''; end if;';
  b := a || E'\n' ||
    '  if not v_owner and coalesce((select sum(i.quantity) from order_items i join orders o on o.id = i.order_id' || E'\n' ||
    '      where i.ticket_type_id = p_ticket_type and o.status in (''pendiente'', ''pagada'') and o.buyer_dni = v_dni), 0) + p_quantity > v_type.max_per_order then' || E'\n' ||
    '    raise exception ''El máximo por persona de % es %: ese DNI ya tiene entradas.'', v_type.name, v_type.max_per_order using errcode = ''22023'';' || E'\n' ||
    '  end if;';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'cash_sale cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
