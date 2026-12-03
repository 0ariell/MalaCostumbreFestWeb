-- Plan de escalado F2.6 (segunda parte): códigos de error estables en la barra (docs/errores.md).
--   · MC301: "Hay un producto que no está en la carta" (bar_charge, bar_charge_v2; antes 22023). La app de barra saca
--     esa venta de la cola en vez de reintentarla: ahora lo decide por el código.
--   · 'Sin permiso' sin código en las funciones de la barra (las usa solo la app de barra, que trata igual cualquier
--     error): pasa a 42501, el código estándar de permiso.
-- Solo cambia el código del error; los mensajes y lo demás queda igual.
-- Volver atrás: el reemplazo inverso (MC301 → 22023; sacar "using errcode = '42501'" de 'Sin permiso' en las bar_*).
do $d$
declare f record; v text; w text; n int := 0;
begin
  for f in select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public' and (p.proname like 'bar\_%' or p.proname in ('set_bar_lead', 'set_bar_stock_tracking')) loop
    v := replace(pg_get_functiondef(f.oid), chr(13), '');
    w := replace(v, 'raise exception ''Hay un producto que no está en la carta'' using errcode = ''22023'';',
                    'raise exception ''Hay un producto que no está en la carta'' using errcode = ''MC301'';');
    w := replace(w, 'raise exception ''Sin permiso'';', 'raise exception ''Sin permiso'' using errcode = ''42501'';');
    if w <> v then execute w; n := n + 1; end if;
  end loop;
  if n = 0 then raise exception 'No se cambió ninguna función de barra: revisar'; end if;
end $d$;
