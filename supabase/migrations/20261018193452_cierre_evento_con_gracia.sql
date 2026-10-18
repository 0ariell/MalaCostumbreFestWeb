-- APLICADA en Supabase (versión 20261018193452).
-- Finalizar el evento ya no corta de golpe a puerta y barra: sus celulares tienen 12 h para subir los ingresos y las
-- ventas que quedaron en cola sin señal. Públicas y organizadores se retiran en el momento, como antes.
-- Y una vez finalizado, la venta no se puede reabrir ni pausar.
do $d$
declare v text; a text; b text;
begin
  -- 1) Cierre: solo públicas y organizadores se retiran de inmediato.
  v := replace(pg_get_functiondef('public.owner_close_event(uuid,text)'::regprocedure), chr(13), '');
  a := 'role in (''organizador'',''rrpp'',''puerta'',''barra'');';
  b := 'role in (''organizador'',''rrpp'');';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'owner_close_event cambió: no se aplica'; end if;
  execute replace(v, a, b);

  -- 2) El cron que ya corre cada minuto retira puerta y barra 12 h después de finalizar.
  v := replace(pg_get_functiondef('public.expire_reservations()'::regprocedure), chr(13), '');
  a := '  update events set status=''en_venta''';
  b := E'  update event_roles r set active = false\n'
    || E'   where r.active and r.role in (''puerta'',''barra'')\n'
    || E'     and exists (select 1 from events e where e.id = r.event_id and e.status = ''finalizado'')\n'
    || E'     and exists (select 1 from audit_log a where a.event_id = r.event_id and a.action = ''evento.finalizado'' and a.at < now() - interval ''12 hours'');\n'
    || a;
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'expire_reservations cambió: no se aplica'; end if;
  execute replace(v, a, b);

  -- 3) Un evento finalizado no vuelve a venta.
  v := replace(pg_get_functiondef('public.set_sale_status(uuid,text,timestamp with time zone)'::regprocedure), chr(13), '');
  a := '  if p_status = ''en_venta'' then';
  b := E'  if (select status::text from events where id = p_event) = ''finalizado'' then raise exception ''El evento ya esta finalizado: no se puede reabrir la venta.'' using errcode = ''22023''; end if;\n' || a;
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'set_sale_status cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
