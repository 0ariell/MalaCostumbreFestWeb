-- APLICADA en Supabase el 14/10/2026 (versión 20261014044448) · search_path fijo en utilidades nuevas.
alter function private.night_deadline(timestamptz, text) set search_path = public, pg_catalog;
alter function private.new_short_code() set search_path = public, pg_catalog;
