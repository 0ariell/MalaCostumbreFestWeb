-- APLICADA en Supabase (versión 20261018195125).
-- Pagar a una pública: ahora pasa por una función que (1) solo deja a los dueños, (2) no deja pagar más de lo que se le debe
-- y (3) deja el pago en el historial de auditoría. Antes era un INSERT directo sin tope ni registro.
create or replace function public.owner_pay_promoter(p_event uuid, p_promoter uuid, p_amount integer, p_note text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_owed int; v_id uuid;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar pagos.' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'El monto tiene que ser mayor a 0.' using errcode = '22023'; end if;
  select coalesce((x->>'owed')::int, 0) into v_owed
    from jsonb_array_elements(public.promoter_board(p_event)->'rows') x where x->>'promoter_id' = p_promoter::text;
  if v_owed is null then raise exception 'Esa pública no figura en la liquidación.' using errcode = '22023'; end if;
  if p_amount > v_owed then raise exception 'Se le debe % y estás registrando %: no se puede pagar de más.', v_owed, p_amount using errcode = '22023'; end if;
  insert into public.promoter_payouts(event_id, promoter_id, amount, note) values (p_event, p_promoter, p_amount, nullif(btrim(coalesce(p_note, '')), '')) returning id into v_id;
  perform private.audit(p_event, 'liquidacion.pago', 'promoter_payouts', v_id::text, jsonb_build_object('pública', p_promoter, 'monto', p_amount, 'debía', v_owed));
  return v_id;
end $$;
revoke all on function public.owner_pay_promoter(uuid, uuid, integer, text) from public, anon;
grant execute on function public.owner_pay_promoter(uuid, uuid, integer, text) to authenticated;
-- Ya no se inserta directo en la tabla: todo pago pasa por la función de arriba.
revoke insert on public.promoter_payouts from anon, authenticated;
