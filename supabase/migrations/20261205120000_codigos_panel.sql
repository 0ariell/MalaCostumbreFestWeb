-- Códigos de error estables, parte 3 (plan de escalado F2.6, docs/errores.md): panel y caja.
--   · receive_cash, reconcile_cash (rendiciones de efectivo) y private.web_guard (editor de la web): "sin permiso"
--     pasa de error genérico (HTTP 400) a 42501 (HTTP 403). El texto no cambia.
--   · "Tiene que quedar al menos un dueño con acceso." (trg_keep_one_owner y trg_keep_one_owner_on_delete): de 23514
--     (el mismo código que los límites de cupo y precio, que la web distinguía leyendo "dueño") a MC401.
-- Solo cambia el código del error, no cuándo salta. Volver atrás: correr esta migración cambiando cada reemplazo al
-- revés (`using errcode = '42501'` → nada; 'MC401' → '23514'), o las funciones como en 00000000000000_baseline.sql
-- (trg_keep_one_owner como en 20261205100000_borrar_fecha_con_ventas.sql).
do $d$
declare
  r record; v text; w text;
begin
  for r in select * from (values
      ('public.receive_cash(uuid,uuid,integer)', $a$raise exception 'Sin permiso';$a$, $b$raise exception 'Sin permiso' using errcode = '42501';$b$),
      ('public.reconcile_cash(uuid)', $a$raise exception 'Sin permiso';$a$, $b$raise exception 'Sin permiso' using errcode = '42501';$b$),
      ('private.web_guard(text)', $a$raise exception 'Solo un dueño puede editar la web.';$a$, $b$raise exception 'Solo un dueño puede editar la web.' using errcode = '42501';$b$),
      ('private.trg_keep_one_owner()', $a$using errcode = '23514';$a$, $b$using errcode = 'MC401';$b$),
      ('private.trg_keep_one_owner_on_delete()', $a$using errcode = '23514';$a$, $b$using errcode = 'MC401';$b$)
    ) as t(fn, old, new)
  loop
    v := replace(pg_get_functiondef(r.fn::regprocedure), chr(13), '');
    w := replace(v, r.old, r.new);
    if w = v then raise exception '%: no se encontró el texto a cambiar', r.fn; end if;
    execute w;
  end loop;
end $d$;
