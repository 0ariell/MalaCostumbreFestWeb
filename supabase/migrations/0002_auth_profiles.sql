-- Sin permisos administrativos provenientes de user_metadata.
create or replace function public.sync_auth_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, email, dni, phone, birth_date)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1)),
          new.email, coalesce(new.raw_user_meta_data->>'dni', ''),
          nullif(new.raw_user_meta_data->>'phone', ''),
          nullif(new.raw_user_meta_data->>'birth_date', '')::date)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
revoke all on function public.sync_auth_profile() from public, anon, authenticated;
create trigger sync_profile_after_signup after insert or update of email on auth.users
for each row execute function public.sync_auth_profile();

insert into public.profiles (id, name, email, dni)
select id, coalesce(nullif(raw_user_meta_data->>'name', ''), split_part(email, '@', 1)), email,
       coalesce(raw_user_meta_data->>'dni', '') from auth.users where email is not null
on conflict (id) do nothing;

create index if not exists tickets_owner_event_idx on public.tickets(owner_id, event_id);
create index if not exists ticket_types_event_idx on public.ticket_types(event_id);
create index if not exists batches_type_idx on public.batches(ticket_type_id);
create index if not exists roles_user_active_idx on public.event_roles(user_id, active);
