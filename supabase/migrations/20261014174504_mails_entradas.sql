-- Bandeja transaccional: no depende del proveedor para confirmar entradas.
create table public.mail_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  kind text not null check (kind in ('compra','recibida','reenvio','prueba')),
  to_email text not null,
  order_id uuid references public.orders(id),
  pass_id uuid references public.tickets(id),
  dedupe text not null unique,
  status text not null default 'pendiente' check (status in ('pendiente','enviando','enviado','omitido','error')),
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),
  lease uuid,
  first_try_at timestamptz,
  last_error text,
  provider_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index mail_outbox_due on public.mail_outbox(next_try_at,created_at) where status in ('pendiente','enviando');
create index mail_outbox_event on public.mail_outbox(event_id,created_at desc);
create index mail_outbox_order on public.mail_outbox(order_id) where order_id is not null;
create index mail_outbox_pass on public.mail_outbox(pass_id) where pass_id is not null;
alter table public.mail_outbox enable row level security;
revoke all on public.mail_outbox from public,anon,authenticated;

create table private.mail_state (
  id int primary key default 1 check (id=1),
  configured boolean not null default false,
  checked_at timestamptz,
  last_error text,
  function_url text,
  enabled boolean not null default false,
  sender text,
  site_url text,
  worker_token text not null default encode(extensions.gen_random_bytes(32),'hex'),
  last_kick_at timestamptz
);
alter table private.mail_state enable row level security;
revoke all on private.mail_state from public,anon,authenticated;
insert into private.mail_state(id) values(1);

create or replace function private.qr_static(p_ticket uuid) returns text
language sql stable security definer set search_path=public,extensions as $$
  select 'MC1.' || p_ticket::text || '.S.' || left(encode(extensions.hmac(p_ticket::text || '.S',private.qr_key(s.secret),'sha256'),'hex'),12)
  from ticket_secrets s where s.ticket_id=p_ticket
$$;

-- El secreto de llamada se genera en la base: no está en Git ni en el navegador.
create or replace function private.mail_kick() returns void
language plpgsql security definer set search_path=public,extensions as $$
declare v_url text; v_token text;
begin
  if not exists(select 1 from pg_extension where extname='pg_net') then return; end if;
  update private.mail_state set last_kick_at=clock_timestamp()
    where id=1 and function_url is not null
      and (last_kick_at is null or last_kick_at < clock_timestamp()-interval '2 seconds')
    returning function_url,worker_token into v_url,v_token;
  if v_url is null then return; end if;
  perform net.http_post(url:=v_url,body:='{}'::jsonb,
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||v_token),timeout_milliseconds:=30000);
exception when others then
  -- La fila pendiente queda guardada; cron volverá a despertar al trabajador.
  update private.mail_state set last_error='No se pudo iniciar el envío; se reintentará.' where id=1;
end $$;

create or replace function private.mail_enqueue(p_event uuid,p_kind text,p_email text,p_order uuid,p_pass uuid,p_dedupe text)
returns boolean language plpgsql security definer set search_path=public,extensions as $$
declare v_id uuid; v_email text:=lower(btrim(coalesce(p_email,'')));
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then return false; end if;
  insert into mail_outbox(event_id,kind,to_email,order_id,pass_id,dedupe)
    values(p_event,p_kind,v_email,p_order,p_pass,p_dedupe)
    on conflict(dedupe) do nothing returning id into v_id;
  if v_id is not null then perform private.mail_kick(); end if;
  return v_id is not null;
end $$;

create or replace function private.trg_mail_order() returns trigger
language plpgsql security definer set search_path=public,extensions as $$
begin
  if new.status='pagada' and (tg_op='INSERT' or old.status is distinct from new.status) then
    perform private.mail_enqueue(new.event_id,'compra',new.buyer_email,new.id,null,'compra:'||new.id);
  end if;
  return null;
end $$;
create trigger mail_on_paid after insert or update of status on public.orders for each row execute function private.trg_mail_order();

-- Diferido hasta el commit: transfer_ticket actualiza titular y secreto en pasos distintos.
-- Se consulta el estado final y la firma nueva: una sola fila por QR y transferencia,
-- incluso cuando dos personas tienen el mismo correo o se reparte al mismo titular.
create or replace function private.trg_mail_ticket() returns trigger
language plpgsql security definer set search_path=public,extensions as $$
declare v tickets; v_token text;
begin
  if new.holder_email is not distinct from old.holder_email and new.pass_id is not distinct from old.pass_id
     and new.transfers is not distinct from old.transfers then return null; end if;
  select * into v from tickets where id=new.id;
  if v.id=coalesce(v.pass_id,v.id) and v.status='valida' then
    v_token:=private.qr_static(v.id);
    if v_token is not null then
      perform private.mail_enqueue(v.event_id,'recibida',v.holder_email,null,v.id,'recibida:'||v_token);
    end if;
  end if;
  return null;
end $$;
create constraint trigger mail_on_received after update on public.tickets
  deferrable initially deferred for each row execute function private.trg_mail_ticket();

create or replace function private.mail_pass(p_lead uuid) returns jsonb
language sql stable security definer set search_path=public,extensions as $$
  select jsonb_build_object('holder',l.holder_name,'type',tt.name,'vip',tt.vip,
    'people',(select count(*) from tickets m where coalesce(m.pass_id,m.id)=l.id and m.status='valida'),
    'until',b.entry_until,'credit',coalesce(w.balance,0),'token',private.qr_static(l.id))
  from tickets l join ticket_types tt on tt.id=l.ticket_type_id left join batches b on b.id=l.batch_id
    left join wallets w on w.id=l.wallet_id
  where l.id=p_lead and l.id=coalesce(l.pass_id,l.id) and l.status='valida'
$$;

create or replace function public.mail_worker_authorize(p_token text) returns boolean
language sql stable security definer set search_path=public,extensions as $$
  select coalesce(length(p_token)=64 and extensions.digest(p_token,'sha256')=extensions.digest(worker_token,'sha256'),false)
    from private.mail_state where id=1
$$;

create or replace function public.mail_worker_config() returns jsonb
language sql stable security definer set search_path=public,extensions as $$
  select jsonb_build_object('enabled',enabled,'sender',sender,'siteUrl',site_url) from private.mail_state where id=1
$$;

-- Claim solo reserva IDs. Los QRs se calculan inmediatamente antes de cada envío.
create or replace function public.mail_claim(p_limit int default 10) returns jsonb
language plpgsql security definer set search_path=public,extensions as $$
declare r mail_outbox; v_out jsonb:='[]'::jsonb; v_lease uuid;
begin
  for r in select * from mail_outbox where status in ('pendiente','enviando') and next_try_at<=now()
    order by created_at limit greatest(1,least(coalesce(p_limit,10),50)) for update skip locked
  loop
    -- Resend conserva idempotencia 24 h. Cortar antes evita duplicados por respuestas perdidas.
    if r.attempts>=24 or r.first_try_at < now()-interval '23 hours' then
      update mail_outbox set status='error',last_error='Se agotaron los reintentos. Revisá y reenviá desde el panel.' where id=r.id;
      continue;
    end if;
    v_lease:=gen_random_uuid();
    update mail_outbox set status='enviando',lease=v_lease,attempts=attempts+1,
      first_try_at=coalesce(first_try_at,now()),next_try_at=now()+interval '10 minutes' where id=r.id;
    v_out:=v_out||jsonb_build_object('id',r.id,'lease',v_lease,'attempts',r.attempts+1);
  end loop;
  return v_out;
end $$;

create or replace function public.mail_prepare(p_id uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path=public,extensions as $$
declare r mail_outbox; v_passes jsonb; v_name text; v_ev events;
begin
  select * into r from mail_outbox where id=p_id and lease=p_lease and status='enviando' and next_try_at>now() for update;
  if not found then return null; end if;
  if r.kind='compra' then
    select o.buyer_name,(select jsonb_agg(private.mail_pass(l.id) order by l.id) from tickets l
      where l.order_id=o.id and l.id=coalesce(l.pass_id,l.id) and l.status='valida' and lower(btrim(l.holder_email))=r.to_email)
      into v_name,v_passes from orders o where o.id=r.order_id and o.status='pagada';
  elsif r.kind in ('recibida','reenvio') then
    select l.holder_name,jsonb_build_array(private.mail_pass(l.id)) into v_name,v_passes from tickets l
      where l.id=r.pass_id and l.id=coalesce(l.pass_id,l.id) and l.status='valida' and lower(btrim(l.holder_email))=r.to_email
      and (r.kind<>'recibida' or r.dedupe='recibida:'||private.qr_static(l.id));
  end if;
  if r.kind<>'prueba' and (v_passes is null or exists(select 1 from jsonb_array_elements(v_passes) x where x->>'token' is null)) then
    update mail_outbox set status='omitido',last_error='Las entradas cambiaron de titular o ya no son válidas.',lease=null where id=r.id;
    return null;
  end if;
  select * into v_ev from events where id=r.event_id;
  return jsonb_build_object('id',r.id,'kind',r.kind,'to',r.to_email,'name',v_name,'passes',coalesce(v_passes,'[]'::jsonb),
    'event',jsonb_build_object('name',v_ev.name,'starts_at',v_ev.starts_at,'venue',v_ev.venue,'address',v_ev.address,'doors_open',v_ev.doors_open));
end $$;

create or replace function public.mail_done(p_id uuid,p_lease uuid,p_ok boolean,p_error text default null,p_provider_id text default null,p_retry_minutes int default null)
returns void language plpgsql security definer set search_path=public,extensions as $$
begin
  update mail_outbox set status=case when p_ok then 'enviado' when p_retry_minutes is null or attempts>=24 then 'error' else 'pendiente' end,
    sent_at=case when p_ok then now() end,provider_id=coalesce(p_provider_id,provider_id),
    last_error=case when p_ok then null else left(p_error,500) end,lease=null,
    next_try_at=now()+make_interval(mins=>greatest(1,least(coalesce(p_retry_minutes,1),1440)))
  where id=p_id and lease=p_lease and status='enviando';
end $$;

create or replace function public.mail_report(p_configured boolean,p_error text default null) returns void
language sql security definer set search_path=public,extensions as $$
  update private.mail_state set configured=p_configured,checked_at=now(),last_error=left(p_error,500) where id=1
$$;

create or replace function public.mail_status(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path=public,extensions as $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede ver esto.' using errcode='42501'; end if;
  return (select jsonb_build_object('configured',configured,'checked_at',checked_at,'last_error',last_error,
    'sent',(select count(*) from mail_outbox where event_id=p_event and status='enviado'),
    'pending',(select count(*) from mail_outbox where event_id=p_event and status in ('pendiente','enviando')),
    'failed',(select count(*) from mail_outbox where event_id=p_event and status='error'),
    'last_sent_at',(select max(sent_at) from mail_outbox where event_id=p_event),
    'last_failure',(select jsonb_build_object('to',to_email,'error',last_error,'at',created_at) from mail_outbox
      where event_id=p_event and status='error' order by created_at desc limit 1)) from private.mail_state where id=1);
end $$;

create or replace function public.mail_test(p_event uuid) returns void
language plpgsql security definer set search_path=public,extensions as $$
declare v_email text;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede hacer esto.' using errcode='42501'; end if;
  perform 1 from private.mail_state where id=1 for update;
  select email into v_email from profiles where id=auth.uid();
  if exists(select 1 from mail_outbox where kind='prueba' and event_id=p_event and to_email=lower(btrim(v_email)) and created_at>now()-interval '1 minute') then
    raise exception 'Esperá un minuto antes de pedir otra prueba.' using errcode='22023';
  end if;
  if not private.mail_enqueue(p_event,'prueba',v_email,null,null,'prueba:'||gen_random_uuid()) then
    raise exception 'Revisá el mail de tu cuenta.' using errcode='22023';
  end if;
end $$;

create or replace function public.resend_ticket_mail(p_ticket uuid) returns text
language plpgsql security definer set search_path=public,extensions as $$
declare v tickets;
begin
  if auth.uid() is null then raise exception 'Ingresá para reenviar.' using errcode='42501'; end if;
  select l.* into v from tickets t join tickets l on l.id=coalesce(t.pass_id,t.id) where t.id=p_ticket for update of l;
  if not found then raise exception 'No encontramos esa entrada.' using errcode='22023'; end if;
  if v.owner_id is distinct from auth.uid() and not private.is_owner(v.event_id) then
    raise exception 'Esta entrada no es tuya.' using errcode='42501';
  end if;
  if v.status<>'valida' then raise exception 'Esta entrada ya no es válida.' using errcode='22023'; end if;
  if exists(select 1 from mail_outbox where pass_id=v.id and kind='reenvio' and created_at>now()-interval '10 minutes') then
    raise exception 'Ya pediste el reenvío. Revisá también Spam o Promociones.' using errcode='22023';
  end if;
  if not private.mail_enqueue(v.event_id,'reenvio',v.holder_email,null,v.id,'reenvio:'||gen_random_uuid()) then
    raise exception 'La entrada no tiene un mail válido.' using errcode='22023';
  end if;
  return v.holder_email;
end $$;

create or replace function private.mail_tick() returns void
language plpgsql security definer set search_path=public,extensions as $$
begin
  if exists(select 1 from mail_outbox where status in ('pendiente','enviando') and next_try_at<=now())
     or exists(select 1 from private.mail_state where checked_at is null or checked_at<now()-interval '5 minutes') then
    perform private.mail_kick();
  end if;
end $$;

-- Revocar PUBLIC también en auxiliares privados (no confiar solo en esquema oculto).
revoke all on function private.qr_static(uuid),private.mail_kick(),private.mail_enqueue(uuid,text,text,uuid,uuid,text),private.trg_mail_order(),private.trg_mail_ticket(),private.mail_pass(uuid),private.mail_tick() from public,anon,authenticated;
revoke all on function public.mail_worker_authorize(text),public.mail_worker_config(),public.mail_claim(int),public.mail_prepare(uuid,uuid),public.mail_done(uuid,uuid,boolean,text,text,int),public.mail_report(boolean,text) from public,anon,authenticated;
grant execute on function public.mail_worker_authorize(text),public.mail_worker_config(),public.mail_claim(int),public.mail_prepare(uuid,uuid),public.mail_done(uuid,uuid,boolean,text,text,int),public.mail_report(boolean,text) to service_role;
revoke all on function public.mail_status(uuid),public.mail_test(uuid),public.resend_ticket_mail(uuid) from public,anon;
grant execute on function public.mail_status(uuid),public.mail_test(uuid),public.resend_ticket_mail(uuid) to authenticated;

do $$ begin
  if exists(select 1 from pg_available_extensions where name='pg_net') then create extension if not exists pg_net; end if;
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('enviar-mails','* * * * *','select private.mail_tick()');
  end if;
end $$;
