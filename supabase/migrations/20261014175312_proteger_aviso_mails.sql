-- pg_net instala su cola con permisos amplios. Sus headers llevan el token del
-- trabajador: solo PostgreSQL debe poder leer la cola interna.
do $$ begin
  if to_regclass('net.http_request_queue') is not null then
    revoke all on net.http_request_queue from public,anon,authenticated;
  end if;
end $$;
-- Rotación privada luego de restringir la cola, sin devolver el secreto.
update private.mail_state set worker_token=encode(extensions.gen_random_bytes(32),'hex') where id=1;
