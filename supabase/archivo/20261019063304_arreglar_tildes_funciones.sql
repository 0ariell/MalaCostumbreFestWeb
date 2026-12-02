-- APLICADA en Supabase (versión 20261019063304).
-- Varias funciones se cargaron en producción con las tildes rotas ("dueÃ±o", "no saliÃ³", "estÃ¡"): se veían así en los avisos del panel
-- (Operación) y en algunos mensajes de error. Esta función repara cualquier función de public/private que tenga ese daño, token por token
-- (ó á é í ñ · ×), sin tocar nada más del código, y se corre una vez ahora. Si no hay nada roto, no hace nada.
create or replace function private.arreglar_tildes_en_funciones() returns int
language plpgsql set search_path = public, extensions as $f$
declare r record; v text; fixed text; tok text; n int := 0;
begin
  for r in select p.oid::regprocedure as sig
             from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname in ('public', 'private') and p.prokind = 'f' and p.proname <> 'arreglar_tildes_en_funciones'
              and p.prosrc ~ '[ÃÂ][^[:ascii:]]' loop
    v := pg_get_functiondef(r.sig);
    fixed := v;
    for tok in select distinct (regexp_matches(v, '([ÃÂ][^[:ascii:]])', 'g'))[1] loop
      begin
        fixed := replace(fixed, tok, convert_from(convert_to(tok, 'WIN1252'), 'UTF8'));
      exception when others then null;   -- no es una tilde rota: se deja como está
      end;
    end loop;
    if fixed <> v then execute fixed; n := n + 1; end if;
  end loop;
  return n;
end $f$;
revoke all on function private.arreglar_tildes_en_funciones() from public, anon, authenticated;
select private.arreglar_tildes_en_funciones();
