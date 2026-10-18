-- APLICADA en Supabase (versión 20261018192842).
-- "Ya transferí" ya no retiene el lugar para siempre: a las 48 h del aviso, si el dueño no confirmó, la reserva vence
-- y el cupo se libera. Si después llega la plata, confirm_transfer reactiva la compra siempre que quede cupo.
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.expire_reservations()'::regprocedure), chr(13), '');
  a := 'and not(pay_method=''transferencia'' and transfer_reported_at is not null)';
  b := 'and not(pay_method=''transferencia'' and transfer_reported_at is not null and transfer_reported_at > now() - interval ''48 hours'')';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'expire_reservations cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
