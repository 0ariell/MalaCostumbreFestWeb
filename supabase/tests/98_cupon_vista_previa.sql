begin;
do $$
declare v_owner uuid; v_event uuid; r jsonb;
begin
  select r2.user_id, r2.event_id into v_owner, v_event from event_roles r2 where r2.role='owner' and r2.active limit 1;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  insert into coupons(event_id,code,kind,value,max_uses,active) values (v_event,'PREV10','porcentaje',10,5,true),(v_event,'PREVM','monto',99999,5,true),(v_event,'PREVX','monto',500,0,true);
  r := coupon_preview(v_event, 'prev10', 20000);
  if not (r->>'ok')::boolean or (r->>'discount')::int <> 2000 then raise exception 'FALLÓ: 10 %% de 20000 dio %', r; end if;
  r := coupon_preview(v_event, 'PREVM', 20000);
  if (r->>'discount')::int <> 20000 then raise exception 'FALLÓ: un monto fijo no puede pasar del subtotal: %', r; end if;
  r := coupon_preview(v_event, 'PREVX', 20000);
  if (r->>'ok')::boolean then raise exception 'FALLÓ: un cupón sin usos disponibles figura válido'; end if;
  r := coupon_preview(v_event, 'NOEXISTE', 20000);
  if (r->>'ok')::boolean then raise exception 'FALLÓ: un cupón inexistente figura válido'; end if;
end $$;
rollback;
\echo 'OK: vista previa del cupón'
