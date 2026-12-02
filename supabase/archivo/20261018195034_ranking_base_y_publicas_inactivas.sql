-- APLICADA en Supabase (versión 20261018195034).
-- 1) "Faltan N para el próximo objetivo" usa la misma base que se liquida (pagadas o ingresadas).
-- 2) Una pública desactivada (por ejemplo al finalizar el evento) sigue figurando mientras tenga ventas o pagos:
--    antes desaparecía del tablero y su deuda dejaba de sumarse en "Falta pagarles".
do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('public.promoter_board(uuid)'::regprocedure), chr(13), '');
  a := 'g.min_count > b.entries';
  b := 'g.min_count > case when v_basis = ''ingresadas'' then b.checked_in else b.entries end';
  if (length(v) - length(replace(v, a, ''))) <> 2 * length(a) then raise exception 'promoter_board cambió (base): no se aplica'; end if;
  v := replace(v, a, b);
  a := 'where r.event_id = p_event and r.role = ''rrpp'' and r.active';
  b := 'where r.event_id = p_event and r.role = ''rrpp'' and (r.active or exists (select 1 from tickets tk where tk.event_id = p_event and tk.promoter_id = r.user_id) or exists (select 1 from promoter_payouts po where po.event_id = p_event and po.promoter_id = r.user_id))';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'promoter_board cambió (prom): no se aplica'; end if;
  execute replace(v, a, b);
end $d$;
