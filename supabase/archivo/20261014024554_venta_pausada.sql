-- APLICADA en Supabase el 14/10/2026 (versión 20261014024554) · estado de venta cerrada.
-- Plan 14 · N1.1: estado "venta cerrada" (pausada). Va en su propia migración porque un valor nuevo
-- de un enum no se puede usar en la misma transacción en la que se crea.
alter type event_status add value if not exists 'pausada';
