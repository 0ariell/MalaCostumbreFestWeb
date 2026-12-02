-- Plan de escalado F2.8: el respaldo diario, por fecha y también fuera de la base.
--  1. Arreglo: cada fecha tiene sus 14 respaldos. Antes la clave era solo el día (slot) y, como la tarea corre una vez por
--     fecha, cada fecha pisaba a la anterior: solo sobrevivía la última (desde el 19/11 solo había de Vinicius).
--  2. Solo fechas reales (la fiesta de prueba no se respalda).
--  3. Copia fuera de la base: después de respaldar, la base llama a la función "respaldo-archivo", que guarda cada
--     respaldo del día como archivo en el almacenamiento privado "respaldos" (30 días). Se identifica con una clave
--     propia, como la conciliación. Solo service_role puede leer los respaldos.
-- Volver atrás: cron 'respaldo-diario' con 'select private.take_backup(id) from public.events'; la clave vieja era (slot)
-- (no se puede volver a ella sin borrar respaldos: dejarla así no rompe nada).

alter table private.backups drop constraint if exists backups_pkey;
alter table private.backups add primary key (slot, event_id);

do $d$
declare v text; a text; b text;
begin
  v := replace(pg_get_functiondef('private.take_backup(uuid)'::regprocedure), chr(13), '');
  a := 'on conflict (slot) do update';
  b := 'on conflict (slot, event_id) do update';
  if (length(v) - length(replace(v, a, ''))) <> length(a) then raise exception 'take_backup cambió: no se aplica'; end if;
  execute replace(v, a, b);
end $d$;

create table if not exists private.backup_state (
  id int primary key default 1 check (id = 1),
  function_url text,
  worker_token text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  last_kick_at timestamptz,
  last_ok_at timestamptz,
  last_result text
);
alter table private.backup_state enable row level security;
revoke all on private.backup_state from public, anon, authenticated;
insert into private.backup_state (id, function_url)
values (1, 'https://tdjcdjnonufvieicazxz.supabase.co/functions/v1/respaldo-archivo') on conflict (id) do nothing;

-- Despierta a la función (solo si existe pg_net; en las pruebas locales no está).
create or replace function private.backup_kick() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_token text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return; end if;
  update private.backup_state set last_kick_at = clock_timestamp() where id = 1 and function_url is not null
    returning function_url, worker_token into v_url, v_token;
  if v_url is null then return; end if;
  perform net.http_post(url := v_url, body := '{"source":"auto"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_token), timeout_milliseconds := 120000);
exception when others then null;
end $$;

-- La tarea diaria: respalda cada fecha real y manda la copia afuera.
create or replace function private.backup_daily() returns int
language plpgsql security definer set search_path = public, private as $$
declare n int := 0; e record;
begin
  for e in select id from events where not is_sandbox loop
    perform private.take_backup(e.id); n := n + 1;
  end loop;
  perform private.backup_kick();
  return n;
end $$;
revoke all on function private.backup_kick(), private.backup_daily() from public, anon, authenticated;

-- Lo que usa la función respaldo-archivo (solo service_role).
create or replace function public.backup_worker_authorize(p_token text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(length(p_token) = 64 and extensions.digest(p_token, 'sha256') = extensions.digest(worker_token, 'sha256'), false)
    from private.backup_state where id = 1
$$;
-- Respaldos tomados en las últimas 24 h (uno por fecha).
create or replace function public.backup_worker_list() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object('event_id', b.event_id, 'slot', b.slot, 'taken_at', b.taken_at, 'bytes', b.bytes) order by b.event_id), '[]'::jsonb)
    from private.backups b where b.taken_at > now() - interval '24 hours'
$$;
create or replace function public.backup_worker_data(p_event uuid, p_slot int) returns jsonb
language sql stable security definer set search_path = public, private as $$
  select data from private.backups where event_id = p_event and slot = p_slot
$$;
create or replace function public.backup_worker_done(p_ok boolean, p_result text) returns void
language sql security definer set search_path = public, private as $$
  update private.backup_state set last_result = left(p_result, 500), last_ok_at = case when p_ok then now() else last_ok_at end where id = 1
$$;
revoke all on function public.backup_worker_authorize(text), public.backup_worker_list(), public.backup_worker_data(uuid, int),
  public.backup_worker_done(boolean, text) from public, anon, authenticated;
grant execute on function public.backup_worker_authorize(text), public.backup_worker_list(), public.backup_worker_data(uuid, int),
  public.backup_worker_done(boolean, text) to service_role;

-- Almacenamiento privado (sin políticas: solo service_role entra). En las pruebas locales no existe storage.
do $do$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('respaldos', 'respaldos', false) on conflict (id) do nothing;
  end if;
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'respaldo-diario';
    perform cron.schedule('respaldo-diario', '0 9 * * *', $job$select private.backup_daily()$job$);
  end if;
end $do$;
