-- APLICADA en Supabase el 13/10/2026 (versión 20261013205454) · ingreso manual desde la búsqueda.
-- Ingreso manual desde la búsqueda por DNI o nombre (cuando el QR no se puede leer).
-- La persona de puerta controla el DNI físico; queda registrado igual que un escaneo.
create or replace function public.door_admit(p_ticket uuid, p_gate text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  return check_in(p_ticket, p_gate, p_device, false, now()) || jsonb_build_object('manual', true);
end $$;
revoke execute on function public.door_admit(uuid, text, text) from public, anon;
grant execute on function public.door_admit(uuid, text, text) to authenticated;
