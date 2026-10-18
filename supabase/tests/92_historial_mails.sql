\set ON_ERROR_STOP on
\set QUIET on
\echo '92. Historial de mails por compra: solo owner'
begin;
do $$
declare v_owner uuid; v_order uuid; n int; v_rejected boolean := false;
begin
  select r.user_id into v_owner from event_roles r where r.role='owner' and r.active limit 1;
  select o.id into v_order from orders o join event_roles r on r.event_id=o.event_id and r.user_id=v_owner and r.role='owner' limit 1;
  if v_order is null then raise exception 'FALLÓ: el fixture necesita una orden'; end if;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  select count(*) into n from order_mail_history(v_order);
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  begin perform * from order_mail_history(v_order); exception when insufficient_privilege then v_rejected := true; end;
  if not v_rejected then raise exception 'FALLÓ: un ajeno vio los mails'; end if;
end $$;
rollback;
\echo 'OK: historial de mails'
