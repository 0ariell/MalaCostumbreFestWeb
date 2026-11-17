-- APLICADA en Supabase (versión 20261117002229).
-- Pagarle a una pública en consumo de barra (pedido del dueño, 17/11/2026).
--
-- Un pago en consumo cuenta igual que uno en plata: descuenta de lo que se le debe, tiene el mismo tope y queda en la
-- auditoría. Además crea un beneficio de saldo para la barra, ya reclamado a nombre de la pública: le aparece en
-- "Mis beneficios" y al canjearlo se carga en el QR de su entrada (lo hace redeem_benefit, que ya existe).
-- No cambia nada de los pagos en plata.

alter table public.promoter_payouts
  add column method text not null default 'plata' check (method in ('plata', 'consumo')),
  add column benefit_id uuid references public.benefits(id);
comment on column public.promoter_payouts.method is 'plata = transferencia o efectivo; consumo = saldo de barra (benefit_id).';

create function public.owner_pay_promoter_credit(p_event uuid, p_promoter uuid, p_amount integer, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_owed int; v_id uuid; v_benefit uuid; v_link uuid; v_token text; v_name text;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar pagos.' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'El monto tiene que ser mayor a 0.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('rrpp:payout:' || p_event::text || ':' || p_promoter::text, 0));
  select coalesce((x->>'owed')::int, 0) into v_owed
    from jsonb_array_elements(public.promoter_board(p_event)->'rows') x where x->>'promoter_id' = p_promoter::text;
  if v_owed is null then raise exception 'Esa pública no figura en la liquidación.' using errcode = '22023'; end if;
  if p_amount > v_owed then raise exception 'Se le debe % y estás registrando %: no se puede pagar de más.', v_owed, p_amount using errcode = '22023'; end if;
  select coalesce(nullif(btrim(name), ''), 'Pública') into v_name from profiles where id = p_promoter;

  insert into benefits (event_id, title, kind, quantity, amount, note)
  values (p_event, 'Pago en consumo · ' || coalesce(v_name, 'Pública'), 'saldo', 1, p_amount, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_benefit;
  insert into benefit_links (benefit_id, event_id, claimed_by, claimed_at)
  values (v_benefit, p_event, p_promoter, now()) returning id, token into v_link, v_token;

  insert into promoter_payouts (event_id, promoter_id, amount, note, method, benefit_id)
  values (p_event, p_promoter, p_amount, nullif(btrim(coalesce(p_note, '')), ''), 'consumo', v_benefit) returning id into v_id;
  perform private.audit(p_event, 'liquidacion.pago_consumo', 'promoter_payouts', v_id::text,
    jsonb_build_object('pública', p_promoter, 'monto', p_amount, 'debía', v_owed, 'beneficio', v_benefit));
  return jsonb_build_object('payout_id', v_id, 'benefit_id', v_benefit, 'link_id', v_link, 'token', v_token);
end $$;
revoke all on function public.owner_pay_promoter_credit(uuid, uuid, integer, text) from public, anon;
grant execute on function public.owner_pay_promoter_credit(uuid, uuid, integer, text) to authenticated;
