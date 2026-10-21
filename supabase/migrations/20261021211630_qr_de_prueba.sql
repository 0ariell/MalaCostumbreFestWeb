-- APLICADA en Supabase (versión 20261021211630).
-- QR de la fiesta de prueba, uno por uno, para probar el escáner de la puerta y la barra desde otro celular.
-- Solo dueños y solo en la fiesta de prueba: la clave de firma de la fiesta real nunca sale.
create function public.sandbox_qr_list(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) or not private.is_sandbox(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', t.id, 'clave', private.qr_key(s.secret), 'nombre', t.holder_name, 'dni', t.holder_dni,
        'tipo', tt.name, 'clase', tt.kind, 'estado', t.status, 'entro', t.used_at,
        'personas', (select count(*) from tickets g where coalesce(g.pass_id, g.id) = t.id),
        'adentro', (select count(*) from tickets g where coalesce(g.pass_id, g.id) = t.id and g.status = 'usada'),
        'saldo', w.balance,
        'bloqueado', exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni))
      order by o.created_at, t.id)
      from tickets t
      join ticket_secrets s on s.ticket_id = t.id
      join ticket_types tt on tt.id = t.ticket_type_id
      join orders o on o.id = t.order_id
      left join wallets w on w.id = t.wallet_id
     where t.event_id = p_event and coalesce(t.pass_id, t.id) = t.id), '[]'::jsonb);
end $$;
revoke all on function public.sandbox_qr_list(uuid) from public, anon;
grant execute on function public.sandbox_qr_list(uuid) to authenticated;
