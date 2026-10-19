-- APLICADA en Supabase (versión 20261019063757).
-- Al pasar UNA entrada de un grupo (no el grupo entero) a otra persona, se llevaba la billetera compartida del grupo
-- y podía gastar la consumición de los demás. Ahora la entrada pasa sin billetera (igual que cuando se reparte el grupo).
-- Las billeteras individuales (una por entrada) siguen acompañando a su entrada.
do $d$
declare v text; a text;
begin
  v := replace(pg_get_functiondef('public.transfer_ticket(uuid,text,text,text)'::regprocedure), chr(13), '');
  a := 'transfers = transfers + 1, pass_id = id';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'transfer_ticket cambió: no se aplica'; end if;
  execute replace(v, a, 'transfers = transfers + 1, pass_id = id,' || E'\n' || '       wallet_id = case when wallet_id is not null and exists (select 1 from tickets o where o.wallet_id = tickets.wallet_id and o.id <> tickets.id) then null else wallet_id end');
end $d$;
