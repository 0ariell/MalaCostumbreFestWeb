-- La reparación de tildes rotas devuelve el texto original y no toca otras funciones.
begin;
do $$
declare v_def text; v_garbled text; v_before text; v_after text; v_other_before text; v_other_after text; n int;
begin
  select prosrc into v_before from pg_proc where oid = 'public.void_order(uuid,boolean,text)'::regprocedure;
  select prosrc into v_other_before from pg_proc where oid = 'public.report_transfer(uuid)'::regprocedure;
  if v_before !~ 'dueño' then raise exception 'FALLÓ (preparación): void_order ya no tiene la palabra dueño'; end if;
  -- se rompe a propósito, como quedó en producción: UTF-8 leído como Windows-1252
  v_def := pg_get_functiondef('public.void_order(uuid,boolean,text)'::regprocedure);
  v_garbled := v_def;
  foreach v_after in array array['ó','á','é','í','ñ','·','×'] loop
    v_garbled := replace(v_garbled, v_after, convert_from(convert_to(v_after, 'UTF8'), 'WIN1252'));
  end loop;
  execute v_garbled;
  if (select prosrc from pg_proc where oid = 'public.void_order(uuid,boolean,text)'::regprocedure) !~ 'dueÃ±o' then raise exception 'FALLÓ (preparación): no se rompió el texto'; end if;
  n := private.arreglar_tildes_en_funciones();
  if n < 1 then raise exception 'FALLÓ: no reparó ninguna función'; end if;
  select prosrc into v_after from pg_proc where oid = 'public.void_order(uuid,boolean,text)'::regprocedure;
  if v_after is distinct from v_before then raise exception 'FALLÓ: la función reparada no es igual a la original'; end if;
  select prosrc into v_other_after from pg_proc where oid = 'public.report_transfer(uuid)'::regprocedure;
  if v_other_after is distinct from v_other_before then raise exception 'FALLÓ: tocó otra función'; end if;
  if private.arreglar_tildes_en_funciones() <> 0 then raise exception 'FALLÓ: una segunda pasada cambió algo'; end if;
end $$;
rollback;
\echo 'OK: reparación de tildes en funciones'
