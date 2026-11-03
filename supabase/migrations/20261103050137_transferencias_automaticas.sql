-- APLICADA en Supabase (versión 20261103050137).
-- Transferencias que se confirman solas.
-- Cuando alguien transfiere desde su cuenta de Mercado Pago, Mercado Pago informa el CUIL de quien manda (y su mail).
-- Si el DNI que está adentro de ese CUIL (o el mail) y el monto coinciden con una compra por transferencia que
-- espera pago, la compra se confirma sola: se emiten las entradas y sale el mail con el QR, igual que si la
-- confirmara un dueño. Desde un banco Mercado Pago no informa quién manda: esas siguen a mano, con una sugerencia.
-- No cambia precios ni montos. Sin borrados.

-- DNI que está adentro de un CUIL/CUIT (11 números: 2 de tipo + 8 de DNI + 1 verificador).
create function private.dni_of_cuil(p_cuil text) returns text
language sql immutable as $$
  select case when regexp_replace(coalesce(p_cuil, ''), '\D', '', 'g') ~ '^\d{11}$'
    then ltrim(substring(regexp_replace(p_cuil, '\D', '', 'g') from 3 for 8), '0') end
$$;

-- Una transferencia que ENTRA a la cuenta, mandada por otra persona desde Mercado Pago (no un movimiento propio).
create function private.incoming_transfer_from(p mp_payments) returns jsonb
language sql immutable as $$
  select case when p.operation_type = 'money_transfer' and p.status = 'approved'
              and p.detail ? 'collector_id' and coalesce(p.detail->>'collector_id', '') <> ''
              and coalesce(p.detail#>>'{payer,id}', '') <> coalesce(p.detail->>'collector_id', '')
    then jsonb_build_object(
      'dni', private.dni_of_cuil(p.detail#>>'{payer,identification,number}'),
      'email', lower(nullif(btrim(coalesce(p.detail#>>'{payer,email}', p.payer_email, '')), '')))
  end
$$;

-- Busca, para cada transferencia nueva de Mercado Pago, la compra pendiente del mismo DNI (o mail) y monto,
-- hecha antes de transferir. Si la encuentra, la confirma. Devuelve cuántas confirmó.
create function private.auto_confirm_transfers(p_event uuid) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare p mp_payments; v_who jsonb; v_o orders; v_r text; n int := 0;
begin
  for p in select * from mp_payments m
    where m.event_id = p_event and m.operation_type = 'money_transfer' and m.status = 'approved' and m.ignored_at is null
      and coalesce(m.date_approved, m.date_created) > now() - interval '3 days'
      and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
    order by coalesce(m.date_approved, m.date_created)
  loop
    v_who := private.incoming_transfer_from(p);
    continue when v_who is null or (v_who->>'dni' is null and v_who->>'email' is null);
    select o.* into v_o from orders o
     where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pendiente'
       and o.total = round(p.amount)
       and o.created_at <= coalesce(p.date_approved, p.date_created) + interval '5 minutes'
       and ((v_who->>'dni' is not null and ltrim(regexp_replace(coalesce(o.buyer_dni, ''), '\D', '', 'g'), '0') = v_who->>'dni')
         or (v_who->>'email' is not null and lower(btrim(coalesce(o.buyer_email, ''))) = v_who->>'email'))
     order by o.created_at
     limit 1
     for update skip locked;
    continue when not found;
    v_r := confirm_mp_payment(v_o.id, 'TR-' || v_o.short_code, 'approved', v_o.total, 'ARS');
    insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
      values ('orden', v_o.id, p_event, 'conciliada', p.id, 'auto', 'Transferencia confirmada sola por DNI y monto.', now(), now())
      on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto',
        note = excluded.note, checked_at = now(), matched_at = now();
    insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (p_event, null, 'transferencia.confirmada_sola', 'orders', v_o.id::text,
        jsonb_build_object('resultado', v_r, 'total', v_o.total, 'pago_mp', p.id, 'por', case when v_who->>'dni' is not null then 'dni' else 'mail' end));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.auto_confirm_transfers(uuid) from public, anon, authenticated;
revoke all on function private.dni_of_cuil(text) from public, anon, authenticated;
revoke all on function private.incoming_transfer_from(mp_payments) from public, anon, authenticated;

-- La conciliación (cada pocos minutos) primero confirma las transferencias que puede y después cruza todo como siempre.
create or replace function public.recon_finish(p_event uuid, p_source text, p_ok boolean, p_fetched integer, p_since timestamp with time zone, p_message text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v jsonb := '{"conciliadas":0,"errores":0}'::jsonb; v_auto int := 0;
begin
  if p_ok then
    begin v_auto := private.auto_confirm_transfers(p_event);
    exception when others then v_auto := 0; -- Si algo falla, la conciliación sigue igual que antes.
    end;
    v := private.reconcile_event(p_event, p_since);
  end if;
  insert into recon_runs (event_id, source, window_start, ok, fetched, matched, errors, message)
    values (p_event, case when p_source = 'manual' then 'manual' else 'auto' end, p_since, p_ok, coalesce(p_fetched, 0),
      (v->>'conciliadas')::int + v_auto, (v->>'errores')::int, left(p_message, 300));
  return v || jsonb_build_object('transferencias_solas', v_auto);
end $function$;

-- Para el panel: cada compra por transferencia que espera pago, con la transferencia que más probablemente
-- le corresponde (mismo monto, llegada después de la compra, la más cercana en hora) y quién la mandó si se sabe.
create function public.transfer_suggestions(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('order_id', o.id, 'pago', s.id, 'monto', round(s.amount), 'hora', coalesce(s.date_approved, s.date_created),
             'origen', case when s.operation_type = 'money_transfer' then 'mercado_pago' else 'banco' end,
             'dni', private.dni_of_cuil(s.detail#>>'{payer,identification,number}'),
             'mismo_dni', private.dni_of_cuil(s.detail#>>'{payer,identification,number}') = ltrim(regexp_replace(coalesce(o.buyer_dni, ''), '\D', '', 'g'), '0')))
      from orders o
      cross join lateral (
        select m.* from mp_payments m
         where m.event_id = p_event and m.status = 'approved' and m.ignored_at is null
           and m.operation_type in ('money_transfer', 'account_fund') and round(m.amount) = o.total
           and coalesce(m.date_approved, m.date_created) >= o.created_at - interval '5 minutes'
           and (m.operation_type = 'account_fund' or private.incoming_transfer_from(m) is not null)
           and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
         order by abs(extract(epoch from coalesce(m.date_approved, m.date_created) - coalesce(o.transfer_reported_at, o.created_at)))
         limit 1) s
     where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pendiente'
  ), '[]'::jsonb);
end $$;
revoke all on function public.transfer_suggestions(uuid) from public, anon;
grant execute on function public.transfer_suggestions(uuid) to authenticated;

-- La conciliación corre cada 2 minutos (antes cada 10): así el QR de una transferencia llega en pocos minutos.
do $$ begin
  if to_regclass('cron.job') is not null then
    execute $c$select cron.alter_job(jobid, schedule := '*/2 * * * *') from cron.job where jobname = 'conciliar-mp'$c$;
  end if;
end $$;
