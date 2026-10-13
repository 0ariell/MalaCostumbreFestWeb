-- APLICADA en Supabase el 13/10/2026 (versión 20261013143034)
-- data_version corre con los permisos de quien la llama (lo pidió el advisor de seguridad):
-- cada persona solo "cuenta" lo que RLS le deja ver, que es justo lo que necesita sincronizar.
alter function public.data_version(uuid) security invoker;
