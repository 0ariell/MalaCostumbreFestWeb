-- Rendimiento e infraestructura (plan docs/plan-infraestructura.md, decisión 029, 28/12/2026). No cambia reglas de negocio.
--  1. public_boot y site_waiting: la portada en una sola consulta, la fecha principal y si alguna está en pantalla de espera.
--  2. ticket_catalog: calcula las tandas una vez, no una por tipo de entrada. Misma respuesta.
--  3. recon_ingest: escribe solo los pagos de Mercado Pago que cambiaron.
--  4. Índices para lo que corre cada minuto sobre las compras.
--  5. Alarmas: lee solo lo último del historial de tareas y suma infra_problems (funciones que fallan, tarea parada, base llena).
--  6. track_page_events: topes por minuto y de tamaño.
--  7. mail_tick: el control sin nada en cola, cada 30 minutos (un mail en cola sale en el minuto, como antes).
-- Volver atrás:
--  - 1: drop function public.public_boot(text), public.site_waiting(); el Worker sigue con public_home.
--  - 2: volver a crear public.ticket_catalog como está en 20261225200000_revision_permisos.sql.
--  - 3, 5, 6: volver a crear public.recon_ingest, private.failed_jobs_last_hour, private.health_check y public.track_page_events
--    como están en 00000000000000_baseline.sql; drop function private.infra_problems().
--  - 4: drop index public.orders_por_vencer, public.orders_senas_por_vencer.
--  - 7: volver a crear private.mail_tick con interval '5 minutes'.

-- 1. Portada en una consulta -------------------------------------------------------------------------------------------
-- ¿Alguna fecha real (aunque no se vea en la web) está en pantalla de espera? Solo dice sí o no.
create or replace function public.site_waiting() returns boolean
 language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.events e where not e.is_sandbox and private.public_wait_until(e.settings) > now());
$function$;
revoke all on function public.site_waiting() from public;
grant execute on function public.site_waiting() to anon, authenticated, service_role;

-- Con los permisos de quien pregunta (security invoker): junta lo que la web ya podía leer por separado.
create or replace function public.public_boot(p_fecha text default null) returns jsonb
 language sql stable set search_path to ''
as $function$
  with h as materialized (select public.public_home(p_fecha) as home),
  -- En pantalla de espera public_home no manda el nombre: ahí no se agrega nada más.
  e as materialized (select case when home->'event' ? 'name' then (home->'event'->>'id')::uuid end as id from h)
  select jsonb_build_object('home', h.home, 'waiting', public.site_waiting(), 'principal', public.principal_event())
      || case when e.id is null then '{}'::jsonb
              else jsonb_build_object('catalog', public.ticket_catalog(e.id), 'published', public.web_public(e.id)) end
    from h, e;
$function$;
revoke all on function public.public_boot(text) from public;
grant execute on function public.public_boot(text) to anon, authenticated, service_role;

-- 2. Catálogo ----------------------------------------------------------------------------------------------------------
create or replace function public.ticket_catalog(p_event uuid) returns jsonb
 language sql stable set search_path to ''
as $function$
  with b as materialized (
    select x.value, x.ordinality from jsonb_array_elements(public.catalog_batches(p_event)) with ordinality x
  )
  select coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('settings', e.settings - '{mp_fee_pct,goal_mode,goal_basis}'::text[])||jsonb_build_object('ticket_types',
    coalesce((select jsonb_agg((to_jsonb(t)-'commission_pct')||jsonb_build_object('batches',
      coalesce((select jsonb_agg(b.value order by b.ordinality) from b where b.value->>'ticket_type_id'=t.id::text),'[]'::jsonb)) order by t.sort_order)
      from public.ticket_types t where t.event_id=e.id),'[]'::jsonb))),'[]'::jsonb)
  from public.events e where e.id=p_event;
$function$;

-- 3. Pagos de Mercado Pago ---------------------------------------------------------------------------------------------
create or replace function public.recon_ingest(p_event uuid, p_payments jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare v jsonb; n int := 0; v_ev uuid;
begin
  if jsonb_typeof(p_payments) <> 'array' then return 0; end if;
  for v in select value from jsonb_array_elements(p_payments) loop
    v_ev := null;
    if nullif(v->>'external_reference', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select event_id into v_ev from orders where id = (v->>'external_reference')::uuid;
    end if;
    insert into mp_payments (id, event_id, status, status_detail, amount, net, fee, refunded, operation_type, payment_type, payment_method,
      external_reference, description, payer_name, payer_email, date_created, date_approved, detail)
    values (v->>'id', coalesce(v_ev, p_event), coalesce(v->>'status', 'unknown'), v->>'status_detail', coalesce((v->>'amount')::numeric, 0), (v->>'net')::numeric,
      coalesce((v->>'fee')::numeric, 0), coalesce((v->>'refunded')::numeric, 0), v->>'operation_type', v->>'payment_type', v->>'payment_method',
      nullif(v->>'external_reference', ''), left(v->>'description', 200), left(v->>'payer_name', 120), left(v->>'payer_email', 160),
      (v->>'date_created')::timestamptz, (v->>'date_approved')::timestamptz, case when jsonb_typeof(v->'detail') = 'object' then v->'detail' end)
    on conflict (id) do update set status = excluded.status, status_detail = excluded.status_detail, amount = excluded.amount, net = excluded.net,
      fee = excluded.fee, refunded = excluded.refunded, operation_type = excluded.operation_type, payment_type = excluded.payment_type,
      payment_method = excluded.payment_method, external_reference = excluded.external_reference, description = excluded.description,
      payer_name = coalesce(excluded.payer_name, mp_payments.payer_name), payer_email = coalesce(excluded.payer_email, mp_payments.payer_email),
      date_created = excluded.date_created, date_approved = excluded.date_approved, fetched_at = now(),
      detail = coalesce(excluded.detail, mp_payments.detail),
      event_id = coalesce(v_ev, mp_payments.event_id)
    -- Igual a lo guardado: no se reescribe (ni se avisa a los paneles).
    where (mp_payments.status, mp_payments.status_detail, mp_payments.amount, mp_payments.net, mp_payments.fee, mp_payments.refunded,
           mp_payments.operation_type, mp_payments.payment_type, mp_payments.payment_method, mp_payments.external_reference, mp_payments.description, mp_payments.date_created, mp_payments.date_approved,
           mp_payments.payer_name, mp_payments.payer_email, mp_payments.detail, mp_payments.event_id)
      is distinct from
          (excluded.status, excluded.status_detail, excluded.amount, excluded.net, excluded.fee, excluded.refunded,
           excluded.operation_type, excluded.payment_type, excluded.payment_method, excluded.external_reference, excluded.description, excluded.date_created, excluded.date_approved,
           coalesce(excluded.payer_name, mp_payments.payer_name), coalesce(excluded.payer_email, mp_payments.payer_email),
           coalesce(excluded.detail, mp_payments.detail), coalesce(v_ev, mp_payments.event_id));
    n := n + 1;
  end loop;
  return n;
end $_$;

-- 4. Índices -----------------------------------------------------------------------------------------------------------
create index if not exists orders_por_vencer on public.orders (reserved_until) where status = 'pendiente';
create index if not exists orders_senas_por_vencer on public.orders (balance_due_at) where status = 'pagada' and balance_due_at is not null;

-- 5. Alarmas -----------------------------------------------------------------------------------------------------------
create or replace function private.failed_jobs_last_hour() returns integer
 language plpgsql stable security definer set search_path to 'public'
as $function$
declare n integer := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    -- Unas 70 corridas por hora: con las últimas 400 (por número, que tiene índice) sobra y no se lee todo el historial.
    execute $q$select count(*) from (select status, start_time from cron.job_run_details order by runid desc limit 400) d
      where d.status = 'failed' and d.start_time > now() - interval '1 hour'$q$ into n;
  end if;
  return n + (select count(*)::integer from private.tick_errors where at > now() - interval '1 hour');
end $function$;

-- Problemas del sistema (no de una fecha): se avisan una sola vez, a los dueños de la próxima fiesta.
create or replace function private.infra_problems() returns table(key text, event_id uuid, title text, body text, url text)
 language plpgsql stable security definer set search_path to 'public', 'private'
as $function$
declare v_event uuid; v_n integer; v_last timestamptz; v_mb integer;
begin
  select e.id into v_event from events e where not e.is_sandbox and e.status <> 'finalizado'
   order by (e.status = 'en_venta') desc, e.starts_at limit 1;
  if v_event is null then return; end if;

  -- El plan gratis de Supabase pasa a solo lectura a los 500 MB.
  v_mb := pg_database_size(current_database()) / 1024 / 1024;
  if v_mb > 350 then
    return query select 'base_llena', v_event, '⚠️ La base se está llenando',
      'Usa ' || v_mb || ' MB. A los 500 MB el plan gratis deja de guardar ventas.', '/panel/developer';
  end if;
  if pg_total_relation_size('public.page_events') > 100 * 1024 * 1024 then
    return query select 'visitas_llenas', v_event, '⚠️ Demasiadas visitas anotadas',
      'La medición de visitas ocupa más de 100 MB. Puede ser un ataque; a los 150 MB se deja de anotar y las ventas siguen.', '/panel/developer';
  end if;

  -- Respuestas de las funciones del servidor (mails, avisos, conciliación) a los llamados de la base.
  if to_regclass('net._http_response') is not null then
    execute $q$select count(*) from net._http_response where created > now() - interval '1 hour'
      and (coalesce(timed_out, false) or error_msg is not null or status_code >= 500)$q$ into v_n;
    if v_n >= 5 then
      return query select 'funciones_fallando', v_event, '⚠️ Fallan funciones del servidor',
        v_n || ' llamados fallaron en la última hora (mails, avisos o conciliación).', '/panel/developer';
    end if;
  end if;

  -- La tarea de cada minuto libera reservas y manda mails.
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select max(d.start_time) from (select jobid, start_time from cron.job_run_details order by runid desc limit 400) d
      join cron.job j on j.jobid = d.jobid where j.jobname = 'tick'$q$ into v_last;
    if v_last is null or v_last < now() - interval '15 minutes' then
      return query select 'tick_parado', v_event, '⚠️ La tarea de cada minuto está parada',
        'No corre hace más de 15 minutos: no se liberan reservas ni salen mails.', '/panel/developer';
    end if;
  end if;
end $function$;
revoke all on function private.infra_problems() from public, anon, authenticated;

create or replace function private.health_check() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
declare p record; v_out jsonb := '[]'::jsonb; v_sent boolean; v_failed integer;
begin
  for p in
    select * from private.health_problems()
    union all
    select * from private.infra_problems()
    union all
    select 'tareas_fallando:' || e.id, e.id, '⚠️ Tareas automáticas fallando',
           v_failed_n || ' tarea(s) programadas fallaron en la última hora (mails, reservas, avisos o conciliación).', '/panel/developer'
      from (select private.failed_jobs_last_hour() as v_failed_n) j
      cross join events e
     where j.v_failed_n >= 3 and not e.is_sandbox and e.status = 'en_venta'
  loop
    v_sent := false;
    if not exists (select 1 from health_alerts a where a.key = p.key and a.last_sent > now() - interval '6 hours') then
      insert into push_outbox (event_id, title, body, url) values (p.event_id, p.title, p.body, p.url);
      insert into health_alerts (key, event_id, last_sent, detail) values (p.key, p.event_id, now(), p.body)
        on conflict (key) do update set last_sent = excluded.last_sent, detail = excluded.detail, event_id = excluded.event_id;
      v_sent := true;
    end if;
    v_out := v_out || jsonb_build_object('key', p.key, 'detalle', p.body, 'avisado', v_sent);
  end loop;
  return v_out;
end $$;

-- 6. Visitas -----------------------------------------------------------------------------------------------------------
create or replace function public.track_page_events(p_event uuid, p_visitor text, p_session text, p_device text, p_events jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare v_n int;
begin
  if p_event is null or jsonb_typeof(p_events) is distinct from 'array' then return 0; end if;
  if not exists (select 1 from events where id = p_event) then return 0; end if;
  if p_visitor !~ '^[A-Za-z0-9-]{8,64}$' or p_session !~ '^[A-Za-z0-9-]{8,64}$' then return 0; end if;
  if (select count(*) from (select 1 from page_events where visitor = p_visitor and at > now() - interval '10 minutes' limit 600) x) >= 600 then return 0; end if;
  -- Topes contra un ataque: por minuto en la fecha y del tamaño de la tabla. Pasado el tamaño no se anota más hasta limpiarla
  -- a mano (docs/operacion/incidentes.md, "La base se llena"); las ventas siguen.
  if pg_total_relation_size('public.page_events') > 150 * 1024 * 1024 then return 0; end if;
  if (select count(*) from (select 1 from page_events where event_id = p_event and at > now() - interval '1 minute' limit 5000) x) >= 5000 then return 0; end if;
  insert into page_events (event_id, at, visitor, session, user_id, kind, path, target, section, referrer, source, device)
  select p_event,
         now() - make_interval(secs => least(greatest(coalesce((e->>'ago')::numeric, 0), 0), 600) / 1000.0),
         p_visitor, p_session, auth.uid(), e->>'kind', left(coalesce(nullif(e->>'path', ''), '/'), 200),
         nullif(left(e->>'target', 120), ''), nullif(left(e->>'section', 80), ''), nullif(left(e->>'referrer', 120), ''),
         nullif(left(e->>'source', 80), ''), case when p_device in ('celular', 'tablet', 'compu') then p_device end
    from (select e from jsonb_array_elements(p_events) e limit 40) x
   where jsonb_typeof(e) = 'object' and e->>'kind' in ('vista', 'clic', 'scroll');
  get diagnostics v_n = row_count;
  return v_n;
exception when others then return 0; -- Medir nunca rompe la web.
end $_$;

-- 7. Mails -------------------------------------------------------------------------------------------------------------
-- Se cambia solo el intervalo, sobre la versión que esté puesta (con o sin 20261228120000_mejoras_de_venta).
do $do$
declare v_def text := pg_get_functiondef('private.mail_tick()'::regprocedure);
begin
  if position('interval ''30 minutes''' in v_def) > 0 then return; end if;
  if position('interval ''5 minutes''' in v_def) = 0 then raise exception 'private.mail_tick no es la esperada'; end if;
  execute replace(v_def, 'interval ''5 minutes''', 'interval ''30 minutes''');
end $do$;
