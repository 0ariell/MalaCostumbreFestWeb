-- APLICADA en Supabase (versión 20261019062846).
-- Cada venta de barra guarda el precio al que se cobró cada producto, y "Lo más vendido" suma con ese precio: antes usaba
-- el precio de la carta de hoy, así que cambiar un precio a mitad de la noche movía los números de lo ya vendido.
-- Las ventas viejas (sin precio guardado) siguen usando el precio de la carta.
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.bar_charge_v2(uuid,uuid,jsonb,text,text,uuid,uuid,timestamp with time zone)'::regprocedure), chr(13), '');
  a := 'values (p_event, p_station, p_items, v_total,';
  b := 'values (p_event, p_station, (select jsonb_agg(i || jsonb_build_object(''unit_price'', p.price)) from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>''product_id'')::uuid), v_total,';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'bar_charge_v2 cambió: no se aplica'; end if;
  execute replace(v, a, b);

  v := replace(pg_get_functiondef('public.bar_summary(uuid)'::regprocedure), chr(13), '');
  a := 'sum((i->>''quantity'')::int * p.price)';
  b := 'sum((i->>''quantity'')::int * coalesce((i->>''unit_price'')::int, p.price))';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'bar_summary cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
