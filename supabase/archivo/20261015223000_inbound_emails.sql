-- Bandeja de mails recibidos por Resend para el evento activo.
-- El webhook usa service_role para insertar; solo el owner puede leer y marcar como leído.

create table if not exists public.inbound_emails (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  provider_id text not null unique,
  message_id text,
  sender text not null default '',
  recipients text[] not null default '{}'::text[],
  cc text[] not null default '{}'::text[],
  subject text not null default '',
  text_body text not null default '',
  html_body text,
  received_at timestamptz not null,
  attachment_count integer not null default 0 check (attachment_count >= 0),
  attachments jsonb not null default '[]'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inbound_emails_event_received_idx on public.inbound_emails(event_id, received_at desc);
alter table public.inbound_emails enable row level security;
grant select on public.inbound_emails to authenticated;

do $do$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'inbound_emails' and policyname = 'owner ve mails recibidos') then
    create policy "owner ve mails recibidos" on public.inbound_emails for select to authenticated
      using ((select private.is_owner(event_id)));
  end if;
end $do$;

do $do$ begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.inbound_emails'::regclass and tgname = 'inbound_emails_touch') then
    create trigger inbound_emails_touch before update on public.inbound_emails
      for each row execute function private.trg_touch();
  end if;
end $do$;

create or replace function public.owner_inbound_mail_mark_read(p_event uuid, p_mail uuid, p_read boolean default true)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede actualizar la bandeja.' using errcode = '42501'; end if;
  update public.inbound_emails
     set read_at = case when coalesce(p_read, true) then coalesce(read_at, now()) else null end
   where id = p_mail and event_id = p_event;
end $$;
revoke all on function public.owner_inbound_mail_mark_read(uuid, uuid, boolean) from public, anon;
grant execute on function public.owner_inbound_mail_mark_read(uuid, uuid, boolean) to authenticated;
