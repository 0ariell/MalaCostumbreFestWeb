-- APLICADA en Supabase el 13/10/2026 (versión 20261013154213)
-- Respaldo diario a las 06:00 de Argentina (09:00 UTC) con pg_cron.
-- En Supabase se aplicó como: create extension pg_cron; select cron.schedule(...).
-- Acá va condicionado para que las pruebas locales (sin pg_cron) sigan corriendo.
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('respaldo-diario', '0 9 * * *', $job$select private.take_backup(id) from public.events$job$);
  end if;
end $do$;
