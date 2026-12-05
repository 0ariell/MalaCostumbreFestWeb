-- La conciliación como red de seguridad del webhook (plan de escalado F3.4).
--   · Ritmo: cada minuto la noche de la fiesta (desde 3 h antes hasta 2 h después del cierre), cada 10 min con
--     movimiento en los últimos 3 días, y cada 6 h si no hay movimiento (como antes). Antes: cada ~2 min.
--     Sigue cada 2 min mientras alguien espera (una compra reservada sin pagar, o una transferencia avisada: esas solo
--     las confirma la conciliación) o mientras el webhook falle (en las últimas 24 h hubo avisos con firma inválida o la
--     conciliación tuvo que recuperar pagos): así nadie espera hasta 10 min su entrada.
--   · Registra solo cuando encuentra algo: cada corrida actualiza su latido (private.recon_heartbeat: última corrida,
--     última buena, resultado), pero recon_runs guarda una fila solo si falló, dio errores, concilió algo nuevo,
--     recuperó un pago, confirmó una transferencia o la pidió un dueño. De ~720 filas por día a unas pocas.
--   · Alarma nueva "webhook_perdido": si la conciliación recuperó un pago aprobado que el aviso de Mercado Pago no
--     confirmó (señal de webhook roto), avisa al celular de los dueños (máximo una vez cada 6 h, como las demás).
--   · recon_status (pantalla Transacciones) y la alarma "La conciliación no corre" leen el latido.
-- Volver atrás: publicar conciliar-auto del commit anterior; drop function public.recon_finish(uuid, text, boolean,
--   integer, timestamptz, text, integer) y recrear la de 00000000000000_baseline.sql; recrear private.recon_tick,
--   private.recon_kick, private.tick y public.recon_status como en la línea base, y private.health_problems como en
--   20261202230000_alarma_conciliacion.sql; drop function private.recon_party_night(interval),
--   private.recon_someone_waiting(), private.webhook_failing();
--   drop table private.recon_heartbeat; alter table public.recon_runs drop
--   column recovered.

create table private.recon_heartbeat (
  event_id uuid primary key references public.events(id) on delete cascade,
  last_run_at timestamptz not null,
  last_ok_at timestamptz,
  ok boolean not null,
  source text not null,
  fetched integer not null default 0,
  matched integer not null default 0,
  errors integer not null default 0,
  message text
);
revoke all on private.recon_heartbeat from public, anon, authenticated;
-- Lo que había: la última corrida de cada fecha.
insert into private.recon_heartbeat (event_id, last_run_at, last_ok_at, ok, source, fetched, matched, errors, message)
select distinct on (r.event_id) r.event_id, r.started_at,
       (select max(x.started_at) from public.recon_runs x where x.event_id = r.event_id and x.ok),
       r.ok, r.source, r.fetched, r.matched, r.errors, r.message
  from public.recon_runs r order by r.event_id, r.started_at desc;

alter table public.recon_runs add column recovered integer not null default 0;

drop function public.recon_finish(uuid, text, boolean, integer, timestamptz, text);
create function public.recon_finish(p_event uuid, p_source text, p_ok boolean, p_fetched integer, p_since timestamptz,
  p_message text default null, p_recovered integer default 0) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v jsonb := '{"conciliadas":0,"errores":0}'::jsonb; v_auto int := 0; v_source text;
begin
  v_source := case when p_source = 'manual' then 'manual' else 'auto' end;
  if p_ok then
    begin v_auto := private.auto_confirm_transfers(p_event);
    exception when others then v_auto := 0; -- Si algo falla, la conciliación sigue igual que antes.
    end;
    v := private.reconcile_event(p_event, p_since);
  end if;
  -- El latido se actualiza siempre (lo leen la pantalla y la alarma "La conciliación no corre").
  insert into private.recon_heartbeat (event_id, last_run_at, last_ok_at, ok, source, fetched, matched, errors, message)
  values (p_event, now(), case when p_ok then now() end, p_ok, v_source, coalesce(p_fetched, 0),
          (v->>'conciliadas')::int + v_auto, (v->>'errores')::int, left(p_message, 300))
  on conflict (event_id) do update set last_run_at = excluded.last_run_at,
    last_ok_at = coalesce(excluded.last_ok_at, private.recon_heartbeat.last_ok_at), ok = excluded.ok, source = excluded.source,
    fetched = excluded.fetched, matched = excluded.matched, errors = excluded.errors, message = excluded.message;
  -- El historial, solo cuando encontró algo.
  if not p_ok or (v->>'errores')::int > 0 or (v->>'conciliadas')::int > 0 or v_auto > 0 or coalesce(p_recovered, 0) > 0
     or v_source = 'manual' then
    insert into recon_runs (event_id, source, window_start, ok, fetched, matched, errors, message, recovered)
      values (p_event, v_source, p_since, p_ok, coalesce(p_fetched, 0),
        (v->>'conciliadas')::int + v_auto, (v->>'errores')::int, left(p_message, 300), greatest(coalesce(p_recovered, 0), 0));
  end if;
  return v || jsonb_build_object('transferencias_solas', v_auto);
end $$;
revoke all on function public.recon_finish(uuid, text, boolean, integer, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.recon_finish(uuid, text, boolean, integer, timestamptz, text, integer) to service_role;

create or replace function public.recon_status(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((select jsonb_build_object(
    'ultima', jsonb_build_object('hora', h.last_run_at, 'ok', h.ok, 'fuente', h.source, 'traidos', h.fetched, 'conciliadas', h.matched,
                                 'errores', h.errors, 'mensaje', h.message),
    'ultima_ok', h.last_ok_at)
    from private.recon_heartbeat h where h.event_id = p_event)
    -- Sin ninguna corrida todavía: igual que antes (las dos en null).
    , jsonb_build_object('ultima', null, 'ultima_ok', null));
end $$;

-- ¿Es la noche de alguna fiesta (abierta, no cancelada)? Desde p_before antes del comienzo hasta 2 h después del cierre.
create function private.recon_party_night(p_before interval default interval '3 hours') returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events e
                  where not e.is_sandbox and e.status in ('en_venta', 'agotado', 'pausada')
                    and now() between e.starts_at - p_before
                                  and private.event_end(e.starts_at, e.ends_at) + interval '2 hours');
$$;
revoke all on function private.recon_party_night(interval) from public, anon, authenticated;

-- ¿Alguien está esperando que la conciliación confirme su compra?
create function private.recon_someone_waiting() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o
                  where o.status = 'pendiente'
                    and (o.reserved_until > now() or o.transfer_reported_at > now() - interval '1 day'));
$$;
revoke all on function private.recon_someone_waiting() from public, anon, authenticated;

-- ¿El webhook está fallando? En las últimas 24 h: avisos con firma inválida, o pagos que tuvo que recuperar la conciliación.
create function private.webhook_failing() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.webhook_events w where w.status = 'firma_invalida' and w.received_at > now() - interval '24 hours')
      or exists (select 1 from public.recon_runs r where r.recovered > 0 and r.started_at > now() - interval '24 hours');
$$;
revoke all on function private.webhook_failing() from public, anon, authenticated;

create or replace function private.recon_tick() returns void
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare v_last timestamptz := (select last_kick_at from private.recon_state where id = 1); v_every interval;
begin
  v_every := case
    when private.recon_party_night() then interval '1 minute'
    when exists (select 1 from orders where created_at > now() - interval '3 days')
      or exists (select 1 from bar_sales where at > now() - interval '3 days') then
      case when private.recon_someone_waiting() or private.webhook_failing() then interval '2 minutes' else interval '10 minutes' end
    else interval '6 hours' end;
  -- 10 s de margen: el reloj de la tarea de cada minuto no cae siempre en el mismo segundo.
  if v_last is null or v_last < now() - v_every + interval '10 seconds' then
    perform private.recon_kick();
  end if;
end $$;

do $$
declare v_def text; v_new text;
begin
  -- recon_kick: su propio freno pasa de 1 min a 50 s (si no, la noche correría cada 2 min por segundos de diferencia).
  v_def := replace(pg_get_functiondef('private.recon_kick()'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$last_kick_at < clock_timestamp() - interval '1 minute'$a$, $a$last_kick_at < clock_timestamp() - interval '50 seconds'$a$);
  if v_new = v_def then raise exception 'recon_kick: no se encontró el freno'; end if;
  -- Y guarda la hora en que empezó la tarea (now()), la misma con la que comparan tick y recon_tick.
  v_def := v_new;
  v_new := replace(v_def, $a$update private.recon_state set last_kick_at = clock_timestamp()$a$, $a$update private.recon_state set last_kick_at = now()$a$);
  if v_new = v_def then raise exception 'recon_kick: no se encontró la hora'; end if;
  execute v_new;
  -- tick: el ritmo lo decide recon_tick; acá solo se evita llamarla dos veces en el mismo minuto.
  v_def := replace(pg_get_functiondef('private.tick()'::regprocedure), chr(13), '');
  v_new := replace(v_def, $a$  -- Conciliación cada ~2 minutos según su última corrida real (no según el minuto del reloj, que podía saltear una vuelta).
  if coalesce((select last_kick_at from private.recon_state where id = 1) < now() - interval '90 seconds', true) then$a$,
    $a$  -- Conciliación: recon_tick decide el ritmo (1 min la noche de la fiesta, 10 min con movimiento o 2 min si el webhook
  -- falla, 6 h sin movimiento).
  if coalesce((select last_kick_at from private.recon_state where id = 1) < now() - interval '50 seconds', true) then$a$);
  if v_new = v_def then raise exception 'tick: no se encontró la conciliación'; end if;
  execute v_new;
end $$;

create or replace function private.health_problems() RETURNS TABLE(key text, event_id uuid, title text, body text, url text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
  with fiestas as (
    select e.id, e.status from events e where not e.is_sandbox
  )
  -- 1. Pagadas sin QR (la compra se cobró y no tiene entradas).
  select 'pagadas_sin_qr:' || o.event_id, o.event_id, '⚠️ Compras pagadas sin QR',
         count(*) || ' compra(s) cobradas hace más de 10 minutos no tienen entradas. Revisá Ventas.', '/panel/ventas'
    from orders o join fiestas f on f.id = o.event_id
   where o.status = 'pagada' and o.paid_at < now() - interval '10 minutes' and o.paid_at > now() - interval '7 days'
     and not exists (select 1 from tickets t where t.order_id = o.id)
   group by o.event_id
  union all
  -- 2. Reservas vencidas que no se liberaron (la tarea "liberar-reservas" no está corriendo).
  select 'reservas_trabadas:' || o.event_id, o.event_id, '⚠️ Reservas sin liberar',
         count(*) || ' reserva(s) vencidas hace más de 20 minutos siguen reteniendo lugares.', '/panel/ventas'
    from orders o join fiestas f on f.id = o.event_id
   where o.status = 'pendiente' and o.reserved_until < now() - interval '20 minutes' and o.reserved_until > now() - interval '3 days'
     and o.transfer_reported_at is null
   group by o.event_id
  union all
  -- 3. Mails trabados (en cola hace más de 30 minutos) o con error en el último día.
  select 'mails:' || m.event_id, m.event_id, '⚠️ Mails sin salir',
         count(*) filter (where m.status in ('pendiente', 'enviando')) || ' en cola hace más de 30 min · ' ||
         count(*) filter (where m.status = 'error') || ' con error. El QR igual está en Mi cuenta.', '/panel/bandeja'
    from mail_outbox m join fiestas f on f.id = m.event_id
   where (m.status in ('pendiente', 'enviando') and m.created_at < now() - interval '30 minutes' and m.created_at > now() - interval '3 days')
      or (m.status = 'error' and m.created_at > now() - interval '1 day')
   group by m.event_id
  union all
  -- 4. Conciliación detenida con la venta abierta (las compras con tarjeta tardan en confirmarse si el webhook falla).
  select 'conciliacion_detenida:' || f.id, f.id, '⚠️ La conciliación no corre',
         'La conciliación con Mercado Pago no está corriendo y la venta está abierta.', '/panel/transacciones'
    from fiestas f
   where f.status = 'en_venta'
     -- Misma lógica que private.recon_tick (F3.4): la noche cada 1 min (alarma a los 5), con movimiento cada 10 min
     -- (alarma a los 30; con el webhook fallando, cada 2 min y alarma a los 20), sin movimiento cada 6 h (alarma a las 7).
     -- Con alguien esperando corre cada 2 min, pero la alarma sigue en 30 (no hace falta más ruido).
     -- Mira el latido, no el historial.
     -- Los cambios de ritmo se miran con 15 min de atraso (empieza la noche, primera compra): si no, la última corrida
     -- del ritmo anterior daría un aviso falso.
     and coalesce((select max(h.last_run_at) from private.recon_heartbeat h), '-infinity') < now() - case
           when private.recon_party_night(interval '2 hours 45 minutes') then interval '5 minutes'
           when exists (select 1 from orders o where o.created_at between now() - interval '3 days' and now() - interval '15 minutes')
             or exists (select 1 from bar_sales s where s.at between now() - interval '3 days' and now() - interval '15 minutes') then
             case when private.webhook_failing() then interval '20 minutes' else interval '30 minutes' end
           else interval '7 hours' end
  union all
  -- 5. Pagos con error de conciliación en el último día.
  select 'conciliacion_errores:' || i.event_id, i.event_id, '⚠️ Pagos para revisar',
         count(*) || ' pago(s) no se pudieron unir solos a su compra. Revisá Transacciones.', '/panel/transacciones'
    from recon_items i join fiestas f on f.id = i.event_id
   where i.status = 'error' and i.checked_at > now() - interval '1 day'
   group by i.event_id
  union all
  -- 6. Copia del respaldo fuera de la base atrasada (02/12, F2.8): se avisa en cada fecha abierta.
  select 'respaldo_atrasado:' || f.id, f.id, '⚠️ Respaldo sin copiar',
         'La copia diaria del respaldo fuera de la base no anda hace más de 26 horas. Revisá la función respaldo-archivo.', '/panel/developer'
    from fiestas f
   where f.status in ('en_venta', 'pausada', 'agotado')
     and coalesce((select s.last_ok_at from private.backup_state s where s.id = 1) < now() - interval '26 hours', true)
  union all
  -- 7. Webhook perdido (05/12, F3.4): la conciliación tuvo que confirmar pagos aprobados que el aviso de Mercado Pago no
  --    trajo en la última hora. El comprador ya tiene su QR; la señal es que el webhook no está andando.
  select 'webhook_perdido:' || r.event_id, r.event_id, '⚠️ El aviso de Mercado Pago no llegó',
         sum(r.recovered) || ' pago(s) se confirmaron por la conciliación y no por el aviso de Mercado Pago. Las entradas ya ' ||
         'salieron; revisá la clave del webhook (MP_WEBHOOK_SECRET).', '/panel/transacciones'
    from recon_runs r join fiestas f on f.id = r.event_id
   where r.recovered > 0 and r.started_at > now() - interval '1 hour'
   group by r.event_id
$$;
