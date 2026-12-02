-- Plan de escalado F2.6 (primera parte): códigos de error estables (docs/errores.md). La web decide por el código,
-- no por el texto del mensaje (el texto se puede cambiar sin romper nada).
--   · Compra: MC101 = "el código de pública no está disponible o no vende" (create_order_for, antes 22023 y 42501).
--   · Puerta: check_in decía 'Sin permiso' sin código; ahora usa 42501 como el resto de la puerta.
-- Solo cambia el código del error; los mensajes y lo demás de las funciones queda igual.
-- Volver atrás: el mismo reemplazo al revés (MC101 → 22023 en "no está disponible", MC101 → 42501 en "deshabilitadas";
-- en check_in, sacar "using errcode = '42501'").
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.create_order_for(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure), chr(13), '');
  a := 'raise exception ''Este código de pública no está disponible. Podés continuar sin código.'' using errcode=''22023'';';
  b := 'raise exception ''Este código de pública no está disponible. Podés continuar sin código.'' using errcode=''MC101'';';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'create_order_for (no disponible) cambió: no se aplica'; end if;
  v := replace(v, a, b);
  a := 'raise exception ''Este código de pública tiene las ventas deshabilitadas. Podés continuar sin código.'' using errcode=''42501'';';
  b := 'raise exception ''Este código de pública tiene las ventas deshabilitadas. Podés continuar sin código.'' using errcode=''MC101'';';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'create_order_for (deshabilitadas) cambió: no se aplica'; end if;
  execute replace(v, a, b);

  v := replace(pg_get_functiondef('public.check_in(uuid,text,text,boolean,timestamp with time zone)'::regprocedure), chr(13), '');
  a := 'raise exception ''Sin permiso'';';
  b := 'raise exception ''Sin permiso'' using errcode = ''42501'';';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'check_in cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
