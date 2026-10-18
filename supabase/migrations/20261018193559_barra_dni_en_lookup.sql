-- APLICADA en Supabase (versión 20261018193559).
-- La barra ahora recibe el DNI del titular junto con el saldo, para poder pedirlo cuando el QR es el fijo del mail.
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.bar_lookup_v2(text)'::regprocedure), chr(13), '');
  a := 'return v || jsonb_build_object(''perks'', private.ticket_perks((v->>''ticket_id'')::uuid));';
  b := 'return v || jsonb_build_object(''perks'', private.ticket_perks((v->>''ticket_id'')::uuid), ''dni'', (select t.holder_dni from tickets t where t.id = (v->>''ticket_id'')::uuid));';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'bar_lookup_v2 cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
