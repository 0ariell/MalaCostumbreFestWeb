-- APLICADA en Supabase (versión 20261018193257).
-- Las mesas y vouchers nuevos arrancan con 10 % de comisión para la pública (lo que ya tienen las actuales).
-- Solo al crearlos: si después el dueño la cambia o la deja vacía a propósito, se respeta.
create or replace function private.default_type_commission() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.commission_pct is null and new.kind::text in ('mesa', 'vip') then new.commission_pct := 10; end if;
  return new;
end $$;
revoke all on function private.default_type_commission() from public, anon, authenticated;
do $d$
begin
  if not exists (select 1 from pg_trigger where tgname = 'ticket_types_default_commission' and tgrelid = 'public.ticket_types'::regclass) then
    create trigger ticket_types_default_commission before insert on public.ticket_types
      for each row execute function private.default_type_commission();
  end if;
end $d$;
