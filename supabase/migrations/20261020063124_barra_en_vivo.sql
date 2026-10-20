-- APLICADA en Supabase (versión 20261020063124).
-- Barra en vivo: un celular que escanea y una compu que cobra, conectados al mismo tiempo.
--
-- Usa Supabase Realtime (websockets) con canales privados: cada caja abierta tiene su canal "bar:<id de la caja>".
-- Solo puede entrar quien trabaja en la barra (o un dueño) de ese evento, y solo mientras la caja esté abierta.
-- No se guarda nada: los mensajes van y vienen entre los equipos; las ventas se siguen registrando como siempre.

create function private.bar_live_ok(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_topic like 'bar:%' and exists (
    select 1 from bar_shifts s
     where s.id::text = substring(p_topic from 5) and s.closed_at is null
       and (private.has_role(s.event_id, 'barra') or private.is_owner(s.event_id))
  ), false)
$$;
revoke all on function private.bar_live_ok(text) from public, anon;
grant execute on function private.bar_live_ok(text) to authenticated;

-- Permisos del canal (solo si el proyecto tiene Realtime: la base de pruebas local no lo tiene).
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute $p$create policy bar_live_read on realtime.messages for select to authenticated
      using (realtime.messages.extension = 'broadcast' and private.bar_live_ok(realtime.topic()))$p$;
    execute $p$create policy bar_live_write on realtime.messages for insert to authenticated
      with check (realtime.messages.extension = 'broadcast' and private.bar_live_ok(realtime.topic()))$p$;
  end if;
end $$;
