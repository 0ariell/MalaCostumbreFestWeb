-- APLICADA en Supabase el 14/10/2026 · arreglo urgente de 20261013205012_rls_rapido.
-- Las políticas que usan my_owned_events también se evalúan para visitantes sin sesión
-- (por ejemplo "eventos visibles"): sin este permiso, el catálogo público respondía 401.
-- Para un visitante devuelve vacío (no hay usuario), así que no expone nada.
grant execute on function private.my_owned_events() to anon;
