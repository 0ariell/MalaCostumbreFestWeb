-- Plan de escalado F2.1b (decisión 007): la analítica detallada (page_events) se resume por día antes de borrarla.
--   · public.page_stats: una fila por fecha y día (hora de Argentina) con visitantes, sesiones, vistas, clics, con cuenta,
--     páginas, fuentes, dispositivos, clics por botón y hasta dónde bajan; sin contar al equipo (igual que site_analytics). Solo la leen los dueños.
--   · private.rollup_page_events(): resume los días completos que falten y después borra el detalle de más de 90 días,
--     solo de días ya resumidos. Tarea diaria "resumir-analitica" (07:27 UTC).
-- El panel (site_analytics) sigue leyendo el detalle: muestra los últimos 90 días; lo anterior queda en page_stats.
-- Volver atrás: select cron.unschedule('resumir-analitica'); lo borrado no vuelve (queda su resumen).

create table if not exists public.page_stats (
  event_id     uuid not null references public.events(id),
  day          date not null,
  visitantes   integer not null,
  sesiones     integer not null,
  vistas       integer not null,
  clics        integer not null,
  con_cuenta   integer not null,
  paginas      jsonb not null default '[]',
  fuentes      jsonb not null default '[]',
  dispositivos jsonb not null default '{}',
  clics_top    jsonb not null default '[]',
  scroll       jsonb not null default '[]',
  created_at   timestamptz not null default now(),
  primary key (event_id, day)
);
alter table public.page_stats enable row level security;
revoke all on public.page_stats from anon, authenticated;
grant select on public.page_stats to authenticated;
create policy "resumen de analitica para duenos" on public.page_stats for select to authenticated
  using ((select private.is_owner(event_id)));

create or replace function private.summarize_page_day(p_event uuid, p_day date)
returns void language sql security definer set search_path = public, private, pg_temp as $$
  with bounds as (
    select (p_day::timestamp at time zone 'America/Argentina/Buenos_Aires') as f,
           ((p_day + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires') as t
  ), team as (
    select distinct pe.visitor from page_events pe
      join event_roles r on r.user_id = pe.user_id and r.event_id = p_event and r.role <> 'cliente'
     where pe.event_id = p_event
  ), ev as (
    select pe.* from page_events pe, bounds b
     where pe.event_id = p_event and pe.at >= b.f and pe.at < b.t
       and not exists (select 1 from team x where x.visitor = pe.visitor)
  ), first_view as (
    select distinct on (session) session, visitor, device, source, referrer, path from ev where kind = 'vista' order by session, at
  )
  insert into page_stats (event_id, day, visitantes, sesiones, vistas, clics, con_cuenta, paginas, fuentes, dispositivos, clics_top, scroll)
  select p_event, p_day,
    (select count(distinct visitor) from ev), (select count(distinct session) from ev),
    (select count(*) from ev where kind = 'vista'), (select count(*) from ev where kind = 'clic'),
    (select count(distinct user_id) from ev where user_id is not null),
    coalesce((select jsonb_agg(jsonb_build_object('path', path, 'vistas', n, 'visitantes', v) order by n desc, path) from (
      select path, count(*) n, count(distinct visitor) v from ev where kind = 'vista' group by 1 order by 2 desc limit 30) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('fuente', f, 'visitas', n) order by n desc, f) from (
      select coalesce(source, referrer, 'Directo') f, count(*) n from first_view group by 1 order by 2 desc limit 20) x), '[]'),
    coalesce((select jsonb_object_agg(coalesce(device, 'otro'), n) from (
      select device, count(distinct visitor) n from first_view group by 1) x), '{}'),
    coalesce((select jsonb_agg(jsonb_build_object('target', target, 'section', section, 'path', path, 'clics', n, 'visitantes', v) order by n desc, target) from (
      select coalesce(target, 'Sin nombre') target, section, path, count(*) n, count(distinct visitor) v from ev where kind = 'clic'
       group by 1, 2, 3 order by 4 desc limit 60) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('path', path, 'hasta', hasta, 'visitantes', v) order by path, hasta) from (
      select path, target::int hasta, count(distinct visitor) v from ev where kind = 'scroll' and target in ('25', '50', '75', '100')
       group by 1, 2) x), '[]')
  on conflict (event_id, day) do nothing;
$$;
revoke all on function private.summarize_page_day(uuid, date) from public;

create or replace function private.rollup_page_events()
returns jsonb language plpgsql security definer set search_path = public, private, pg_temp as $$
declare d record; v_days integer := 0; v_deleted bigint := 0;
  v_today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  -- Días completos (hasta ayer, hora de Argentina) con detalle y sin resumen.
  for d in
    select distinct pe.event_id, (pe.at at time zone 'America/Argentina/Buenos_Aires')::date as day
      from page_events pe
     where (pe.at at time zone 'America/Argentina/Buenos_Aires')::date < v_today
       and not exists (select 1 from page_stats s where s.event_id = pe.event_id
                          and s.day = (pe.at at time zone 'America/Argentina/Buenos_Aires')::date)
  loop
    perform private.summarize_page_day(d.event_id, d.day);
    v_days := v_days + 1;
  end loop;
  -- Borra el detalle de más de 90 días, solo de días que ya tienen su resumen.
  delete from page_events pe
   where pe.at < now() - interval '90 days'
     and exists (select 1 from page_stats s where s.event_id = pe.event_id
                    and s.day = (pe.at at time zone 'America/Argentina/Buenos_Aires')::date);
  get diagnostics v_deleted = row_count;
  return jsonb_build_object('dias_resumidos', v_days, 'detalle_borrado', v_deleted);
end $$;
revoke all on function private.rollup_page_events() from public;

do $do$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'resumir-analitica';
    perform cron.schedule('resumir-analitica', '27 7 * * *', $job$select private.rollup_page_events()$job$);
  end if;
end $do$;
