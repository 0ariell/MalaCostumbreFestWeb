-- APLICADA en Supabase (versión 20261019060414).
-- "Ya transferí" cuenta una sola vez: el primer aviso fija las 48 h. Antes, cada toque las reiniciaba y quien reservaba
-- por transferencia podía retener el cupo (una mesa, por ejemplo) sin pagar, para siempre.
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.report_transfer(uuid)'::regprocedure), chr(13), '');
  a := 'set transfer_reported_at = now()';
  b := 'set transfer_reported_at = coalesce(transfer_reported_at, now())';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'report_transfer cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
