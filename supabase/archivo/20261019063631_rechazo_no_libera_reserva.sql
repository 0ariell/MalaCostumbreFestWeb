-- APLICADA en Supabase (versión 20261019063631).
-- Un pago rechazado en Mercado Pago es un intento: la persona puede reintentar con otra tarjeta en el mismo checkout.
-- Antes el rechazo liberaba el cupo al instante y, si el reintento se aprobaba con el evento casi agotado, se le devolvía la plata.
-- Ahora la reserva sigue hasta su vencimiento normal (o hasta que la persona cancele).
do $d$
declare v text; a text;
begin
  v := replace(pg_get_functiondef('public.confirm_mp_payment(uuid,text,text,numeric,text)'::regprocedure), chr(13), '');
  a := '    if v_o.status = ''pendiente'' then perform confirm_payment(p_order, null, false); end if;' || E'\n' || '    return ''rechazado'';';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'confirm_mp_payment cambió: no se aplica'; end if;
  execute replace(v, a, '    return ''rechazado'';');
end $d$;
