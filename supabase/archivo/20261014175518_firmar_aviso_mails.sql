-- En Supabase, la cola de pg_net pertenece a supabase_admin y sus grants PUBLIC
-- pueden no ser revocables por postgres. Nunca poner una credencial permanente
-- en sus headers: usar una firma de corta duración y nonce aleatorio.
create or replace function private.mail_worker_token() returns text
language sql volatile security definer set search_path=public,extensions as $$
  select payload||'.'||encode(extensions.hmac(payload,s.worker_token,'sha256'),'hex')
  from private.mail_state s cross join lateral
    (select 'MCMAIL.'||floor(extract(epoch from clock_timestamp()))::bigint||'.'||encode(extensions.gen_random_bytes(16),'hex') as payload) p
  where s.id=1
$$;
revoke all on function private.mail_worker_token() from public,anon,authenticated;

create or replace function public.mail_worker_authorize(p_token text) returns boolean
language plpgsql stable security definer set search_path=public,extensions as $$
declare parts text[]; v_now bigint:=floor(extract(epoch from now())); v_epoch bigint; v_key text;
begin
  if p_token is null or p_token !~ '^MCMAIL\.[0-9]{10}\.[0-9a-f]{32}\.[0-9a-f]{64}$' then return false; end if;
  parts:=string_to_array(p_token,'.'); v_epoch:=parts[2]::bigint;
  if v_epoch<v_now-60 or v_epoch>v_now+5 then return false; end if;
  select worker_token into v_key from private.mail_state where id=1;
  return parts[4]=encode(extensions.hmac(parts[1]||'.'||parts[2]||'.'||parts[3],v_key,'sha256'),'hex');
end $$;

create or replace function private.mail_kick() returns void
language plpgsql security definer set search_path=public,extensions as $$
declare v_url text;
begin
  if not exists(select 1 from pg_extension where extname='pg_net') then return; end if;
  update private.mail_state set last_kick_at=clock_timestamp()
    where id=1 and function_url is not null
      and (last_kick_at is null or last_kick_at<clock_timestamp()-interval '2 seconds')
    returning function_url into v_url;
  if v_url is null then return; end if;
  perform net.http_post(url:=v_url,body:='{}'::jsonb,
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||private.mail_worker_token()),timeout_milliseconds:=30000);
exception when others then
  update private.mail_state set last_error='No se pudo iniciar el envío; se reintentará.' where id=1;
end $$;
