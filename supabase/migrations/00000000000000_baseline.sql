-- Línea base de migraciones (plan de escalado F2.7), generada por scripts/baseline.sh el 2026-12-02.
-- Equivale a aplicar, en orden, las migraciones que ahora están en supabase/archivo/ (producción ya las tiene).
-- No se aplica en producción: sirve para las pruebas (npm run test:db) y para armar una base nueva.
-- Las migraciones nuevas van después de esta, como siempre.

-- Los permisos de cada objeto van explícitos más abajo: mientras se crean, nada recibe permisos por defecto
-- (al final, pg_dump vuelve a poner los permisos por defecto vigentes).
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: extensions; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA extensions;


--
-- Name: private; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA private;


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'owner',
    'organizador',
    'rrpp',
    'puerta',
    'barra',
    'cliente',
    'invitado'
);


--
-- Name: cash_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.cash_kind AS ENUM (
    'venta',
    'rendicion',
    'entrega',
    'ajuste'
);


--
-- Name: commission_beneficiary; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.commission_beneficiary AS ENUM (
    'rrpp',
    'organizador'
);


--
-- Name: commission_calc; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.commission_calc AS ENUM (
    'porcentaje',
    'fijo_por_entrada'
);


--
-- Name: commission_channel; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.commission_channel AS ENUM (
    'online',
    'efectivo',
    'ambas'
);


--
-- Name: event_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.event_status AS ENUM (
    'borrador',
    'en_venta',
    'agotado',
    'finalizado',
    'pausada'
);


--
-- Name: guest_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.guest_kind AS ENUM (
    'free',
    'descuento',
    'free_consumicion'
);


--
-- Name: order_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.order_status AS ENUM (
    'pendiente',
    'pagada',
    'expirada',
    'reembolsada',
    'anulada'
);


--
-- Name: sale_channel; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.sale_channel AS ENUM (
    'online',
    'efectivo',
    'puerta'
);


--
-- Name: ticket_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.ticket_kind AS ENUM (
    'general',
    'barra',
    'vip',
    'mesa'
);


--
-- Name: ticket_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.ticket_status AS ENUM (
    'valida',
    'usada',
    'anulada'
);


--
-- Name: account_delete_blockers(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.account_delete_blockers(p_user uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_p profiles; v jsonb := '[]'::jsonb;
begin
  select * into v_p from profiles where id = p_user;
  if not found then return jsonb_build_array(jsonb_build_object('code', 'no_existe', 'text', 'Esa cuenta ya no existe.')); end if;
  if p_user = private.deleted_account_id() then
    return jsonb_build_array(jsonb_build_object('code', 'cuenta_eliminada', 'text', 'Es la cuenta que guarda lo borrado.'));
  end if;
  if exists (select 1 from event_roles where user_id = p_user and role = 'owner' and active) then
    v := v || jsonb_build_object('code', 'dueno', 'text', 'Es dueño de una fecha: primero hay que sacarle ese rol.');
  end if;
  if exists (select 1 from bar_shifts where user_id = p_user and closed_at is null) then
    v := v || jsonb_build_object('code', 'caja', 'text', 'Tiene una caja de barra abierta.');
  end if;
  if exists (select 1 from tickets t join wallets w on w.id = t.wallet_id join events e on e.id = t.event_id
              where t.owner_id = p_user and w.balance > 0 and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null)) then
    v := v || jsonb_build_object('code', 'saldo', 'text', 'Tiene saldo para la barra sin usar.');
  end if;
  if exists (select 1 from orders where buyer_id = p_user and status = 'pagada' and contract_total is not null and contract_total > total + balance_paid) then
    v := v || jsonb_build_object('code', 'sena', 'text', 'Tiene una seña con saldo por pagar.');
  end if;
  if exists (select 1 from orders where buyer_id = p_user and status = 'pendiente') then
    v := v || jsonb_build_object('code', 'compra', 'text', 'Tiene una compra esperando el pago.');
  end if;
  if exists (select 1 from tickets t join events e on e.id = t.event_id
              where t.status = 'valida' and t.id in (select private.account_tickets(p_user))
                and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null) and e.starts_at > now() - interval '18 hours') then
    v := v || jsonb_build_object('code', 'entradas', 'text', 'Tiene entradas para una fecha que todavía no pasó.');
  end if;
  if exists (select 1 from orders o join events e on e.id = o.event_id
              where o.promoter_id = p_user and o.status = 'pagada' and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null))
     or exists (select 1 from goal_awards a join promoter_goals g on g.id = a.goal_id join events e on e.id = g.event_id
                 where a.promoter_id = p_user and e.status <> 'finalizado' and (not e.is_sandbox or e.sandbox_closed_at is null))
     or exists (
       select 1 from events e
        where exists (select 1 from orders o where o.event_id = e.id and o.promoter_id = p_user)
          and coalesce((select sum(round(i.quantity * i.unit_price * tt.commission_pct / 100.0))
                          from orders o join order_items i on i.order_id = o.id join ticket_types tt on tt.id = i.ticket_type_id
                         where o.event_id = e.id and o.promoter_id = p_user and o.status = 'pagada' and tt.commission_pct is not null), 0)
            + coalesce((select sum(g.reward) from promoter_goals g
                         where g.event_id = e.id and (g.promoter_id is null or g.promoter_id = p_user)
                           and g.min_count <= (select count(*) from tickets t join orders o on o.id = t.order_id
                                                 where t.event_id = e.id and t.promoter_id = p_user and o.status = 'pagada' and t.status <> 'anulada')), 0)
            > coalesce((select sum(amount) from promoter_payouts where event_id = e.id and promoter_id = p_user), 0)) then
    v := v || jsonb_build_object('code', 'comision', 'text', 'Tiene comisiones o premios de pública sin liquidar.');
  end if;
  if exists (select 1 from cash_ledger where not reconciled and (promoter_id = p_user or organizer_id = p_user or "by" = p_user)) then
    v := v || jsonb_build_object('code', 'efectivo', 'text', 'Tiene efectivo a cargo sin rendir.');
  end if;
  if exists (select 1 from regret_requests where status = 'pendiente' and order_id in (select id from orders where buyer_id = p_user)) then
    v := v || jsonb_build_object('code', 'arrepentimiento', 'text', 'Tiene un pedido de arrepentimiento sin resolver.');
  end if;
  if exists (select 1 from goal_awards a where a.promoter_id = p_user
               and exists (select 1 from goal_awards b where b.goal_id = a.goal_id and b.promoter_id = private.deleted_account_id())) then
    v := v || jsonb_build_object('code', 'premio', 'text', 'Ya hay otra cuenta borrada con el mismo premio: avisá a quien mantiene el sistema.');
  end if;
  return v;
end $$;


--
-- Name: account_login_email(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.account_login_email(p_user uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select lower(btrim(coalesce((select email from auth.users where id = p_user), (select email from profiles where id = p_user), '')))
$$;


--
-- Name: account_orders(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.account_orders(p_user uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select o.id from orders o
   where o.buyer_id = p_user
      or (nullif(private.account_login_email(p_user), '') is not null and lower(o.buyer_email) = private.account_login_email(p_user))
$$;


--
-- Name: account_reassign_only(jsonb, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.account_reassign_only(p_old jsonb, p_new jsonb) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select coalesce(current_setting('mc.borrando_cuenta', true), '') <> ''
     and not exists (
       select 1 from jsonb_each(p_new) n
        where n.key <> 'updated_at' and (p_old -> n.key) is distinct from n.value
          and not (
            ((p_old ->> n.key) = current_setting('mc.borrando_cuenta', true) and (n.value #>> '{}') = private.deleted_account_id()::text)
            or (n.key in ('holder_name', 'holder_dni') and (n.value #>> '{}') in ('Cuenta eliminada', '0'))
          ))
$$;


--
-- Name: account_tickets(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.account_tickets(p_user uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select t.id from tickets t
   where t.owner_id = p_user
      or (t.owner_id is null and t.order_id in (select private.account_orders(p_user)))
      or (nullif(private.account_login_email(p_user), '') is not null and lower(t.holder_email) = private.account_login_email(p_user))
$$;


--
-- Name: anonymize_and_detach_user(uuid, uuid, uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.anonymize_and_detach_user(p_user uuid, p_actor uuid DEFAULT NULL::uuid, p_event uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  v_p profiles; v_ph uuid; v_block jsonb; v_mail text; v_new_mail text; v_tag text;
  v_tickets uuid[]; v_order_ids uuid[]; v_values text[]; v_orders int := 0; v_tix int := 0; r record;
begin
  if p_user is null then raise exception 'Falta la cuenta a borrar.' using errcode = '22023'; end if;
  if p_user = private.deleted_account_id() then raise exception 'Esa es la cuenta que guarda lo borrado: no se borra.' using errcode = '22023'; end if;
  select * into v_p from profiles where id = p_user for update;
  if not found then raise exception 'Esa cuenta ya no existe.' using errcode = 'P0002'; end if;
  v_ph := private.ensure_deleted_account();
  -- Que ninguna caja se abra mientras tanto (bar_sales/bar_shifts nuevas se cuelgan de este perfil).
  perform 1 from bar_shifts where user_id = p_user for update;

  v_block := private.account_delete_blockers(p_user);
  if jsonb_array_length(v_block) > 0 then
    raise exception 'No se puede borrar la cuenta: %', (select string_agg(x ->> 'text', ' ') from jsonb_array_elements(v_block) x)
      using errcode = '23514';
  end if;

  v_mail := nullif(private.account_login_email(p_user), '');
  v_tag := left(replace(p_user::text, '-', ''), 12);
  v_new_mail := 'eliminado+' || v_tag || '@invalid';   -- sin punto: los mails nunca se encolan a esta dirección
  perform set_config('mc.borrando_cuenta', p_user::text, true);
  perform set_config('mc.copiando_fecha', '1', true);  -- nada de esto se copia a otras fechas

  -- a) Datos personales, solo de lo que es de la cuenta (ver account_tickets). Antes de reapuntar, para encontrarlo.
  select coalesce(array_agg(x), '{}') into v_order_ids from private.account_orders(p_user) x;
  select coalesce(array_agg(x), '{}') into v_tickets from private.account_tickets(p_user) x;
  -- Lo exacto que figuraba en sus compras y entradas (para limpiar su historial; solo textos de 5 o más letras).
  select coalesce(array_agg(distinct v) filter (where length(v) >= 5), '{}') into v_values from (
    select btrim(buyer_name) v from orders where id = any(v_order_ids) union all select btrim(buyer_dni) from orders where id = any(v_order_ids)
    union all select lower(btrim(buyer_email)) from orders where id = any(v_order_ids)
    union all select btrim(holder_name) from tickets where id = any(v_tickets) union all select btrim(holder_dni) from tickets where id = any(v_tickets)
    union all select lower(btrim(holder_email)) from tickets where id = any(v_tickets) and holder_email is not null) x
   where v is not null and v not in ('Cuenta eliminada');
  v_values := array_append(v_values, v_mail);

  update orders set buyer_name = 'Cuenta eliminada', buyer_dni = '0', buyer_email = v_new_mail where id = any(v_order_ids);
  get diagnostics v_orders = row_count;
  update tickets set holder_name = 'Cuenta eliminada', holder_dni = '0', holder_email = v_new_mail where id = any(v_tickets);
  get diagnostics v_tix = row_count;
  update qr_scans set holder_name = 'Cuenta eliminada', holder_dni = '0'
   where ticket_id = any(v_tickets) and (holder_name is distinct from 'Cuenta eliminada' or holder_dni is distinct from '0');
  -- Arrepentimientos de sus compras (el mail de un arrepentimiento lo escribe cualquiera: no sirve de llave).
  update regret_requests set name = 'Cuenta eliminada', dni = '0', email = v_new_mail where order_id = any(v_order_ids);
  update mail_outbox set to_email = v_new_mail,
         status = case when status in ('pendiente', 'error') then 'omitido' else status end,
         last_error = case when status in ('pendiente', 'error') then 'Cuenta eliminada' else last_error end
   where (v_mail is not null and lower(to_email) = v_mail) or order_id = any(v_order_ids);
  update event_invitations set email = v_new_mail, name = '', revoked_at = case when accepted_at is null then coalesce(revoked_at, now()) else revoked_at end
   where v_mail is not null and lower(email) = v_mail;
  update event_reminders set recipient_email = v_new_mail,
         cancelled_at = case when completed_at is null then coalesce(cancelled_at, now()) else cancelled_at end
   where v_mail is not null and lower(recipient_email) = v_mail;
  -- Pagos de Mercado Pago de sus compras (o pagados con su mail de login): sin pagador. En el detalle (el pago crudo
  -- de MP de las transferencias) se sacan las claves con datos de quien pagó.
  update mp_payments set payer_name = 'Cuenta eliminada', payer_email = v_new_mail,
         detail = case when detail is null then null
                       else (detail - 'payer' - 'card' - 'additional_info') #- '{point_of_interaction,transaction_data,bank_info,payer}' end
   where id in (select mp_payment_id from orders where id = any(v_order_ids) and mp_payment_id is not null)
      or external_reference in (select id::text from orders where id = any(v_order_ids)
                                union select short_code from orders where id = any(v_order_ids) and short_code is not null)
      or (v_mail is not null and lower(payer_email) = v_mail);
  -- Mails que mandó a la casilla de la fiesta: sin remitente ni texto (los adjuntos quedan: pueden ser comprobantes).
  if v_mail is not null then
    update inbound_emails set sender = v_new_mail, text_body = '', html_body = null, subject = '(cuenta eliminada)'
     where position(v_mail in lower(sender)) > 0;
  end if;
  update sandbox_accounts set email = v_new_mail, name = 'Cuenta eliminada', password = '' where user_id = p_user;
  update page_events set user_id = null where user_id = p_user;
  -- Historial: solo las filas de la cuenta (lo que hizo o lo que es sobre ella o sus compras), y solo su mail y los
  -- valores exactos de sus compras y entradas. Nunca el nombre del perfil.
  update audit_log set detail = private.scrub_json(detail, v_values, 'Cuenta eliminada')
   where actor_id = p_user or entity_id = p_user::text or entity_id = any(array(select x::text from unnest(v_order_ids) x))
      or entity_id = any(array(select x::text from unnest(v_tickets) x));

  -- d) El perfil queda sin datos (antes de reapuntar: con la marca puesta, cambiar el mail no dispara nada; el login
  --    lo borra la edge function y el perfil se va por cascade)
  update profiles set name = 'Cuenta eliminada', email = v_new_mail, dni = '', phone = null, birth_date = null, marketing_opt_in = false
   where id = p_user;

  -- b) Lo que es configuración de la persona (no historia): se saca
  delete from guest_access where user_id = p_user;
  update event_roles set parent_id = null where parent_id = p_user;
  update event_invitations set parent_id = null where parent_id = p_user;

  -- c) Toda referencia que frena el borrado del perfil pasa a "Cuenta eliminada" (las FKs con cascade se van solas:
  --    sus roles, sus códigos de pública y sus avisos al celular).
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass and c.confdeltype <> 'c' and cardinality(c.conkey) = 1
  loop
    execute format('update %s set %I = $1 where %I = $2', r.tbl, r.col, r.col) using v_ph, p_user;
  end loop;
  -- …y las que guardan quién hizo algo sin FK (quedarían apuntando a nadie)
  for r in
    select c.table_name as tbl, c.column_name as col from information_schema.columns c
      join (values ('audit_log','actor_id'), ('bar_sales','void_requested_by'), ('bar_sales','voided_by'), ('bar_shifts','closed_by'),
                   ('bar_shifts','reviewed_by'), ('benefits','created_by'), ('guest_access','updated_by'), ('mp_payments','ignored_by'),
                   ('qr_scans','scanned_by'), ('recon_items','decided_by'), ('regret_requests','resolved_by'), ('sandbox_accounts','created_by'),
                   ('web_content','draft_by'), ('web_content','published_by'), ('web_versions','published_by'), ('bar_product_costs','updated_by'))
           l(t, k) on l.t = c.table_name and l.k = c.column_name
     where c.table_schema = 'public'
  loop
    execute format('update public.%I set %I = $1 where %I = $2', r.tbl, r.col, r.col) using v_ph, p_user;
  end loop;

  perform set_config('mc.borrando_cuenta', '', true);
  perform set_config('mc.copiando_fecha', '', true);

  -- e) Registro sin datos personales
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values ((select id from events where id = p_event), p_actor, 'cuenta.borrada', 'profiles', p_user::text,
          jsonb_build_object('quien', case when p_actor = p_user then 'la persona' else 'un dueño' end, 'compras', v_orders, 'entradas', v_tix));
  return jsonb_build_object('ok', true, 'compras', v_orders, 'entradas', v_tix);
end $_$;


--
-- Name: apply_invitations(uuid, text, uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.apply_invitations(p_user uuid, p_email text, p_event uuid DEFAULT NULL::uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare inv record; v_name text; v_code text; n int:=0;
begin
select name into v_name from profiles where id=p_user;
for inv in select * from event_invitations where email=lower(btrim(p_email)) and accepted_at is null and revoked_at is null and (p_event is null or event_id=p_event) for update loop
insert into event_roles(user_id,event_id,role,parent_id,active) values(p_user,inv.event_id,inv.role,inv.parent_id,true)
on conflict(user_id,event_id,role) do update set active=true,parent_id=coalesce(excluded.parent_id,event_roles.parent_id);
if inv.role in ('rrpp','organizador') and not exists(select 1 from promoters where user_id=p_user and event_id=inv.event_id) then
v_code:=private.unique_promoter_code(inv.event_id,coalesce(nullif(v_name,''),nullif(inv.name,''),split_part(p_email,'@',1)));
insert into promoters(user_id,event_id,code,slug,can_sell) values(p_user,inv.event_id,v_code,lower(v_code),inv.role='organizador');
end if;
update event_invitations set accepted_at=now(),accepted_user=p_user where id=inv.id;
n:=n+1;
end loop;
return n;
end $$;


--
-- Name: archive_legacy_hidden_types(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.archive_legacy_hidden_types() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare n int;
begin
  update public.ticket_types t
  set archived_at = coalesce(t.updated_at, now()), active = false, sellable = false
  where t.archived_at is null and t.active = false and t.sellable = false
    and (lower(btrim(t.name)) = 'free pass'
      or exists (select 1 from public.order_items oi where oi.ticket_type_id = t.id)
      or exists (select 1 from public.tickets tk where tk.ticket_type_id = t.id));
  get diagnostics n = row_count;
  return n;
end $$;


--
-- Name: arreglar_tildes_en_funciones(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.arreglar_tildes_en_funciones() RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'public', 'extensions'
    AS $$
declare r record; v text; fixed text; tok text; n int := 0;
begin
  for r in select p.oid::regprocedure as sig
             from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname in ('public', 'private') and p.prokind = 'f' and p.proname <> 'arreglar_tildes_en_funciones'
              and p.prosrc ~ '[ÃÂ][^[:ascii:]]' loop
    v := pg_get_functiondef(r.sig);
    fixed := v;
    for tok in select distinct (regexp_matches(v, '([ÃÂ][^[:ascii:]])', 'g'))[1] loop
      begin
        fixed := replace(fixed, tok, convert_from(convert_to(tok, 'WIN1252'), 'UTF8'));
      exception when others then null;   -- no es una tilde rota: se deja como está
      end;
    end loop;
    if fixed <> v then execute fixed; n := n + 1; end if;
  end loop;
  return n;
end $$;


--
-- Name: audit(uuid, text, text, text, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.audit(p_event uuid, p_action text, p_entity text, p_entity_id text, p_detail jsonb) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_detail, '{}'));
$$;


--
-- Name: auto_confirm_transfers(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.auto_confirm_transfers(p_event uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare p mp_payments; v_who jsonb; v_o orders; v_r text; n int := 0;
begin
  if private.is_sandbox(p_event) then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('recon:transferencias', 0));
  for p in select * from mp_payments m
    where m.operation_type = 'money_transfer' and m.status = 'approved' and m.ignored_at is null
      and coalesce(m.date_approved, m.date_created) > now() - interval '3 days'
      and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
    order by coalesce(m.date_approved, m.date_created)
  loop
    v_who := private.incoming_transfer_from(p);
    continue when v_who is null or (v_who->>'dni' is null and v_who->>'email' is null);
    select o.* into v_o from orders o join events e on e.id = o.event_id and not e.is_sandbox
     where o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pendiente'
       and o.total = round(p.amount)
       and o.created_at <= coalesce(p.date_approved, p.date_created) + interval '5 minutes'
       and ((v_who->>'dni' is not null and ltrim(regexp_replace(coalesce(o.buyer_dni, ''), '\D', '', 'g'), '0') = v_who->>'dni')
         or (v_who->>'email' is not null and lower(btrim(coalesce(o.buyer_email, ''))) = v_who->>'email'))
     order by o.created_at
     limit 1
     for update of o skip locked;
    continue when not found;
    v_r := confirm_mp_payment(v_o.id, 'TR-' || v_o.short_code, 'approved', v_o.total, 'ARS');
    insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
      values ('orden', v_o.id, v_o.event_id, 'conciliada', p.id, 'auto', 'Transferencia confirmada sola por DNI y monto.', now(), now())
      on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto',
        note = excluded.note, checked_at = now(), matched_at = now();
    insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'transferencia.confirmada_sola', 'orders', v_o.id::text,
        jsonb_build_object('resultado', v_r, 'total', v_o.total, 'pago_mp', p.id, 'por', case when v_who->>'dni' is not null then 'dni' else 'mail' end));
    n := n + 1;
  end loop;
  return n;
end $$;


--
-- Name: bar_apply_void(uuid, text, uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_apply_void(p_sale uuid, p_reason text, p_requested_by uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_s bar_sales;
begin
  select * into v_s from bar_sales where id = p_sale for update;
  if not found or v_s.voided_at is not null then return; end if;
  update bar_sales set voided_at = now(), voided_by = auth.uid(), void_reason = p_reason, void_requested_by = p_requested_by where id = v_s.id;
  if v_s.from_wallet > 0 then
    update wallets set balance = balance + v_s.from_wallet where id = v_s.wallet_id;
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (v_s.wallet_id, v_s.from_wallet, 'ajuste', v_s.id, auth.uid());
  end if;
  if v_s.perk_link is not null then update benefit_links set used_at = null, used_sale = null where id = v_s.perk_link; end if;
  perform private.audit(v_s.event_id, 'barra.venta_anulada', 'bar_sales', v_s.id::text,
    jsonb_build_object('motivo', p_reason, 'total', v_s.total, 'efectivo', case when v_s.extra_method = 'efectivo' then v_s.paid_extra else 0 end,
                       'vendedor', v_s."by", 'pedida_por', p_requested_by));
end $$;


--
-- Name: bar_closing_immutable(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_closing_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  raise exception 'Los cierres de caja no se pueden modificar' using errcode = '23514';
end $$;


--
-- Name: bar_live_ok(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_live_ok(p_topic text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(p_topic like 'bar:%' and exists (
    select 1 from bar_shifts s
     where s.id::text = substring(p_topic from 5) and s.closed_at is null
       and (private.has_role(s.event_id, 'barra') or private.is_owner(s.event_id))
  ), false)
$$;


--
-- Name: bar_lookup_v2_core(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_lookup_v2_core(p_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb;
begin
  v := public.bar_lookup(p_token);
  if not (v->>'ok')::boolean then return v; end if;
  return v || jsonb_build_object('perks', private.ticket_perks((v->>'ticket_id')::uuid), 'dni', (select t.holder_dni from tickets t where t.id = (v->>'ticket_id')::uuid));
end $$;


--
-- Name: bar_sale_accept(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_sale_accept() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.event_id::text || ':' || new.station, 0));
  new.accepted_at := clock_timestamp();
  return new;
end $$;


--
-- Name: bar_sale_shift(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_sale_shift() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_shift uuid;
begin
  select id into v_shift from bar_shifts where event_id = new.event_id and user_id = new."by" and closed_at is null for share;
  if v_shift is null then raise exception 'Abrí tu caja antes de cobrar.' using errcode = '22023'; end if;
  new.shift_id := v_shift;
  return new;
end $$;


--
-- Name: bar_shift_expected(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_shift_expected(p_shift uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select s.opening_float
    + coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'efectivo' and voided_at is null), 0)
    - coalesce((select sum(amount) from bar_withdrawals where shift_id = s.id), 0)
  from bar_shifts s where s.id = p_shift;
$$;


--
-- Name: bar_shift_guard(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_shift_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'UPDATE' and private.account_reassign_only(to_jsonb(old), to_jsonb(new)) then return new; end if;
  if tg_op = 'DELETE' then raise exception 'Las cajas no se borran' using errcode = '23514'; end if;
  if new.user_id <> old.user_id or new.event_id <> old.event_id or new.opening_float <> old.opening_float
     or new.opened_at <> old.opened_at or new.open_ref <> old.open_ref or new.station <> old.station then
    raise exception 'El fondo y los datos de apertura de una caja no se modifican' using errcode = '23514';
  end if;
  if old.closed_at is not null and (new.closed_at is distinct from old.closed_at or new.counted_cash is distinct from old.counted_cash
     or new.expected_cash is distinct from old.expected_cash or new.difference is distinct from old.difference
     or new.cash_sales is distinct from old.cash_sales or new.withdrawals is distinct from old.withdrawals
     or new.close_note is distinct from old.close_note or new.closed_by is distinct from old.closed_by) then
    raise exception 'Una caja cerrada no se puede modificar' using errcode = '23514';
  end if;
  return new;
end $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: bar_shifts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bar_shifts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    station text NOT NULL,
    opening_float integer NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    client_opened_at timestamp with time zone,
    open_ref uuid NOT NULL,
    closed_at timestamp with time zone,
    closed_by uuid,
    counted_cash integer,
    expected_cash integer,
    difference integer,
    cash_sales integer,
    withdrawals integer,
    close_note text,
    review_note text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    CONSTRAINT bar_shifts_counted_cash_check CHECK ((counted_cash >= 0)),
    CONSTRAINT bar_shifts_opening_float_check CHECK ((opening_float >= 0)),
    CONSTRAINT bar_shifts_station_check CHECK (((btrim(station) <> ''::text) AND (length(station) <= 40)))
);


--
-- Name: bar_shift_json(public.bar_shifts); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_shift_json(p_shift public.bar_shifts) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object('id', p_shift.id, 'user_id', p_shift.user_id, 'station', p_shift.station, 'opening_float', p_shift.opening_float,
    'opened_at', p_shift.opened_at, 'closed_at', p_shift.closed_at);
$$;


--
-- Name: bar_stock_guard(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_stock_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'UPDATE' and private.account_reassign_only(to_jsonb(old), to_jsonb(new)) then return new; end if;
  raise exception 'Los conteos de inventario no se modifican: cargá uno nuevo' using errcode = '23514';
end $$;


--
-- Name: bar_stock_rows(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bar_stock_rows(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(jsonb_agg(x order by x->>'categoria', x->>'nombre'), '[]'::jsonb) from (
    select jsonb_build_object('id', p.id, 'nombre', p.name, 'categoria', p.category, 'precio', p.price, 'unidades', p.stock_units,
      'apertura', ap.qty, 'apertura_a', ap.at, 'cierre', ci.qty, 'cierre_a', ci.at,
      'reposiciones', coalesce(rp.q, 0), 'mermas', coalesce(mm.q, 0), 'vendidas', coalesce(sv.q, 0),
      'deberia', case when ap.qty is null then null else ap.qty + coalesce(rp.q, 0) - coalesce(mm.q, 0) - coalesce(sv.q, 0) end,
      'faltan', case when ap.qty is null or ci.qty is null then null else ap.qty + coalesce(rp.q, 0) - coalesce(mm.q, 0) - coalesce(sv.q, 0) - ci.qty end) x
    from bar_products p
    left join lateral (select qty, at from bar_stock_counts where product_id = p.id and kind = 'apertura' order by at desc limit 1) ap on true
    left join lateral (select qty, at from bar_stock_counts where product_id = p.id and kind = 'cierre' order by at desc limit 1) ci on true
    left join lateral (select sum(qty)::int q from bar_stock_counts c where c.product_id = p.id and c.kind = 'reposicion'
      and ap.at is not null and c.at >= ap.at and c.at < coalesce(ci.at, 'infinity'::timestamptz)) rp on true
    left join lateral (select sum(qty)::int q from bar_stock_counts c where c.product_id = p.id and c.kind = 'merma'
      and ap.at is not null and c.at >= ap.at and c.at < coalesce(ci.at, 'infinity'::timestamptz)) mm on true
    left join lateral (select sum((i->>'quantity')::int * p.stock_units)::int q from bar_sales s, jsonb_array_elements(s.items) i
      where s.event_id = p_event and s.voided_at is null and (i->>'product_id')::uuid = p.id
        and ap.at is not null and s.at >= ap.at and s.at < coalesce(ci.at, 'infinity'::timestamptz)) sv on true
   where p.event_id = p_event and p.track_stock) t;
$$;


--
-- Name: block_sold_outside(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.block_sold_outside() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if exists (select 1 from ticket_types where id = new.ticket_type_id and sold_outside)
     and coalesce((select pay_method from orders where id = new.order_id), '') <> 'beneficio' then
    raise exception 'Esa mesa ya está vendida.' using errcode = '22023';
  end if;
  return new;
end $$;


--
-- Name: bucket_of(timestamp with time zone, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.bucket_of(p_at timestamp with time zone, p_bucket text) RETURNS timestamp with time zone
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  select case p_bucket
    when '15min' then date_bin('15 minutes', p_at, timestamptz '2000-01-01 00:00:00-03')
    when 'dia' then date_trunc('day', p_at at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires'
    else date_bin('1 hour', p_at, timestamptz '2000-01-01 00:00:00-03') end
$$;


--
-- Name: catalog_visible(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.catalog_visible(p_event uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select exists (select 1 from events e where e.id = p_event and e.status <> 'borrador')
      or exists (select 1 from event_roles r
                 where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role not in ('cliente', 'invitado'));
$$;


--
-- Name: changes_ok(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.changes_ok(p_topic text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(p_topic like 'cambios:%' and exists (
    select 1 from event_roles r
     where r.event_id::text = substring(p_topic from 9) and r.user_id = (select auth.uid()) and r.active and r.role not in ('cliente', 'invitado')
  ), false)
$$;


--
-- Name: client_event(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.client_event() RETURNS uuid
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
begin
  return nullif(current_setting('request.headers', true), '')::json->>'x-mc-evento';
exception when others then return null;
end $$;


--
-- Name: default_type_commission(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.default_type_commission() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if new.commission_pct is null and new.kind::text in ('mesa', 'vip') then new.commission_pct := 10; end if;
  return new;
end $$;


--
-- Name: deleted_account_id(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.deleted_account_id() RETURNS uuid
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$ select '00000000-0000-0000-0000-00000000dead'::uuid $$;


--
-- Name: deposit_due_at(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.deposit_due_at(p_event uuid) RETURNS timestamp with time zone
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_start timestamp; v_time time; v_date date;
begin
  select e.starts_at at time zone 'America/Argentina/Buenos_Aires',
         coalesce(nullif(e.settings->>'deposit_due_time','')::time,time '04:00')
    into v_start,v_time from events e where e.id=p_event;
  if v_start is null then raise exception 'Evento inexistente.'; end if;
  v_date:=v_start::date;
  if v_start::time>=v_time then v_date:=v_date+1; end if;
  return (v_date+v_time) at time zone 'America/Argentina/Buenos_Aires';
end $$;


--
-- Name: dni_of_cuil(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.dni_of_cuil(p_cuil text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
  select case when regexp_replace(coalesce(p_cuil, ''), '\D', '', 'g') ~ '^\d{11}$'
    then ltrim(substring(regexp_replace(p_cuil, '\D', '', 'g') from 3 for 8), '0') end
$_$;


--
-- Name: door_admit_core(uuid, text, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.door_admit_core(p_ticket uuid, p_gate text, p_device text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  return check_in(p_ticket, p_gate, p_device, false, now()) || jsonb_build_object('manual', true);
end $$;


--
-- Name: door_sync_core(jsonb, text, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.door_sync_core(p_items jsonb, p_gate text, p_device text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_item jsonb; v_res jsonb; v_ok int := 0; v_dup jsonb := '[]'; v_t tickets;
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    select * into v_t from tickets where id = (v_item->>'ticket_id')::uuid;
    if found and v_t.status = 'usada' and v_t.used_at = (v_item->>'at')::timestamptz then v_ok := v_ok + 1; continue; end if;
    v_res := check_in((v_item->>'ticket_id')::uuid, p_gate, p_device, true, (v_item->>'at')::timestamptz);
    if (v_res->>'ok')::boolean then v_ok := v_ok + 1;
    else v_dup := v_dup || jsonb_build_array(jsonb_build_object('ticket_id', v_item->>'ticket_id', 'reason', v_res->>'reason', 'name', v_res->>'name', 'used_at', v_res->>'used_at'));
    end if;
  end loop;
  return jsonb_build_object('ok', v_ok, 'conflicts', v_dup);
end $$;


--
-- Name: enforce_capacity(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.enforce_capacity() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_event uuid; v_sector text; v_cap int; v_sector_cap int; v_used int; v_sector_used int; v_settings jsonb;
begin
  if new.sold + new.reserved <= old.sold + old.reserved then return new; end if;
  select t.event_id, t.sector into v_event, v_sector from ticket_types t where t.id = new.ticket_type_id;
  select capacity, settings into v_cap, v_settings from events where id = v_event for update;
  select coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit), 0),
         coalesce(sum((case when b.id = new.id then new.sold + new.reserved else b.sold + b.reserved end) * t.people_per_unit) filter (where t.sector = v_sector), 0)
    into v_used, v_sector_used
    from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_event;
  if v_used > v_cap then raise exception 'No quedan lugares: se llegó al aforo del evento.' using errcode = '22023'; end if;
  v_sector_cap := nullif(v_settings->'sector_capacity'->>v_sector, '')::int;
  if v_sector_cap is not null and v_sector_used > v_sector_cap then
    raise exception 'No quedan lugares en %.', case v_sector when 'vip' then 'el VIP' else 'la sala' end using errcode = '22023';
  end if;
  return new;
end $$;


--
-- Name: enqueue_due_event_reminders(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.enqueue_due_event_reminders() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare n int := 0;
begin
  insert into mail_outbox(event_id, kind, to_email, ref_id, dedupe)
  select r.event_id, 'prueba', r.recipient_email, r.id, 'recordatorio:' || r.id
    from event_reminders r join events e on e.id = r.event_id
   where r.remind_at <= now() and r.completed_at is null and r.cancelled_at is null and r.queued_at is null
     and e.status <> 'finalizado'
  on conflict (dedupe) do nothing;
  get diagnostics n = row_count;
  update event_reminders r set queued_at = now()
   where r.queued_at is null and exists (select 1 from mail_outbox m where m.dedupe = 'recordatorio:' || r.id);
  if n > 0 then perform private.mail_kick(); end if;
  return n;
end $$;


--
-- Name: ensure_deleted_account(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.ensure_deleted_account() RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_id uuid := private.deleted_account_id();
begin
  if not exists (select 1 from auth.users where id = v_id) then
    insert into auth.users (id, email, raw_user_meta_data)
    values (v_id, 'cuenta-eliminada@invalid', jsonb_build_object('name', 'Cuenta eliminada'))
    on conflict (id) do nothing;
    if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'aud') then
      execute 'update auth.users set aud = ''authenticated'', role = ''authenticated'' where id = $1' using v_id;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'instance_id') then
      execute 'update auth.users set instance_id = ''00000000-0000-0000-0000-000000000000'' where id = $1 and instance_id is null' using v_id;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'banned_until') then
      execute 'update auth.users set banned_until = ''2999-01-01'' where id = $1' using v_id;
    end if;
  end if;
  insert into profiles (id, name, email, dni) values (v_id, 'Cuenta eliminada', 'cuenta-eliminada@invalid', '')
  on conflict (id) do update set name = 'Cuenta eliminada', dni = '', phone = null, birth_date = null, marketing_opt_in = false;
  return v_id;
end $_$;


--
-- Name: event_delete_block(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.event_delete_block(p_event uuid) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  v_ev events; n bigint; c record;
begin
  select * into v_ev from events where id = p_event;
  if not found then return 'Esa fecha ya no existe. Recargá la página.'; end if;
  if v_ev.is_sandbox then return 'Es la fiesta de prueba: se maneja desde Entorno de pruebas.'; end if;
  if not exists (select 1 from events where not is_sandbox and id <> p_event) then
    return 'Es la única fecha: tiene que quedar al menos una.';
  end if;
  -- Lo que tiene plata o historial, en el orden en que es más probable encontrarlo.
  for c in select * from (values
      (1, 'tickets', 'entrada emitida', 'entradas emitidas'),
      (2, 'orders', 'compra', 'compras'),
      (3, 'payment_attempts', 'intento de pago', 'intentos de pago'),
      (4, 'mp_payments', 'pago de Mercado Pago', 'pagos de Mercado Pago'),
      (5, 'outside_sales', 'cobro por fuera', 'cobros por fuera'),
      (6, 'bar_sales', 'venta de barra', 'ventas de barra'),
      (7, 'bar_shifts', 'caja de barra', 'cajas de barra'),
      (8, 'bar_closings', 'cierre de barra', 'cierres de barra'),
      (9, 'bar_withdrawals', 'retiro de caja', 'retiros de caja'),
      (10, 'bar_void_requests', 'pedido para deshacer una venta', 'pedidos para deshacer ventas'),
      (11, 'bar_stock_counts', 'conteo de inventario', 'conteos de inventario'),
      (12, 'cash_ledger', 'movimiento de caja', 'movimientos de caja'),
      (13, 'wallets', 'saldo de barra', 'saldos de barra'),
      (14, 'promoter_payouts', 'pago a una pública', 'pagos a públicas'),
      (15, 'qr_scans', 'QR escaneado', 'QR escaneados'),
      (16, 'checkins', 'ingreso', 'ingresos'),
      (17, 'regret_requests', 'pedido de arrepentimiento', 'pedidos de arrepentimiento'),
      (18, 'recon_items', 'pago conciliado', 'pagos conciliados'),
      -- Mails recibidos: pueden ser comprobantes de transferencias.
      (19, 'inbound_emails', 'mail recibido', 'mails recibidos')
    ) t(ord, tbl, one, many) order by ord
  loop
    execute format('select count(*) from public.%I where event_id = $1', c.tbl) into n using p_event;
    if n > 0 then
      return format('Tiene %s %s: no se puede borrar. Cerrá la venta u ocultala de la web.', n, case when n = 1 then c.one else c.many end);
    end if;
  end loop;
  select count(*) into n from goal_awards a join promoter_goals g on g.id = a.goal_id where g.event_id = p_event;
  if n > 0 then return format('Tiene %s %s: no se puede borrar.', n, case when n = 1 then 'premio de objetivo entregado' else 'premios de objetivos entregados' end); end if;
  select count(*) into n from benefit_links l
   where l.event_id = p_event and (l.claimed_by is not null or l.claimed_at is not null or l.redeemed_at is not null or l.used_at is not null or l.order_id is not null);
  if n > 0 then return format('Tiene %s %s: no se puede borrar.', n, case when n = 1 then 'regalo ya reclamado' else 'regalos ya reclamados' end); end if;
  if exists (select 1 from promoter_payouts p join benefits b on b.id = p.benefit_id where b.event_id = p_event) then
    return 'Tiene un pago a una pública en consumo: no se puede borrar.';
  end if;
  if exists (select 1 from guest_list where event_id = p_event and checked_in_at is not null) then
    return 'Ya entró gente de la lista: no se puede borrar.';
  end if;
  if exists (select 1 from order_items i join ticket_types t on t.id = i.ticket_type_id where t.event_id = p_event)
     or exists (select 1 from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event and (b.sold > 0 or b.reserved > 0)) then
    return 'Tiene entradas vendidas o reservadas: no se puede borrar. Cerrá la venta u ocultala de la web.';
  end if;
  return null;
end $_$;


--
-- Name: event_end(timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.event_end(p_start timestamp with time zone, p_end timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select coalesce(p_end, p_start + interval '18 hours')
$$;


--
-- Name: event_snapshot(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.event_snapshot(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select jsonb_build_object(
    'tomado', now(),
    'evento', p_event,
    'events',            (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from events x where x.id = p_event),
    'ticket_types',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from ticket_types x where x.event_id = p_event),
    'batches',           (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'promoters',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from promoters x where x.event_id = p_event),
    'orders',            (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from orders x where x.event_id = p_event),
    'order_items',       (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from order_items i join orders o on o.id = i.order_id where o.event_id = p_event),
    'payment_attempts',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from payment_attempts x where x.event_id = p_event),
    'tickets',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from tickets x where x.event_id = p_event),
    'wallets',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from wallets x where x.event_id = p_event),
    'wallet_txns',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event),
    'guest_list',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from guest_list x where x.event_id = p_event),
    'checkins',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from checkins x where x.event_id = p_event),
    'cash_ledger',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from cash_ledger x where x.event_id = p_event),
    'bar_products',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from bar_products x where x.event_id = p_event),
    'bar_sales',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from bar_sales x where x.event_id = p_event),
    'bar_closings',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from bar_closings x where x.event_id = p_event),
    'commission_rules',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from commission_rules x where x.event_id = p_event),
    'coupons',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from coupons x where x.event_id = p_event),
    'promoter_goals',    (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from promoter_goals x where x.event_id = p_event),
    'promoter_payouts',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from promoter_payouts x where x.event_id = p_event),
    'benefits',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from benefits x where x.event_id = p_event),
    'benefit_links',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from benefit_links x where x.event_id = p_event),
    'event_roles',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from event_roles x where x.event_id = p_event),
    'event_invitations', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from event_invitations x where x.event_id = p_event),
    'blacklist',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from blacklist x where x.event_id = p_event),
    'regret_requests',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from regret_requests x where x.event_id = p_event),
    'mail_outbox',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from mail_outbox x where x.event_id = p_event),
    'audit_log',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from audit_log x where x.event_id = p_event),
    'profiles',          (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from profiles p where
      exists (select 1 from event_roles r where r.user_id = p.id and r.event_id = p_event)
      or exists (select 1 from orders o where o.buyer_id = p.id and o.event_id = p_event)
      or exists (select 1 from benefit_links l where l.claimed_by = p.id and l.event_id = p_event))
  )
$$;


--
-- Name: failed_jobs_last_hour(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.failed_jobs_last_hour() RETURNS integer
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare n integer := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select count(*) from cron.job_run_details where status = 'failed' and start_time > now() - interval '1 hour'$q$ into n;
  end if;
  return n + (select count(*)::integer from private.tick_errors where at > now() - interval '1 hour');
end $_$;


--
-- Name: guest_access_of(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guest_access_of(p_event uuid, OUT scopes text[], OUT details text[]) RETURNS record
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not exists (select 1 from event_roles r
                  where r.event_id = p_event and r.user_id = (select auth.uid()) and r.role = 'invitado' and r.active) then
    return;
  end if;
  select g.scopes, g.details into scopes, details
    from guest_access g where g.event_id = p_event and g.user_id = (select auth.uid());
  scopes := coalesce(scopes, '{}');
  details := array(select d from unnest(private.guest_details_all()) with ordinality a(d, i)
                    where d = any(coalesce(details, '{}'))
                      and private.guest_detail_scope(d) = any(scopes)
                      and (d <> 'barra_pagos' or 'barra_plata' = any(coalesce(details, '{}')))
                    order by i);
end $$;


--
-- Name: guest_detail_scope(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guest_detail_scope(p_detail text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  select case when p_detail like 'comp\_%' then 'compradores' else split_part(p_detail, '_', 1) end
$$;


--
-- Name: guest_details_all(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guest_details_all() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  select array['ventas_plata', 'ingreso_hora', 'ingreso_puertas', 'barra_plata', 'barra_pagos', 'barra_productos',
               'barra_detalle', 'comp_nombre', 'comp_dni', 'comp_mail', 'comp_tel']::text[]
$$;


--
-- Name: guest_reset_scopes(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guest_reset_scopes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.role = 'invitado' and new.active and (tg_op = 'INSERT' or not old.active) then
    update guest_access set scopes = '{}', details = '{}', updated_at = now(), updated_by = auth.uid()
     where event_id = new.event_id and user_id = new.user_id and (scopes <> '{}' or details <> '{}');
  end if;
  return new;
end $$;


--
-- Name: guest_scopes(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guest_scopes(p_event uuid) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case when exists (select 1 from event_roles r
                            where r.event_id = p_event and r.user_id = (select auth.uid()) and r.role = 'invitado' and r.active)
    then coalesce((select g.scopes from guest_access g where g.event_id = p_event and g.user_id = (select auth.uid())), '{}'::text[])
  end
$$;


--
-- Name: has_role(uuid, public.app_role); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.has_role(p_event uuid, p_role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select exists (select 1 from event_roles
                 where user_id = auth.uid() and event_id = p_event and role = p_role and active);
$$;


--
-- Name: health_check(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.health_check() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
declare p record; v_out jsonb := '[]'::jsonb; v_sent boolean; v_failed integer;
begin
  for p in
    select * from private.health_problems()
    union all
    select 'tareas_fallando:' || e.id, e.id, '⚠️ Tareas automáticas fallando',
           v_failed_n || ' tarea(s) programadas fallaron en la última hora (mails, reservas, avisos o conciliación).', '/panel/developer'
      from (select private.failed_jobs_last_hour() as v_failed_n) j
      cross join events e
     where j.v_failed_n >= 3 and not e.is_sandbox and e.status = 'en_venta'
  loop
    v_sent := false;
    if not exists (select 1 from health_alerts a where a.key = p.key and a.last_sent > now() - interval '6 hours') then
      insert into push_outbox (event_id, title, body, url) values (p.event_id, p.title, p.body, p.url);
      insert into health_alerts (key, event_id, last_sent, detail) values (p.key, p.event_id, now(), p.body)
        on conflict (key) do update set last_sent = excluded.last_sent, detail = excluded.detail, event_id = excluded.event_id;
      v_sent := true;
    end if;
    v_out := v_out || jsonb_build_object('key', p.key, 'detalle', p.body, 'avisado', v_sent);
  end loop;
  return v_out;
end $$;


--
-- Name: health_problems(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.health_problems() RETURNS TABLE(key text, event_id uuid, title text, body text, url text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
  with fiestas as (
    select e.id, e.status from events e where not e.is_sandbox
  )
  -- 1. Pagadas sin QR (la compra se cobró y no tiene entradas).
  select 'pagadas_sin_qr:' || o.event_id, o.event_id, '⚠️ Compras pagadas sin QR',
         count(*) || ' compra(s) cobradas hace más de 10 minutos no tienen entradas. Revisá Ventas.', '/panel/ventas'
    from orders o join fiestas f on f.id = o.event_id
   where o.status = 'pagada' and o.paid_at < now() - interval '10 minutes' and o.paid_at > now() - interval '7 days'
     and not exists (select 1 from tickets t where t.order_id = o.id)
   group by o.event_id
  union all
  -- 2. Reservas vencidas que no se liberaron (la tarea "liberar-reservas" no está corriendo).
  select 'reservas_trabadas:' || o.event_id, o.event_id, '⚠️ Reservas sin liberar',
         count(*) || ' reserva(s) vencidas hace más de 20 minutos siguen reteniendo lugares.', '/panel/ventas'
    from orders o join fiestas f on f.id = o.event_id
   where o.status = 'pendiente' and o.reserved_until < now() - interval '20 minutes' and o.reserved_until > now() - interval '3 days'
     and o.transfer_reported_at is null
   group by o.event_id
  union all
  -- 3. Mails trabados (en cola hace más de 30 minutos) o con error en el último día.
  select 'mails:' || m.event_id, m.event_id, '⚠️ Mails sin salir',
         count(*) filter (where m.status in ('pendiente', 'enviando')) || ' en cola hace más de 30 min · ' ||
         count(*) filter (where m.status = 'error') || ' con error. El QR igual está en Mi cuenta.', '/panel/bandeja'
    from mail_outbox m join fiestas f on f.id = m.event_id
   where (m.status in ('pendiente', 'enviando') and m.created_at < now() - interval '30 minutes' and m.created_at > now() - interval '3 days')
      or (m.status = 'error' and m.created_at > now() - interval '1 day')
   group by m.event_id
  union all
  -- 4. Conciliación detenida con la venta abierta (las compras con tarjeta tardan en confirmarse si el webhook falla).
  select 'conciliacion_detenida:' || f.id, f.id, '⚠️ La conciliación no corre',
         'No hubo conciliación con Mercado Pago en los últimos 20 minutos y la venta está abierta.', '/panel/transacciones'
    from fiestas f
   where f.status = 'en_venta'
     and not exists (select 1 from recon_runs r where r.started_at > now() - interval '20 minutes')
  union all
  -- 5. Pagos con error de conciliación en el último día.
  select 'conciliacion_errores:' || i.event_id, i.event_id, '⚠️ Pagos para revisar',
         count(*) || ' pago(s) no se pudieron unir solos a su compra. Revisá Transacciones.', '/panel/transacciones'
    from recon_items i join fiestas f on f.id = i.event_id
   where i.status = 'error' and i.checked_at > now() - interval '1 day'
   group by i.event_id
$$;


--
-- Name: mp_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mp_payments (
    id text NOT NULL,
    event_id uuid NOT NULL,
    status text NOT NULL,
    status_detail text,
    amount numeric(14,2) NOT NULL,
    net numeric(14,2),
    fee numeric(14,2) DEFAULT 0 NOT NULL,
    refunded numeric(14,2) DEFAULT 0 NOT NULL,
    operation_type text,
    payment_type text,
    payment_method text,
    external_reference text,
    description text,
    payer_name text,
    payer_email text,
    date_created timestamp with time zone,
    date_approved timestamp with time zone,
    fetched_at timestamp with time zone DEFAULT now() NOT NULL,
    ignored_at timestamp with time zone,
    ignored_by uuid,
    ignored_note text,
    detail jsonb
);


--
-- Name: incoming_transfer_from(public.mp_payments); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.incoming_transfer_from(p public.mp_payments) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  select case when p.operation_type = 'money_transfer' and p.status = 'approved'
              and p.detail ? 'collector_id' and coalesce(p.detail->>'collector_id', '') <> ''
              and coalesce(p.detail#>>'{payer,id}', '') <> coalesce(p.detail->>'collector_id', '')
    then jsonb_build_object(
      'dni', private.dni_of_cuil(p.detail#>>'{payer,identification,number}'),
      'email', lower(nullif(btrim(coalesce(p.detail#>>'{payer,email}', p.payer_email, '')), '')))
  end
$$;


--
-- Name: is_any_owner(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.is_any_owner() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from event_roles r join events e on e.id = r.event_id
                  where r.user_id = auth.uid() and r.role = 'owner' and r.active and not e.is_sandbox)
$$;


--
-- Name: is_bar_lead(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.is_bar_lead(p_event uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select private.is_owner(p_event) or exists (
    select 1 from event_roles where user_id = auth.uid() and event_id = p_event and role = 'barra' and active and bar_lead);
$$;


--
-- Name: is_owner(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.is_owner(p_event uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select private.has_role(p_event, 'owner');
$$;


--
-- Name: is_real_owner(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.is_real_owner(p_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from event_roles r join events e on e.id = r.event_id
                  where r.user_id = p_user and r.role = 'owner' and r.active and not e.is_sandbox)
$$;


--
-- Name: is_sandbox(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.is_sandbox(p_event uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select is_sandbox from events where id = p_event), false)
$$;


--
-- Name: issue_settled_order(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.issue_settled_order(p_order uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_i order_items; v_t ticket_types; v_b batches; v_ticket tickets;
  v_w uuid; v_shared uuid; v_leader uuid; v_id uuid; v_credit int; v_people int;
  n int; m int; v_first text; v_tid uuid; v_settled boolean;
begin
  select * into v_o from orders where id=p_order for update;
  if not found or v_o.status<>'pagada' then return; end if;
  v_settled:=coalesce(v_o.contract_total,v_o.total)<=v_o.total+v_o.balance_paid;

  if not exists(select 1 from tickets where order_id=p_order) then
    v_first:=split_part(v_o.buyer_name,' ',1);
    for v_tid in select distinct ticket_type_id from order_items where order_id=p_order loop
      select * into v_t from ticket_types where id=v_tid;
      v_shared:=null; v_leader:=null; n:=0;
      select coalesce(sum(i.quantity*coalesce(b.bar_credit,v_t.bar_credit)),0),sum(i.quantity*v_t.people_per_unit)
        into v_credit,v_people from order_items i join batches b on b.id=i.batch_id
        where i.order_id=p_order and i.ticket_type_id=v_tid;
      if v_settled and v_credit>0 and (v_t.group_pass or v_t.kind='mesa') then
        insert into wallets(event_id,label,initial,balance)
          values(v_o.event_id,case when v_t.kind='mesa' then v_t.name||' · '||v_o.buyer_name else v_o.buyer_name end,v_credit,v_credit)
          returning id into v_shared;
      end if;
      for v_i in select * from order_items where order_id=p_order and ticket_type_id=v_tid order by batch_id loop
        select * into v_b from batches where id=v_i.batch_id;
        for m in 1..v_i.quantity*v_t.people_per_unit loop
          n:=n+1; v_id:=gen_random_uuid();
          if v_t.group_pass then if n=1 then v_leader:=v_id; end if; else v_leader:=v_id; end if;
          v_w:=v_shared;
          if v_settled and v_w is null and coalesce(v_b.bar_credit,v_t.bar_credit)>0 then
            insert into wallets(event_id,label,initial,balance)
              values(v_o.event_id,v_o.buyer_name,coalesce(v_b.bar_credit,v_t.bar_credit),coalesce(v_b.bar_credit,v_t.bar_credit)) returning id into v_w;
          end if;
          insert into tickets(id,order_id,event_id,ticket_type_id,batch_id,owner_id,holder_name,holder_dni,holder_email,wallet_id,seat_role,promoter_id,pass_id)
          values(v_id,p_order,v_o.event_id,v_t.id,v_i.batch_id,v_o.buyer_id,
            case when n>1 and (v_t.group_pass or v_t.kind='mesa') then 'Acompañante '||(n-1)||' de '||v_first else v_o.buyer_name end,
            case when n>1 and (v_t.group_pass or v_t.kind='mesa') then '—' else v_o.buyer_dni end,
            v_o.buyer_email,v_w,case when v_t.kind='mesa' or (v_t.group_pass and v_people>1) then case when n=1 then 'titular' else 'invitado' end end,
            v_o.promoter_id,v_leader);
        end loop;
      end loop;
    end loop;
    return;
  end if;

  -- Al completar el saldo no se recrean QR: solamente se habilita su consumo.
  if not v_settled then return; end if;
  for v_tid in select distinct ticket_type_id from tickets where order_id=p_order and wallet_id is null loop
    select * into v_t from ticket_types where id=v_tid;
    if v_t.group_pass or v_t.kind='mesa' then
      select coalesce(sum(i.quantity*coalesce(b.bar_credit,v_t.bar_credit)),0)
        into v_credit from order_items i join batches b on b.id=i.batch_id
        where i.order_id=p_order and i.ticket_type_id=v_tid;
      if v_credit>0 then
        insert into wallets(event_id,label,initial,balance)
          values(v_o.event_id,case when v_t.kind='mesa' then v_t.name||' · '||v_o.buyer_name else v_o.buyer_name end,v_credit,v_credit)
          returning id into v_w;
        update tickets set wallet_id=v_w where order_id=p_order and ticket_type_id=v_tid and wallet_id is null;
      end if;
    else
      for v_ticket in select * from tickets where order_id=p_order and ticket_type_id=v_tid and wallet_id is null loop
        select * into v_b from batches where id=v_ticket.batch_id;
        v_credit:=coalesce(v_b.bar_credit,v_t.bar_credit);
        if v_credit>0 then
          insert into wallets(event_id,label,initial,balance) values(v_o.event_id,v_o.buyer_name,v_credit,v_credit) returning id into v_w;
          update tickets set wallet_id=v_w where id=v_ticket.id;
        end if;
      end loop;
    end if;
  end loop;
end $$;


--
-- Name: log_scan(text, text, uuid, jsonb, text, text, timestamp with time zone, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.log_scan(p_place text, p_action text, p_ticket uuid, p_res jsonb, p_gate text, p_device text, p_at timestamp with time zone DEFAULT now(), p_token text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_t tickets; v_event uuid; v_type text; v_vip boolean; v_bal int; v_due int; v_client uuid := private.client_event();
begin
  if p_ticket is not null then select * into v_t from tickets where id = p_ticket; end if;
  if v_t.id is null and p_token is not null then
    begin select * into v_t from tickets where id = split_part(btrim(p_token), '.', 2)::uuid; exception when others then null; end;
  end if;
  v_event := v_t.event_id;
  if v_event is null then
    select r.event_id into v_event from event_roles r join events e on e.id = r.event_id
     where r.user_id = auth.uid() and r.active and r.role::text in (case when p_place = 'barra' then 'barra' else 'puerta' end, 'owner')
     order by (r.event_id = v_client) desc nulls last, (r.event_id = private.tonight_event()) desc nulls last, (r.role::text = 'owner'),
              abs(extract(epoch from e.starts_at - now())), r.event_id
     limit 1;
  end if;
  if v_event is null then return; end if;
  if v_t.id is not null then
    select tt.name, tt.vip into v_type, v_vip from ticket_types tt where tt.id = v_t.ticket_type_id;
    select w.balance into v_bal from wallets w where w.id = v_t.wallet_id;
    select greatest(0, coalesce(o.contract_total, o.total) - o.total - o.balance_paid) into v_due from orders o where o.id = v_t.order_id;
  end if;
  insert into qr_scans (event_id, at, place, action, ok, reason, ticket_id, holder_name, holder_dni, ticket_type, vip, balance, balance_due,
    group_size, admitted, fixed_qr, gate, device, scanned_by, token_hint)
  values (v_event, coalesce(p_at, now()), p_place, p_action, coalesce((p_res->>'ok')::boolean, false),
    case when coalesce((p_res->>'ok')::boolean, false) then null else coalesce(p_res->>'reason', 'desconocido') end,
    v_t.id, coalesce(v_t.holder_name, p_res->>'name'), v_t.holder_dni, coalesce(v_type, p_res->>'type'), coalesce(v_vip, (p_res->>'vip')::boolean),
    coalesce((p_res->>'balance')::int, (p_res->>'wallet_balance')::int, v_bal), coalesce((p_res->>'balance_due')::int, v_due),
    (p_res->>'size')::int, (p_res->>'admitted')::int, (p_res->>'fijo')::boolean,
    left(p_gate, 60), left(p_device, 80), auth.uid(),
    case when not coalesce((p_res->>'ok')::boolean, false) and p_token is not null then left(btrim(p_token), 12) end);
exception when others then
  raise warning 'No se pudo anotar el escaneo: %', sqlerrm;
end $$;


--
-- Name: mail_enqueue(uuid, text, text, uuid, uuid, text, uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.mail_enqueue(p_event uuid, p_kind text, p_email text, p_order uuid, p_pass uuid, p_dedupe text, p_ref_id uuid DEFAULT NULL::uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_id uuid; v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then return false; end if;
  insert into mail_outbox(event_id, kind, to_email, order_id, pass_id, dedupe, ref_id)
    values(p_event, p_kind, v_email, p_order, p_pass, p_dedupe, p_ref_id)
    on conflict(dedupe) do nothing returning id into v_id;
  if v_id is not null then perform private.mail_kick(); end if;
  return v_id is not null;
end $_$;


--
-- Name: mail_kick(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.mail_kick() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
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


--
-- Name: mail_pass(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.mail_pass(p_lead uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select jsonb_build_object('holder',l.holder_name,'type',tt.name,'vip',tt.vip,'kind',tt.kind::text,'detail',coalesce(tt.detail,''),
    'people',(select count(*) from tickets m where coalesce(m.pass_id,m.id)=l.id and m.status='valida'),
    'until',b.entry_until,'credit',coalesce(w.balance,0),'token',private.qr_static(l.id))
  from tickets l join ticket_types tt on tt.id=l.ticket_type_id left join batches b on b.id=l.batch_id
    left join wallets w on w.id=l.wallet_id
  where l.id=p_lead and l.id=coalesce(l.pass_id,l.id) and l.status='valida'
$$;


--
-- Name: mail_tick(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.mail_tick() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  perform private.enqueue_due_event_reminders();
  if exists(select 1 from mail_outbox where status in ('pendiente','enviando') and next_try_at<=now())
     or exists(select 1 from private.mail_state where checked_at is null or checked_at<now()-interval '5 minutes') then
    perform private.mail_kick();
  end if;
end $$;


--
-- Name: mail_worker_token(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.mail_worker_token() RETURNS text
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select payload||'.'||encode(extensions.hmac(payload,s.worker_token,'sha256'),'hex')
  from private.mail_state s cross join lateral
    (select 'MCMAIL.'||floor(extract(epoch from clock_timestamp()))::bigint||'.'||encode(extensions.gen_random_bytes(16),'hex') as payload) p
  where s.id=1
$$;


--
-- Name: my_owned_events(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.my_owned_events() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select event_id from event_roles where user_id = (select auth.uid()) and role = 'owner' and active;
$$;


--
-- Name: my_staff_events(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.my_staff_events() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select event_id from event_roles where user_id = (select auth.uid()) and active
$$;


--
-- Name: my_team_events(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.my_team_events() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select event_id from event_roles
   -- Lista de roles permitidos (no de excluidos): un rol nuevo no gana acceso sin querer.
   where user_id = (select auth.uid()) and active and role::text in ('owner', 'organizador', 'rrpp', 'puerta', 'barra')
$$;


--
-- Name: new_short_code(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.new_short_code() RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_catalog'
    AS $$
declare v text;
begin
  loop
    v := 'MC-' || lpad((floor(random() * 100000))::int::text, 5, '0');
    exit when not exists (select 1 from orders where short_code = v);
  end loop;
  return v;
end $$;


--
-- Name: night_deadline(timestamp with time zone, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.night_deadline(p_starts timestamp with time zone, p_hhmm text) RETURNS timestamp with time zone
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_catalog'
    AS $$
declare v_local timestamp; v_d timestamp;
begin
  if p_hhmm is null or p_starts is null then return null; end if;
  v_local := p_starts at time zone 'America/Argentina/Buenos_Aires';
  v_d := date_trunc('day', v_local) + p_hhmm::time;
  if v_d <= v_local then v_d := v_d + interval '1 day'; end if;
  return v_d at time zone 'America/Argentina/Buenos_Aires';
end $$;


--
-- Name: norm_name(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.norm_name(p text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  select lower(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'))
$$;


--
-- Name: notify_change(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.notify_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_row record; v_ev uuid; v_key text;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  if tg_table_name = 'events' then v_ev := v_row.id;
  elsif tg_table_name = 'batches' then select event_id into v_ev from ticket_types where id = v_row.ticket_type_id;
  elsif tg_table_name = 'wallet_txns' then select event_id into v_ev from wallets where id = v_row.wallet_id;
  else v_ev := v_row.event_id;
  end if;
  if v_ev is null then return null; end if;
  -- Un aviso por tabla y fiesta en cada transacción: llega cuando se confirma el cambio.
  v_key := 'mc_cambio.t' || md5(tg_table_name || v_ev::text);
  if current_setting(v_key, true) = '1' then return null; end if;
  perform set_config(v_key, '1', true);
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return null; end if;
  begin
    execute 'select realtime.send($1, $2, $3, true)' using jsonb_build_object('t', tg_table_name), 'cambio', 'cambios:' || v_ev::text;
  exception when others then null; -- Avisar nunca rompe una venta, un ingreso ni un pago.
  end;
  return null;
end $_$;


--
-- Name: open_events(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.open_events() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select id from events where not is_sandbox and status <> 'finalizado' and starts_at > now() - interval '18 hours'
$$;


--
-- Name: order_has_consumed_value(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.order_has_consumed_value(p_order uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists(select 1 from public.orders where id=p_order and balance_paid>0) or exists (
    select 1 from public.tickets t
    join public.bar_sales s on s.wallet_id = t.wallet_id
    where t.order_id = p_order and t.wallet_id is not null
      and s.from_wallet > 0 and s.voided_at is null
  ) or exists (
    select 1 from public.benefit_links l
    join public.bar_sales s on s.perk_link = l.id
    where l.order_id = p_order and s.voided_at is null
  );
$$;


--
-- Name: order_summary(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.order_summary(p_order uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(string_agg(i.quantity || '× ' || t.name, ', ' order by t.name), '')
    from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = p_order
$$;


--
-- Name: other_party(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.other_party(p_ticket uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_ev uuid; v_client uuid := private.client_event(); v_tonight uuid;
begin
  if p_ticket is null then return false; end if;
  select event_id into v_ev from tickets where id = p_ticket;
  if v_ev is null then return false; end if;
  if v_client is not null then return v_client <> v_ev; end if;
  if private.is_sandbox(v_ev) then return true; end if;
  v_tonight := private.tonight_event();
  return v_tonight is not null and v_tonight <> v_ev;
end $$;


--
-- Name: party_of(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.party_of(p_ticket uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object('fecha', e.starts_at, 'fiesta', e.name, 'prueba', e.is_sandbox)
    from tickets t join events e on e.id = t.event_id where t.id = p_ticket
$$;


--
-- Name: pass_admit_core(uuid, integer, text, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.pass_admit_core(p_pass uuid, p_count integer, p_gate text, p_device text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_due int;
begin
  select greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid) into v_due
    from tickets t join orders o on o.id=t.order_id where t.id=p_pass;
  return private.pass_enter(p_pass,p_count,p_gate,p_device,false,now())
    || jsonb_build_object('manual',true,'balance_due',coalesce(v_due,0));
end $$;


--
-- Name: pass_check_core(text, text, text, integer); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.pass_check_core(p_token text, p_gate text, p_device text, p_count integer DEFAULT NULL::integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb; v_t tickets; v_size int; v_due int;
begin
  v:=private.qr_verify(p_token);
  if not (v->>'ok')::boolean then return v; end if;
  if not private.has_role((v->>'event')::uuid,'puerta') and not private.is_owner((v->>'event')::uuid) then raise exception 'Sin permiso' using errcode='42501'; end if;
  select * into v_t from tickets where id=(v->>'id')::uuid;
  select greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid) into v_due from orders o where o.id=v_t.order_id;
  select count(*) into v_size from tickets where pass_id=v_t.id;
  if v_t.pass_id=v_t.id and v_size>1 then
    return private.pass_enter(v_t.id,p_count,p_gate,p_device,false,now())
      || jsonb_build_object('fijo',(v->>'fijo')::boolean,'balance_due',coalesce(v_due,0));
  end if;
  return check_in(v_t.id,p_gate,p_device,false,now()) || jsonb_build_object('fijo',(v->>'fijo')::boolean);
end $$;


--
-- Name: pass_enter(uuid, integer, text, text, boolean, timestamp with time zone); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.pass_enter(p_pass uuid, p_count integer, p_gate text, p_device text, p_offline boolean, p_at timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  v_l tickets;
  v_size int;
  v_used int;
  v_left int;
  v_k int := 0;
  v_m record;
  v_r jsonb;
  v_type text;
  v_vip boolean;
  v_last timestamptz;
  v_admissions jsonb := '[]'::jsonb;
begin
  select * into v_l from tickets where id = p_pass for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_l.event_id, 'puerta') and not private.is_owner(v_l.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;

  -- Luego del titular se bloquean los miembros en un orden estable. Así el
  -- recuento y la selección se hacen sobre el estado que realmente se va a usar.
  perform 1 from tickets where pass_id = p_pass order by id for update;
  select count(*) filter (where status <> 'anulada'), count(*) filter (where status = 'usada'),
         count(*) filter (where status = 'valida'), max(used_at)
    into v_size, v_used, v_left, v_last from tickets where pass_id = p_pass;
  select tt.name, tt.vip into v_type, v_vip from ticket_types tt where tt.id = v_l.ticket_type_id;
  if v_size = 0 then return jsonb_build_object('ok', false, 'reason', 'anulada'); end if;
  if exists (select 1 from blacklist where event_id = v_l.event_id and dni = v_l.holder_dni) then
    return jsonb_build_object('ok', false, 'reason', 'blacklist', 'name', v_l.holder_name);
  end if;
  if v_left = 0 then return jsonb_build_object('ok', false, 'reason', 'usada', 'name', v_l.holder_name, 'used_at', v_last, 'size', v_size); end if;
  if p_count is null then
    return jsonb_build_object('ok', true, 'pending', true, 'group', true, 'pass_id', p_pass, 'name', v_l.holder_name, 'dni', v_l.holder_dni,
                              'size', v_size, 'used', v_used, 'remaining', v_left, 'type', v_type, 'vip', coalesce(v_vip, false));
  end if;
  for v_m in select id from tickets where pass_id = p_pass and status = 'valida'
             order by (id = p_pass) desc, id limit greatest(p_count, 1) loop
    v_r := check_in(v_m.id, p_gate, p_device, p_offline, p_at);
    if not (v_r->>'ok')::boolean then return v_r; end if;
    v_k := v_k + 1;
    v_admissions := v_admissions || jsonb_build_array(jsonb_build_object('ticket_id', v_m.id, 'at', p_at));
  end loop;
  return jsonb_build_object('ok', true, 'group', true, 'pass_id', p_pass, 'name', v_l.holder_name, 'dni', v_l.holder_dni,
                            'admitted', v_k, 'admissions', v_admissions, 'size', v_size, 'used', v_used + v_k,
                            'remaining', v_left - v_k, 'type', v_type, 'vip', coalesce(v_vip, false));
end $$;


--
-- Name: public_wait_until(jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.public_wait_until(p_settings jsonb) RETURNS timestamp with time zone
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
begin
  if p_settings->'site_gate_enabled' = 'true'::jsonb then
    return (p_settings->>'site_gate_until')::timestamptz;
  end if;
  return null;
exception when invalid_datetime_format or datetime_field_overflow then
  return null;
end $$;


--
-- Name: purge_technical_logs(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.purge_technical_logs() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $_$
declare v_cron bigint := 0; v_recon bigint := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    execute $q$delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days'$q$;
    get diagnostics v_cron = row_count;
  end if;
  delete from public.recon_runs
   where started_at < now() - interval '30 days'
     and (ok or started_at < now() - interval '90 days');
  get diagnostics v_recon = row_count;
  return jsonb_build_object('cron', v_cron, 'recon_runs', v_recon);
end $_$;


--
-- Name: push_kick(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.push_kick() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_url text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return; end if;
  select replace(function_url, '/enviar-mails', '/enviar-avisos') into v_url from private.mail_state where id = 1;
  if v_url is null then return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || private.mail_worker_token()),
    timeout_milliseconds := 30000);
exception when others then null;
end $$;


--
-- Name: push_on_order(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.push_on_order() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  begin
    if new.status = 'pagada' and (tg_op = 'INSERT' or old.status is distinct from 'pagada') and not private.is_sandbox(new.event_id) then
      insert into push_outbox (event_id, order_id, url) values (new.event_id, new.id, '/panel/ventas')
      on conflict (order_id) do nothing;
      if found then perform private.push_kick(); end if;
    end if;
  exception when others then null;
  end;
  return null;
end $$;


--
-- Name: push_tick(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.push_tick() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if exists (select 1 from push_outbox where sent_at is null and attempts < 5 and created_at > now() - interval '1 day') then
    perform private.push_kick();
  end if;
end $$;


--
-- Name: qr_key(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.qr_key(p_secret text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'extensions'
    AS $$ select encode(extensions.digest(p_secret, 'sha256'), 'hex') $$;


--
-- Name: qr_scans_immutable(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.qr_scans_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'UPDATE' and private.account_reassign_only(to_jsonb(old), to_jsonb(new)) then return new; end if;
  raise exception 'Los escaneos no se modifican.' using errcode = '42501';
end $$;


--
-- Name: qr_static(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.qr_static(p_ticket uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select 'MC1.' || p_ticket::text || '.S.' || left(encode(extensions.hmac(p_ticket::text || '.S',private.qr_key(s.secret),'sha256'),'hex'),12)
  from ticket_secrets s where s.ticket_id=p_ticket
$$;


--
-- Name: qr_verify(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.qr_verify(p_token text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare parts text[] := string_to_array(btrim(coalesce(p_token, '')), '.'); v_id uuid; v_key text; v_event uuid;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'MC1' then return jsonb_build_object('ok', false, 'reason', 'formato'); end if;
  begin v_id := parts[2]::uuid; exception when others then return jsonb_build_object('ok', false, 'reason', 'formato'); end;
  select t.event_id, private.qr_key(s.secret) into v_event, v_key from tickets t join ticket_secrets s on s.ticket_id = t.id where t.id = v_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if left(encode(extensions.hmac(v_id::text || '.' || parts[3], v_key, 'sha256'), 'hex'), 12) <> lower(parts[4]) then
    return jsonb_build_object('ok', false, 'reason', 'firma_invalida');
  end if;
  if parts[3] <> 'S' and (parts[3] !~ '^[0-9]+$' or abs(parts[3]::bigint - floor(extract(epoch from now()) / 30)) > 1) then
    return jsonb_build_object('ok', false, 'reason', 'vencido');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'event', v_event, 'fijo', parts[3] = 'S');
end $_$;


--
-- Name: recon_item_moves_payment(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.recon_item_moves_payment() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.payment_id is not null and new.status in ('conciliada', 'manual') then
    update mp_payments set event_id = new.event_id where id = new.payment_id and event_id is distinct from new.event_id;
  end if;
  return new;
end $$;


--
-- Name: recon_kick(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.recon_kick() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_url text; v_token text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return; end if;
  update private.recon_state set last_kick_at = clock_timestamp()
    where id = 1 and function_url is not null and (last_kick_at is null or last_kick_at < clock_timestamp() - interval '1 minute')
    returning function_url, worker_token into v_url, v_token;
  if v_url is null then return; end if;
  perform net.http_post(url := v_url, body := '{"source":"auto"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_token), timeout_milliseconds := 50000);
exception when others then null;
end $$;


--
-- Name: recon_tick(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.recon_tick() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if exists (select 1 from orders where created_at > now() - interval '3 days')
     or exists (select 1 from bar_sales where at > now() - interval '3 days')
     or not exists (select 1 from recon_runs where started_at > now() - interval '6 hours') then
    perform private.recon_kick();
  end if;
end $$;


--
-- Name: reconcile_event(uuid, timestamp with time zone); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.reconcile_event(p_event uuid, p_since timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_grace interval := interval '20 minutes';
  v_matched int := 0; v_errors int := 0;
  r record; p mp_payments;
  v_note text; v_status text; v_prev text; v_hit boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('recon:transferencias', 0));
  perform pg_advisory_xact_lock(hashtextextended('recon:' || p_event::text, 0));

  for r in select o.id, o.total, o.status, o.mp_payment_id, coalesce(o.paid_at, o.created_at) as t from orders o
    where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'mp' and o.status in ('pagada', 'reembolsada') and o.mp_payment_id is not null
      and coalesce(o.paid_at, o.created_at) >= p_since
      and not exists (select 1 from recon_items ri where ri.kind = 'orden' and ri.ref_id = o.id and ri.status = 'manual')
  loop
    select * into p from mp_payments where id = r.mp_payment_id;
    v_hit := found;
    select status into v_prev from recon_items where kind = 'orden' and ref_id = r.id;
    v_status := null; v_note := null;
    if v_hit then
      if p.status = 'approved' and r.status = 'pagada' and round(p.amount) = r.total then v_status := 'conciliada';
      elsif p.status in ('refunded', 'charged_back') and r.status = 'reembolsada' then v_status := 'conciliada';
      elsif p.status = 'approved' and round(p.amount) <> r.total then v_status := 'error'; v_note := format('Mercado Pago cobró %s y la compra es de %s.', round(p.amount), r.total);
      elsif p.status in ('refunded', 'charged_back') then v_status := 'error'; v_note := case when p.status = 'charged_back' then 'Contracargo en Mercado Pago: las entradas siguen válidas.' else 'Devuelto en Mercado Pago: las entradas siguen válidas.' end;
      elsif p.status <> 'approved' then v_status := 'error'; v_note := format('Mercado Pago lo tiene como "%s".', p.status);
      end if;
    elsif r.t < now() - v_grace then
      v_status := 'error'; v_note := 'No encontramos este pago en Mercado Pago.';
    end if;
    if v_status = 'conciliada' then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
        values ('orden', r.id, p_event, 'conciliada', p.id, 'auto', null, now(), now())
        on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto', note = null, checked_at = now(), matched_at = now();
      if v_prev is distinct from 'conciliada' then v_matched := v_matched + 1; end if;
    elsif v_status = 'error' then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at)
        values ('orden', r.id, p_event, 'error', null, 'auto', v_note, now())
        on conflict (kind, ref_id) do update set status = 'error', payment_id = null, note = excluded.note, checked_at = now();
      if v_prev is distinct from 'error' then v_errors := v_errors + 1; end if;
    end if;
  end loop;

  for r in
    select * from (
      select 'barra'::text as kind, s.id as ref_id, s.paid_extra as amount, s.at as t from bar_sales s
       where s.event_id = p_event and s.extra_method = 'qr_mp' and s.paid_extra > 0 and s.voided_at is null and s.at >= p_since
      union all
      select 'orden', o.id, o.total, coalesce(o.paid_at, o.transfer_reported_at, o.created_at) from orders o
       where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pagada' and coalesce(o.paid_at, o.transfer_reported_at, o.created_at) >= p_since
    ) x
    where not exists (select 1 from recon_items ri where ri.kind = x.kind and ri.ref_id = x.ref_id and ri.status in ('conciliada', 'manual'))
    order by t
  loop
    select m.* into p from mp_payments m
     where not private.is_sandbox(m.event_id) and m.status = 'approved' and round(m.amount) = r.amount and m.ignored_at is null
       and coalesce(m.date_approved, m.date_created) between r.t - interval '30 minutes' and r.t + interval '45 minutes'
       and not exists (select 1 from orders o where o.id::text = m.external_reference)
       and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
     -- Primero los pagos que ya están en esta fiesta: un pago de otra fecha solo si no hay uno propio.
     order by (m.event_id = p_event) desc, abs(extract(epoch from coalesce(m.date_approved, m.date_created) - r.t)) limit 1;
    v_hit := found;
    select status into v_prev from recon_items where kind = r.kind and ref_id = r.ref_id;
    if v_hit then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at)
        values (r.kind, r.ref_id, p_event, 'conciliada', p.id, 'auto', null, now(), now())
        on conflict (kind, ref_id) do update set status = 'conciliada', payment_id = excluded.payment_id, matched_by = 'auto', note = null, checked_at = now(), matched_at = now();
      v_matched := v_matched + 1;
    elsif r.t < now() - v_grace then
      insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at)
        values (r.kind, r.ref_id, p_event, 'error', null, 'auto', 'No encontramos un pago de ese monto en Mercado Pago. Puede que la plata todavía no haya llegado o que se haya cargado mal.', now())
        on conflict (kind, ref_id) do update set status = 'error', payment_id = null, note = excluded.note, checked_at = now();
      if v_prev is distinct from 'error' then v_errors := v_errors + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('conciliadas', v_matched, 'errores', v_errors);
end $$;


--
-- Name: reject_reserved_bar_sale(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.reject_reserved_bar_sale() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_order uuid;
begin
  if new.voided_at is not null or (new.from_wallet <= 0 and new.perk_link is null) then return new; end if;
  for v_order in
    select x.order_id from (
      select t.order_id from tickets t where new.from_wallet > 0 and t.wallet_id = new.wallet_id
      union
      select l.order_id from benefit_links l where l.id = new.perk_link and l.order_id is not null
    ) x order by x.order_id
  loop
    perform 1 from orders where id = v_order for update;
    if exists (select 1 from order_refund_reservations where order_id = v_order) then
      raise exception 'Esta compra tiene una devolución en curso o requiere liquidación manual; no se puede usar su saldo o beneficio.' using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;


--
-- Name: rollup_page_events(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.rollup_page_events() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private', 'pg_temp'
    AS $$
declare d record; v_days integer := 0; v_deleted bigint := 0;
  v_today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  -- Días completos (hasta ayer, hora de Argentina) con detalle y sin resumen.
  for d in
    select distinct pe.event_id, (pe.at at time zone 'America/Argentina/Buenos_Aires')::date as day
      from page_events pe
     where (pe.at at time zone 'America/Argentina/Buenos_Aires')::date < v_today
       and not exists (select 1 from page_stats s where s.event_id = pe.event_id
                          and s.day = (pe.at at time zone 'America/Argentina/Buenos_Aires')::date)
  loop
    perform private.summarize_page_day(d.event_id, d.day);
    v_days := v_days + 1;
  end loop;
  -- Borra el detalle de más de 90 días, solo de días que ya tienen su resumen.
  delete from page_events pe
   where pe.at < now() - interval '90 days'
     and exists (select 1 from page_stats s where s.event_id = pe.event_id
                    and s.day = (pe.at at time zone 'America/Argentina/Buenos_Aires')::date);
  get diagnostics v_deleted = row_count;
  return jsonb_build_object('dias_resumidos', v_days, 'detalle_borrado', v_deleted);
end $$;


--
-- Name: sandbox_mail_hold(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sandbox_mail_hold() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if private.is_sandbox(new.event_id) then
    new.status := 'omitido';
    new.last_error := 'Fiesta de prueba: el mail no se manda.';
  end if;
  return new;
end $$;


--
-- Name: sandbox_no_mp(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sandbox_no_mp() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if private.is_sandbox(new.event_id) then raise exception 'En la fiesta de prueba no se usan pagos reales de Mercado Pago.' using errcode = '22023'; end if;
  return new;
end $$;


--
-- Name: scrub_json(jsonb, text[], text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.scrub_json(p jsonb, p_needles text[], p_repl text) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
declare v text := p::text; n text;
begin
  if p is null then return null; end if;
  foreach n in array p_needles loop
    if n is not null and length(n) >= 3 then v := replace(v, to_json(n)::text, to_json(p_repl)::text); end if;
  end loop;
  return v::jsonb;
end $$;


--
-- Name: share_promoter(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.share_promoter() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if coalesce(current_setting('mc.copiando_fecha', true), '') = '1' then return new; end if;
  if pg_trigger_depth() > 1 or private.is_sandbox(new.event_id) then return new; end if;
  if new.event_id not in (select private.open_events()) then return new; end if;
  perform set_config('mc.compartiendo', '1', true);
  -- Si en otra fecha el código o el link ya los usa otra persona, esa fecha queda como estaba.
  insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
    select new.user_id, e, new.code, new.slug, new.guest_quota, new.cash_limit, new.can_sell from private.open_events() e
     where e <> new.event_id
       and not exists (select 1 from promoters x where x.event_id = e and x.user_id <> new.user_id and (x.code = new.code or x.slug = new.slug))
  on conflict (user_id, event_id) do update
    set code = excluded.code, slug = excluded.slug, guest_quota = excluded.guest_quota, cash_limit = excluded.cash_limit, can_sell = excluded.can_sell
    where (promoters.code, promoters.slug, promoters.guest_quota, promoters.cash_limit, promoters.can_sell)
      is distinct from (excluded.code, excluded.slug, excluded.guest_quota, excluded.cash_limit, excluded.can_sell);
  perform set_config('mc.compartiendo', '', true);
  return new;
end $$;


--
-- Name: share_role(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.share_role() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if coalesce(current_setting('mc.copiando_fecha', true), '') = '1' then return new; end if;
  if pg_trigger_depth() > 1 or new.role in ('cliente', 'invitado') or private.is_sandbox(new.event_id) then return new; end if;
  if new.event_id not in (select private.open_events()) then return new; end if;
  perform set_config('mc.compartiendo', '1', true);
  insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
    select new.user_id, e, new.role, new.parent_id, new.active, new.bar_lead from private.open_events() e where e <> new.event_id
  on conflict (user_id, event_id, role) do update
    set parent_id = excluded.parent_id, active = excluded.active, bar_lead = excluded.bar_lead
    where (event_roles.parent_id, event_roles.active, event_roles.bar_lead) is distinct from (excluded.parent_id, excluded.active, excluded.bar_lead);
  perform set_config('mc.compartiendo', '', true);
  return new;
end $$;


--
-- Name: summarize_page_day(uuid, date); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.summarize_page_day(p_event uuid, p_day date) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'private', 'pg_temp'
    AS $$
  with bounds as (
    select (p_day::timestamp at time zone 'America/Argentina/Buenos_Aires') as f,
           ((p_day + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires') as t
  ), team as (
    select distinct pe.visitor from page_events pe
      join event_roles r on r.user_id = pe.user_id and r.event_id = p_event and r.role <> 'cliente'
     where pe.event_id = p_event
  ), ev as (
    select pe.* from page_events pe, bounds b
     where pe.event_id = p_event and pe.at >= b.f and pe.at < b.t
       and not exists (select 1 from team x where x.visitor = pe.visitor)
  ), first_view as (
    select distinct on (session) session, visitor, device, source, referrer, path from ev where kind = 'vista' order by session, at
  )
  insert into page_stats (event_id, day, visitantes, sesiones, vistas, clics, con_cuenta, paginas, fuentes, dispositivos, clics_top, scroll)
  select p_event, p_day,
    (select count(distinct visitor) from ev), (select count(distinct session) from ev),
    (select count(*) from ev where kind = 'vista'), (select count(*) from ev where kind = 'clic'),
    (select count(distinct user_id) from ev where user_id is not null),
    coalesce((select jsonb_agg(jsonb_build_object('path', path, 'vistas', n, 'visitantes', v) order by n desc, path) from (
      select path, count(*) n, count(distinct visitor) v from ev where kind = 'vista' group by 1 order by 2 desc limit 30) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('fuente', f, 'visitas', n) order by n desc, f) from (
      select coalesce(source, referrer, 'Directo') f, count(*) n from first_view group by 1 order by 2 desc limit 20) x), '[]'),
    coalesce((select jsonb_object_agg(coalesce(device, 'otro'), n) from (
      select device, count(distinct visitor) n from first_view group by 1) x), '{}'),
    coalesce((select jsonb_agg(jsonb_build_object('target', target, 'section', section, 'path', path, 'clics', n, 'visitantes', v) order by n desc, target) from (
      select coalesce(target, 'Sin nombre') target, section, path, count(*) n, count(distinct visitor) v from ev where kind = 'clic'
       group by 1, 2, 3 order by 4 desc limit 60) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('path', path, 'hasta', hasta, 'visitantes', v) order by path, hasta) from (
      select path, target::int hasta, count(distinct visitor) v from ev where kind = 'scroll' and target in ('25', '50', '75', '100')
       group by 1, 2) x), '[]')
  on conflict (event_id, day) do nothing;
$$;


--
-- Name: take_backup(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.take_backup(p_event uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb; v_slot int := (current_date - date '2026-01-01') % 14;
begin
  v := private.event_snapshot(p_event) || jsonb_build_object('ticket_secrets',
    (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from ticket_secrets s join tickets t on t.id = s.ticket_id where t.event_id = p_event));
  insert into private.backups (slot, taken_at, event_id, bytes, data) values (v_slot, now(), p_event, octet_length(v::text), v)
  on conflict (slot) do update set taken_at = excluded.taken_at, event_id = excluded.event_id, bytes = excluded.bytes, data = excluded.data;
  return v_slot;
end $$;


--
-- Name: team_member_history(uuid, uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.team_member_history(p_event uuid, p_user uuid) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select array_remove(array[
    case when exists (select 1 from orders where event_id = p_event and (promoter_id = p_user or (created_by = p_user and buyer_id <> p_user)))
           or exists (select 1 from tickets where event_id = p_event and promoter_id = p_user) then 'ventas' end,
    case when exists (select 1 from sales_links where event_id = p_event and promoter_id = p_user and order_id is not null) then 'links de venta usados' end,
    case when exists (select 1 from checkins where event_id = p_event and scanned_by = p_user)
           or exists (select 1 from qr_scans where event_id = p_event and scanned_by = p_user) then 'escaneos' end,
    case when exists (select 1 from bar_shifts where event_id = p_event and user_id = p_user)
           or exists (select 1 from bar_withdrawals where event_id = p_event and "by" = p_user)
           or exists (select 1 from bar_stock_counts where event_id = p_event and "by" = p_user) then 'cajas de barra' end,
    case when exists (select 1 from bar_sales where event_id = p_event and "by" = p_user)
           or exists (select 1 from bar_void_requests where event_id = p_event and (requested_by = p_user or decided_by = p_user)) then 'cobros en la barra' end,
    case when exists (select 1 from promoter_payouts where event_id = p_event and promoter_id = p_user)
           or exists (select 1 from cash_ledger where event_id = p_event and (promoter_id = p_user or organizer_id = p_user or "by" = p_user or reconciled_by = p_user))
           or exists (select 1 from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event and x."by" = p_user)
           or exists (select 1 from outside_sales where event_id = p_event and recorded_by = p_user) then 'pagos o movimientos de plata' end,
    case when exists (select 1 from goal_awards a join promoter_goals g on g.id = a.goal_id where g.event_id = p_event and a.promoter_id = p_user) then 'premios' end,
    case when exists (select 1 from guest_list where event_id = p_event and promoter_id = p_user) then 'lista de invitados' end
  ], null)
$$;


--
-- Name: tick(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.tick() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
    SET statement_timeout TO '0'
    AS $$
declare v_fails jsonb := '[]'::jsonb; v_msg text;
begin
  begin perform private.mail_tick();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('mails', v_msg); v_fails := v_fails || to_jsonb('mails'::text); end;
  begin perform private.push_tick();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('avisos', v_msg); v_fails := v_fails || to_jsonb('avisos'::text); end;
  -- Conciliación cada ~2 minutos según su última corrida real (no según el minuto del reloj, que podía saltear una vuelta).
  if coalesce((select last_kick_at from private.recon_state where id = 1) < now() - interval '90 seconds', true) then
    begin perform private.recon_tick();
    exception when others then get stacked diagnostics v_msg = message_text;
      insert into private.tick_errors(part, error) values ('conciliacion', v_msg); v_fails := v_fails || to_jsonb('conciliacion'::text); end;
  end if;
  -- Reservas al final: así las filas que traba quedan trabadas el menor tiempo posible.
  begin perform public.expire_reservations();
  exception when others then get stacked diagnostics v_msg = message_text;
    insert into private.tick_errors(part, error) values ('reservas', v_msg); v_fails := v_fails || to_jsonb('reservas'::text); end;
  -- Registro técnico: se guarda una semana.
  if extract(minute from now())::int = 0 then delete from private.tick_errors where at < now() - interval '7 days'; end if;
  return jsonb_build_object('fallas', v_fails);
end $$;


--
-- Name: ticket_perks(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.ticket_perks(p_ticket uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object('link_id', l.id, 'kind', b.kind, 'title', b.title, 'product_id', b.product_id,
    'product_name', bp.name, 'quantity', b.quantity, 'pct', b.pct, 'amount', b.amount, 'category', b.category) order by l.claimed_at), '[]'::jsonb)
    from tickets t join benefit_links l on l.claimed_by = t.owner_id and l.event_id = t.event_id
    join benefits b on b.id = l.benefit_id left join bar_products bp on bp.id = b.product_id
   where t.id = p_ticket and t.owner_id is not null and b.kind in ('producto', 'descuento')
     and l.redeemed_at is not null and l.used_at is null and not l.revoked;
$$;


--
-- Name: tonight_event(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.tonight_event() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select id from events
   where not is_sandbox and starts_at between now() - interval '14 hours' and now() + interval '10 hours'
   order by abs(extract(epoch from starts_at - now())) limit 1
$$;


--
-- Name: trg_audit(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_audit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_event uuid;
  v_detail jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k, jsonb_build_array(v_old -> k, v_new -> k)), '{}'::jsonb) into v_detail
    from jsonb_object_keys(v_new) k
    where k not in ('updated_at') and (v_old -> k) is distinct from (v_new -> k);
    -- Sin cambios reales, o solo contadores operativos de una tanda: no se registra.
    if v_detail = '{}'::jsonb or (tg_table_name = 'batches' and not exists (
         select 1 from jsonb_object_keys(v_detail) k where k not in ('sold', 'reserved'))) then
      return new;
    end if;
    v_detail := jsonb_build_object('cambios', v_detail);
  elsif tg_op = 'INSERT' then
    v_detail := jsonb_build_object('nuevo', v_new - 'updated_at');
  else
    v_detail := jsonb_build_object('borrado', v_old - 'updated_at');
  end if;
  v_event := case tg_table_name
               when 'events'  then (v_row ->> 'id')::uuid
               when 'batches' then (select t.event_id from ticket_types t where t.id = (v_row ->> 'ticket_type_id')::uuid)
               else (v_row ->> 'event_id')::uuid end;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_event, auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'dni', v_row ->> 'user_id'), v_detail);
  return coalesce(new, old);
end $$;


--
-- Name: trg_invitation_apply(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_invitation_apply() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_user uuid;
begin
  select id into v_user from profiles where lower(email) = new.email limit 1;
  if v_user is not null then perform private.apply_invitations(v_user, new.email, new.event_id); end if;
  return null;
end $$;


--
-- Name: trg_keep_one_owner(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_keep_one_owner() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if old.role = 'owner' and old.active and not new.active
     and not exists (select 1 from event_roles where event_id = old.event_id and role = 'owner' and active and user_id <> old.user_id) then
    raise exception 'Tiene que quedar al menos un dueño con acceso.' using errcode = '23514';
  end if;
  return new;
end $$;


--
-- Name: trg_keep_one_owner_on_delete(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_keep_one_owner_on_delete() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if old.role = 'owner' and old.active
     and exists (select 1 from events where id = old.event_id)
     and not exists (select 1 from event_roles where event_id = old.event_id and role = 'owner' and active and user_id <> old.user_id) then
    raise exception 'Tiene que quedar al menos un dueño con acceso.' using errcode = '23514';
  end if;
  return old;
end $$;


--
-- Name: trg_mail_invitation(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_mail_invitation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  perform private.mail_enqueue(new.event_id, 'equipo', new.email, null, null, 'equipo:' || new.id, new.id);
  return null;
end $$;


--
-- Name: trg_mail_order(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_mail_order() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_changed boolean:=tg_op='INSERT' or old.status is distinct from new.status;
begin
  if new.status='pagada' and v_changed and coalesce(new.contract_total,new.total)<=new.total+new.balance_paid then
    perform private.mail_enqueue(new.event_id,'compra',new.buyer_email,new.id,null,'compra:'||new.id);
  elsif new.status='pagada' and v_changed then
    perform private.mail_enqueue(new.event_id,'compra',new.buyer_email,new.id,null,'sena:'||new.id);
  elsif new.status='pendiente' and new.pay_method='transferencia' and (tg_op='INSERT' or old.pay_method is distinct from new.pay_method) then
    perform private.mail_enqueue(new.event_id,'transferencia',new.buyer_email,new.id,null,'transferencia:'||new.id);
  elsif new.status='expirada' and v_changed and (new.pay_method='transferencia' or new.contract_total is not null) then
    perform private.mail_enqueue(new.event_id,'vencida',new.buyer_email,new.id,null,'vencida:'||new.id);
  elsif new.status='reembolsada' and v_changed then
    perform private.mail_enqueue(new.event_id,'devolucion',new.buyer_email,new.id,null,'devolucion:'||new.id);
  end if;
  return null;
end $$;


--
-- Name: trg_mail_regret(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_mail_regret() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if tg_op = 'INSERT' then
    perform private.mail_enqueue(new.event_id, 'arrepentimiento', new.email, new.order_id, null, 'arrepentimiento:' || new.id);
  elsif new.status <> 'pendiente' and old.status is distinct from new.status then
    perform private.mail_enqueue(new.event_id, 'arrepentimiento_resuelto', new.email, new.order_id, null,
      'arrepentimiento_resuelto:' || new.id || ':' || new.status);
  end if;
  update mail_outbox set ref_id = new.id where dedupe in ('arrepentimiento:' || new.id, 'arrepentimiento_resuelto:' || new.id || ':' || new.status) and ref_id is null;
  return null;
end $$;


--
-- Name: trg_mail_ticket(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_mail_ticket() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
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


--
-- Name: trg_next_sort_order(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_next_sort_order() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if tg_table_name = 'ticket_types' then
    perform 1 from events where id = new.event_id for update;           -- serializa altas del mismo evento
    select coalesce(max(sort_order), 0) + 1 into new.sort_order from ticket_types where event_id = new.event_id;
  else
    perform 1 from ticket_types where id = new.ticket_type_id for update; -- serializa altas del mismo tipo
    select coalesce(max(sort_order), 0) + 1 into new.sort_order from batches where ticket_type_id = new.ticket_type_id;
  end if;
  return new;
end $$;


--
-- Name: trg_profile_invitations(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_profile_invitations() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if coalesce(current_setting('mc.borrando_cuenta', true), '') <> '' then return null; end if;
  if new.email is not null then
    perform private.apply_invitations(new.id, new.email);
    update tickets set owner_id = new.id
     where owner_id is null and status <> 'anulada' and lower(holder_email) = lower(new.email);
    update orders set buyer_id = new.id
     where channel = 'efectivo' and lower(buyer_email) = lower(new.email) and buyer_id = created_by and created_by <> new.id;
  end if;
  return null;
end $$;


--
-- Name: trg_team_removed_guard(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_team_removed_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_sharing boolean := coalesce(current_setting('mc.compartiendo', true), '') = '1';
begin
  if tg_table_name = 'event_roles' then
    if exists (select 1 from private.team_removed where event_id = new.event_id and user_id = new.user_id and role = new.role) then
      if v_sharing then return null; end if;
      delete from private.team_removed where event_id = new.event_id and user_id = new.user_id and role = new.role;
    end if;
  elsif v_sharing and exists (select 1 from private.team_removed where event_id = new.event_id and user_id = new.user_id and role in ('rrpp', 'organizador'))
        and not exists (select 1 from event_roles where event_id = new.event_id and user_id = new.user_id and role in ('rrpp', 'organizador')) then
    return null;
  end if;
  return new;
end $$;


--
-- Name: trg_ticket_secret(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_ticket_secret() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin insert into ticket_secrets (ticket_id) values (new.id); return new; end $$;


--
-- Name: trg_touch(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;


--
-- Name: unique_promoter_code(uuid, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.unique_promoter_code(p_event uuid, p_name text) RETURNS text
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  v_base text := upper(regexp_replace(translate(split_part(btrim(p_name), ' ', 1), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'), '[^A-Za-z0-9]', '', 'g'));
  v_code text; i int := 1;
begin
  if length(v_base) < 3 then v_base := 'PUBLICA'; end if;
  v_base := left(v_base, 12);
  v_code := v_base;
  while exists (select 1 from promoters where event_id = p_event and (upper(code) = v_code or lower(slug) = lower(v_code))) loop
    i := i + 1; v_code := v_base || i;
  end loop;
  return v_code;
end $$;


--
-- Name: verify_qr(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.verify_qr(p_token text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare parts text[] := string_to_array(btrim(coalesce(p_token, '')), '.'); v_id uuid; v_win text; v_event uuid; v_key text;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'MC1' then return jsonb_build_object('ok', false, 'reason', 'formato'); end if;
  begin v_id := parts[2]::uuid; exception when others then return jsonb_build_object('ok', false, 'reason', 'formato'); end;
  v_win := parts[3];
  select t.event_id, private.qr_key(s.secret) into v_event, v_key from tickets t join ticket_secrets s on s.ticket_id = t.id where t.id = v_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if left(encode(extensions.hmac(v_id::text || '.' || v_win, v_key, 'sha256'), 'hex'), 12) <> lower(parts[4]) then
    return jsonb_build_object('ok', false, 'reason', 'firma_invalida');
  end if;
  if v_win <> 'S' and (v_win !~ '^[0-9]+$' or abs(v_win::bigint - floor(extract(epoch from now()) / 30)::bigint) > 1) then
    return jsonb_build_object('ok', false, 'reason', 'vencido');
  end if;
  return jsonb_build_object('ok', true, 'ticket_id', v_id, 'event_id', v_event, 'fijo', v_win = 'S');
end $_$;


--
-- Name: visible_promoters(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.visible_promoters(p_event uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select auth.uid()
   where private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')
  union
  select user_id from event_roles
   where event_id = p_event and role = 'rrpp' and parent_id = auth.uid() and private.has_role(p_event, 'organizador');
$$;


--
-- Name: web_guard(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.web_guard(p_scope text) RETURNS void
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not private.is_any_owner() then raise exception 'Solo un dueño puede editar la web.'; end if;
  if not private.web_scope_ok(p_scope) then raise exception 'No encontramos esa fecha.'; end if;
end $$;


--
-- Name: web_scope_ok(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.web_scope_ok(p_scope text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  select p_scope = 'marca'
    or (p_scope ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and exists (select 1 from events where id = p_scope::uuid))
$_$;


--
-- Name: add_guest(uuid, text, text, public.guest_kind); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.add_guest(p_event uuid, p_name text, p_dni text, p_kind public.guest_kind) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_p promoters; v_n int; v_id uuid; v_owner boolean := private.is_owner(p_event);
  v_name text := btrim(coalesce(p_name, '')); v_dni text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
begin
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  select * into v_p from promoters where user_id = auth.uid() and event_id = p_event for update;
  if not found and not v_owner then raise exception 'No tenés lista asignada.' using errcode = '42501'; end if;
  -- Pausar ventas (can_sell) no cierra la lista: eso queda como decisión del dueño.
  if not v_owner and not (private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Tu lista no está habilitada.' using errcode = '42501';
  end if;
  if v_p.user_id is not null then
    select count(*) into v_n from guest_list where event_id = p_event and promoter_id = auth.uid() and removed_at is null;
    if v_n >= v_p.guest_quota then raise exception 'Llegaste a tu cupo de % invitados.', v_p.guest_quota using errcode = '22023'; end if;
  end if;
  if exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'Esa persona está bloqueada.' using errcode = '42501';
  end if;
  if exists (select 1 from guest_list where event_id = p_event and dni = v_dni and removed_at is null) then
    raise exception 'Esa persona ya está en una lista.' using errcode = '23505';
  end if;
  update guest_list set removed_at = null, promoter_id = auth.uid(), name = v_name, kind = p_kind, checked_in_at = null,
         valid_until = case p_kind when 'free' then '01:30' when 'descuento' then '02:00' end,
         discount_pct = case p_kind when 'descuento' then 50 end, created_at = now()
   where event_id = p_event and dni = v_dni and removed_at is not null
  returning id into v_id;
  if v_id is not null then
    perform private.audit(p_event, 'lista.agregar', 'guest', v_id::text, jsonb_build_object('nombre', v_name));
    return v_id;
  end if;
  insert into guest_list (event_id, promoter_id, name, dni, kind, valid_until, discount_pct)
  values (p_event, auth.uid(), v_name, v_dni, p_kind,
          case p_kind when 'free' then '01:30' when 'descuento' then '02:00' end,
          case p_kind when 'descuento' then 50 end)
  returning id into v_id;
  perform private.audit(p_event, 'lista.agregar', 'guest', v_id::text, jsonb_build_object('nombre', v_name));
  return v_id;
end $_$;


--
-- Name: anonymize_and_detach_user(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.anonymize_and_detach_user(p_user uuid, p_actor uuid DEFAULT NULL::uuid, p_event uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if p_actor is distinct from p_user and (p_actor is null or not private.is_real_owner(p_actor)) then
    raise exception 'Solo un dueño puede borrar cuentas ajenas.' using errcode = '42501';
  end if;
  return private.anonymize_and_detach_user(p_user, p_actor, p_event);
end $$;


--
-- Name: backup_export(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.backup_export(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not private.is_owner(p_event) then
    raise exception 'Solo el dueño puede descargar el respaldo' using errcode = '42501';
  end if;
  return private.event_snapshot(p_event);
end $$;


--
-- Name: bar_board(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_board(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_bar_lead(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'cajas', coalesce((select jsonb_agg(x order by x->>'abierta_a') from (
      select jsonb_build_object('id', s.id, 'user_id', s.user_id, 'nombre', p.name, 'barra', s.station, 'abierta_a', s.opened_at, 'fondo', s.opening_float,
        'ventas', (select count(*) from bar_sales where shift_id = s.id and voided_at is null),
        'efectivo', coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'efectivo' and voided_at is null), 0),
        'transferencia', coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'qr_mp' and voided_at is null), 0),
        'anuladas', (select count(*) from bar_sales where shift_id = s.id and voided_at is not null),
        'retiros', coalesce((select sum(amount) from bar_withdrawals where shift_id = s.id), 0),
        'esperado', private.bar_shift_expected(s.id)) x
        from bar_shifts s join profiles p on p.id = s.user_id where s.event_id = p_event and s.closed_at is null) q), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(x order by x->>'pedido_a') from (
      select jsonb_build_object('id', r.id, 'motivo', r.reason, 'pedido_a', r.requested_at, 'quien', p.name, 'barra', sh.station, 'propio', r.requested_by = auth.uid(),
        'venta_a', s.at, 'total', s.total, 'metodo', s.extra_method,
        'productos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', bp.name, 'cantidad', (i->>'quantity')::int)), '[]'::jsonb)
                        from jsonb_array_elements(s.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid)) x
        from bar_void_requests r join bar_sales s on s.id = r.sale_id join profiles p on p.id = r.requested_by left join bar_shifts sh on sh.id = s.shift_id
       where r.event_id = p_event and r.status = 'pendiente') q), '[]'::jsonb));
end $$;


--
-- Name: bar_charge(uuid, uuid, jsonb, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_total int; v_bal int := 0; v_from int := 0; v_sale uuid;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso'; end if;
  select sum(p.price * (i->>'quantity')::int) into v_total
    from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event and p.active;
  if v_total is null or v_total <= 0 then raise exception 'Pedido inválido'; end if;
  if p_wallet is not null then
    select balance into v_bal from wallets where id = p_wallet and event_id = p_event for update;
    v_from := least(coalesce(v_bal, 0), v_total);
    update wallets set balance = balance - v_from where id = p_wallet;
  end if;
  insert into bar_sales (event_id, station, items, total, from_wallet, wallet_id, paid_extra, extra_method, by)
  values (p_event, p_station, p_items, v_total, v_from, p_wallet, v_total - v_from,
          case when v_total > v_from then p_method end, auth.uid())
  returning id into v_sale;
  if v_from > 0 then
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (p_wallet, -v_from, 'consumo', v_sale, auth.uid());
  end if;
  return jsonb_build_object('sale_id', v_sale, 'total', v_total, 'from_wallet', v_from, 'extra', v_total - v_from, 'balance', v_bal - v_from);
end $$;


--
-- Name: bar_charge(uuid, uuid, jsonb, text, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_total int; v_bal int := 0; v_from int := 0; v_sale uuid; v_prev bar_sales;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_prev from bar_sales where client_ref = p_ref;
  if found then
    return jsonb_build_object('sale_id', v_prev.id, 'total', v_prev.total, 'from_wallet', v_prev.from_wallet, 'extra', v_prev.paid_extra,
      'balance', (select balance from wallets where id = v_prev.wallet_id), 'repetido', true);
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
     or exists (select 1 from jsonb_array_elements(p_items) i where coalesce((i->>'quantity')::int, 0) < 1 or (i->>'quantity')::int > 50) then
    raise exception 'Pedido inválido' using errcode = '22023';
  end if;
  if p_method not in ('efectivo', 'qr_mp') then raise exception 'Medio de pago inválido' using errcode = '22023'; end if;
  select sum(p.price * (i->>'quantity')::int) into v_total
    from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event and p.active;
  if v_total is null or v_total <= 0 or (select count(*) from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event and p.active) <> jsonb_array_length(p_items) then
    raise exception 'Hay un producto que no está en la carta' using errcode = '22023';
  end if;
  if p_wallet is not null then
    select balance into v_bal from wallets where id = p_wallet and event_id = p_event for update;
    if not found then raise exception 'Saldo inexistente' using errcode = '22023'; end if;
    v_from := least(coalesce(v_bal, 0), v_total);
    update wallets set balance = balance - v_from where id = p_wallet;
  end if;
  insert into bar_sales (event_id, station, items, total, from_wallet, wallet_id, paid_extra, extra_method, by, client_ref)
  values (p_event, p_station, p_items, v_total, v_from, p_wallet, v_total - v_from,
          case when v_total > v_from then p_method end, auth.uid(), p_ref)
  returning id into v_sale;
  if v_from > 0 then
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (p_wallet, -v_from, 'consumo', v_sale, auth.uid());
  end if;
  return jsonb_build_object('sale_id', v_sale, 'total', v_total, 'from_wallet', v_from, 'extra', v_total - v_from, 'balance', v_bal - v_from);
end $$;


--
-- Name: bar_charge_v2(uuid, uuid, jsonb, text, text, uuid, uuid, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_charge_v2(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid, p_perk uuid DEFAULT NULL::uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_total int; v_disc int := 0; v_net int; v_bal int := 0; v_from int := 0; v_sale uuid; v_prev bar_sales;
        v_l benefit_links; v_b benefits; v_n int;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_prev from bar_sales where client_ref = p_ref;
  if found then
    return jsonb_build_object('sale_id', v_prev.id, 'total', v_prev.total, 'discount', v_prev.discount, 'from_wallet', v_prev.from_wallet,
      'extra', v_prev.paid_extra, 'balance', (select balance from wallets where id = v_prev.wallet_id), 'repetido', true);
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
     or exists (select 1 from jsonb_array_elements(p_items) i where coalesce((i->>'quantity')::int, 0) < 1 or (i->>'quantity')::int > 50) then
    raise exception 'Pedido inválido' using errcode = '22023';
  end if;
  if p_method not in ('efectivo', 'qr_mp') then raise exception 'Medio de pago inválido' using errcode = '22023'; end if;
  select sum(p.price * (i->>'quantity')::int), count(*) into v_total, v_n
    from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid and p.event_id = p_event;
  if v_total is null or v_n <> jsonb_array_length(p_items) then raise exception 'Hay un producto que no está en la carta' using errcode = '22023'; end if;

  if p_perk is not null then
    select * into v_l from benefit_links where id = p_perk and event_id = p_event for update;
    select * into v_b from benefits where id = v_l.benefit_id;
    if v_l.id is null or v_l.revoked or v_l.redeemed_at is null or v_l.used_at is not null or v_b.kind not in ('producto', 'descuento') then
      raise exception 'Ese beneficio ya se usó o no es válido.' using errcode = '22023';
    end if;
    if v_b.kind = 'producto' then
      select coalesce(sum(p.price * least((i->>'quantity')::int, v_b.quantity)), 0) into v_disc
        from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid where p.id = v_b.product_id;
      if v_disc = 0 then raise exception 'Agregá % al pedido para usar el beneficio.', (select name from bar_products where id = v_b.product_id) using errcode = '22023'; end if;
    else
      select coalesce(sum(p.price * (i->>'quantity')::int), 0) into v_disc
        from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid
       where v_b.category is null or p.category = v_b.category;
      v_disc := least(v_disc, case when coalesce(v_b.pct, 0) > 0 then round(v_disc * v_b.pct / 100.0)::int else coalesce(v_b.amount, 0) end);
    end if;
  end if;
  v_net := greatest(v_total - v_disc, 0);

  if p_wallet is not null and v_net > 0 then
    select balance into v_bal from wallets where id = p_wallet and event_id = p_event for update;
    if not found then raise exception 'Saldo inexistente' using errcode = '22023'; end if;
    v_from := least(coalesce(v_bal, 0), v_net);
    update wallets set balance = balance - v_from where id = p_wallet;
  end if;
  insert into bar_sales (event_id, station, items, total, discount, perk_link, from_wallet, wallet_id, paid_extra, extra_method, by, client_ref, at)
  values (p_event, p_station, (select jsonb_agg(i || jsonb_build_object('unit_price', p.price)) from jsonb_array_elements(p_items) i join bar_products p on p.id = (i->>'product_id')::uuid), v_total, v_disc, p_perk, v_from, p_wallet, v_net - v_from,
          case when v_net > v_from then p_method end, auth.uid(), p_ref, least(coalesce(p_at, now()), now()))
  returning id into v_sale;
  if v_from > 0 then
    insert into wallet_txns (wallet_id, amount, reason, bar_sale_id, by) values (p_wallet, -v_from, 'consumo', v_sale, auth.uid());
  end if;
  if p_perk is not null then update benefit_links set used_at = now(), used_sale = v_sale where id = p_perk; end if;
  return jsonb_build_object('sale_id', v_sale, 'total', v_total, 'discount', v_disc, 'from_wallet', v_from, 'extra', v_net - v_from,
                            'balance', case when p_wallet is not null then v_bal - v_from end);
end $$;


--
-- Name: bar_close(uuid, text, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_close(p_event uuid, p_station text, p_counted integer, p_note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_sys int; v_start timestamptz; v_end timestamptz;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_counted is null or p_counted < 0 or nullif(btrim(p_station), '') is null then
    raise exception 'Cierre inválido' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_event::text || ':' || p_station, 0));
  select coalesce(max(period_end), '-infinity'::timestamptz) into v_start
    from bar_closings where event_id = p_event and station = p_station;
  v_end := clock_timestamp();
  select coalesce(sum(paid_extra), 0) into v_sys from bar_sales
    where event_id = p_event and station = p_station and extra_method = 'efectivo' and voided_at is null
      and accepted_at >= v_start and accepted_at < v_end;
  insert into bar_closings (event_id, station, system_cash, counted_cash, note, at, period_start, period_end)
    values (p_event, p_station, v_sys, p_counted, nullif(p_note, ''), v_end, v_start, v_end);
  return jsonb_build_object('system_cash', v_sys, 'counted_cash', p_counted, 'difference', p_counted - v_sys,
    'period_start', v_start, 'period_end', v_end);
end $$;


--
-- Name: bar_control(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_control(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'cajas', coalesce((select jsonb_agg(x order by x->>'abierta_a') from (
      select jsonb_build_object('id', s.id, 'user_id', s.user_id, 'nombre', p.name, 'barra', s.station, 'abierta_a', s.opened_at, 'cerrada_a', s.closed_at,
        'fondo', s.opening_float, 'cerrada', s.closed_at is not null, 'por_encargado', s.closed_by is not null and s.closed_by <> s.user_id,
        'cerrada_por', cb.name, 'nota_cierre', s.close_note, 'nota_revision', s.review_note,
        'ventas', (select count(*) from bar_sales where shift_id = s.id and voided_at is null),
        'total', coalesce((select sum(total) from bar_sales where shift_id = s.id and voided_at is null), 0),
        'efectivo', coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'efectivo' and voided_at is null), 0),
        'transferencia', coalesce((select sum(paid_extra) from bar_sales where shift_id = s.id and extra_method = 'qr_mp' and voided_at is null), 0),
        'saldo', coalesce((select sum(from_wallet + discount) from bar_sales where shift_id = s.id and voided_at is null), 0),
        'anuladas', (select count(*) from bar_sales where shift_id = s.id and voided_at is not null),
        'anuladas_total', coalesce((select sum(total) from bar_sales where shift_id = s.id and voided_at is not null), 0),
        'anuladas_con_pedido', (select count(*) from bar_void_requests r join bar_sales z on z.id = r.sale_id where z.shift_id = s.id and r.status = 'aprobada'),
        'retiros', coalesce((select sum(amount) from bar_withdrawals where shift_id = s.id), 0),
        'esperado', case when s.closed_at is null then private.bar_shift_expected(s.id) else s.expected_cash end,
        'contado', s.counted_cash, 'diferencia', s.difference) x
        from bar_shifts s join profiles p on p.id = s.user_id left join profiles cb on cb.id = s.closed_by where s.event_id = p_event) q), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(x order by x->>'pedido_a' desc) from (
      select jsonb_build_object('id', r.id, 'estado', r.status, 'motivo', r.reason, 'pedido_a', r.requested_at, 'resuelto_a', r.decided_at, 'nota', r.decision_note,
        'quien', p.name, 'resolvio', d.name, 'barra', sh.station, 'total', s.total, 'venta_a', s.at,
        'productos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', bp.name, 'cantidad', (i->>'quantity')::int)), '[]'::jsonb)
                        from jsonb_array_elements(s.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid)) x
        from bar_void_requests r join bar_sales s on s.id = r.sale_id join profiles p on p.id = r.requested_by
        left join profiles d on d.id = r.decided_by left join bar_shifts sh on sh.id = s.shift_id
       where r.event_id = p_event order by r.requested_at desc limit 100) q), '[]'::jsonb),
    'anulaciones', coalesce((select jsonb_agg(x order by x->>'hora' desc) from (
      select jsonb_build_object('shift_id', s.shift_id, 'hora', s.voided_at, 'motivo', s.void_reason, 'total', s.total, 'con_pedido', s.void_requested_by is not null) x
        from bar_sales s where s.event_id = p_event and s.voided_at is not null order by s.voided_at desc limit 300) q), '[]'::jsonb),
    'inventario', private.bar_stock_rows(p_event),
    'retiros', coalesce((select jsonb_agg(x order by x->>'hora') from (
      select jsonb_build_object('shift_id', w.shift_id, 'monto', w.amount, 'hora', w.at, 'por', p.name, 'nota', w.note) x
        from bar_withdrawals w left join profiles p on p.id = w.by where w.event_id = p_event) q), '[]'::jsonb));
end $$;


--
-- Name: bar_lookup(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_lookup(p_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb := private.verify_qr(p_token); v_t tickets; v_w wallets; v_type text;
begin
  if not (v->>'ok')::boolean then return v; end if;
  if not private.has_role((v->>'event_id')::uuid, 'barra') and not private.is_owner((v->>'event_id')::uuid) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select * into v_t from tickets where id = (v->>'ticket_id')::uuid;
  if v_t.status = 'anulada' then return jsonb_build_object('ok', false, 'reason', 'anulada', 'name', v_t.holder_name); end if;
  select name into v_type from ticket_types where id = v_t.ticket_type_id;
  select * into v_w from wallets where id = v_t.wallet_id;
  return jsonb_build_object('ok', true, 'ticket_id', v_t.id, 'name', v_t.holder_name, 'type', v_type, 'seat_role', v_t.seat_role,
    'wallet_id', v_w.id, 'balance', v_w.balance, 'initial', v_w.initial);
end $$;


--
-- Name: bar_lookup_v2(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_lookup_v2(p_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb; v_id uuid := (private.qr_verify(p_token)->>'id')::uuid;
begin
  if private.other_party(v_id) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta') || coalesce(private.party_of(v_id), '{}');
  else
    v := private.bar_lookup_v2_core(p_token);
    v_id := coalesce((v->>'ticket_id')::uuid, v_id);
  end if;
  perform private.log_scan('barra', 'consulta', v_id, v, null, null, now(), p_token);
  return v;
end $$;


--
-- Name: bar_margin(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_margin(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_out jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  with sales as (
    select s.id, s.shift_id, s.station, s.by, s.total, s.items,
      coalesce((select sum((i->>'quantity')::numeric * (i->>'unit_price')::numeric) from jsonb_array_elements(s.items) i), 0) as list_total
      from bar_sales s where s.event_id = p_event and s.voided_at is null
  ), lines as (
    select sa.shift_id, sa.station, sa.by, (i->>'product_id')::uuid as product_id, (i->>'quantity')::int as qty,
      -- Lo cobrado de verdad: si la venta tuvo un beneficio, se reparte en proporción entre sus productos.
      case when sa.list_total > 0 then (i->>'quantity')::numeric * (i->>'unit_price')::numeric * sa.total / sa.list_total else 0 end as charged
      from sales sa, jsonb_array_elements(sa.items) i
  ), closed as (
    select l.*, c.unit_cost, p.name from lines l join bar_product_costs c on c.product_id = l.product_id and c.unit_cost is not null
      join bar_products p on p.id = l.product_id
  )
  select jsonb_build_object(
    'cobrado', coalesce((select round(sum(charged))::bigint from closed), 0),
    'costo', coalesce((select sum(qty::bigint * unit_cost) from closed), 0),
    'unidades', coalesce((select sum(qty) from closed), 0),
    'productos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', name, 'vendidas', q, 'cobrado', ch, 'costo', co, 'costo_unidad', uc) order by ch - co desc, name)
        from (select product_id id, name, unit_cost uc, sum(qty) q, round(sum(charged))::bigint ch, sum(qty::bigint * unit_cost) co from closed group by 1, 2, 3) x), '[]'::jsonb),
    'por_caja', coalesce((select jsonb_agg(jsonb_build_object('caja', shift_id, 'barra', station, 'barman', who, 'cobrado', ch, 'costo', co) order by station, who)
        from (select c.shift_id, coalesce(c.station, 'Barra') station, coalesce(u.name, 'Sin nombre') who, round(sum(c.charged))::bigint ch, sum(c.qty::bigint * c.unit_cost) co
                from closed c left join profiles u on u.id = c.by group by 1, 2, 3) x), '[]'::jsonb),
    'sin_costo', coalesce((select jsonb_agg(p.name order by p.name) from bar_products p
        where p.event_id = p_event and p.track_stock and not exists (select 1 from bar_product_costs c where c.product_id = p.id and c.unit_cost is not null)), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;


--
-- Name: bar_me(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_me(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_uid uuid := auth.uid(); v_s bar_shifts;
begin
  if v_uid is null or (not private.has_role(p_event, 'barra') and not private.is_owner(p_event)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at is null;
  return jsonb_build_object(
    'encargado', private.is_bar_lead(p_event),
    'caja', case when v_s.id is null then null else private.bar_shift_json(v_s) || jsonb_build_object(
      'ventas', (select count(*) from bar_sales where shift_id = v_s.id and voided_at is null),
      'retiros', coalesce((select jsonb_agg(jsonb_build_object('monto', w.amount, 'hora', w.at, 'por', p.name, 'nota', w.note) order by w.at)
                             from bar_withdrawals w left join profiles p on p.id = w.by where w.shift_id = v_s.id), '[]'::jsonb)) end,
    'pedidos', coalesce((select jsonb_agg(x order by x->>'pedido_a' desc) from (
      select jsonb_build_object('id', r.id, 'ref', s.client_ref, 'estado', r.status, 'motivo', r.reason, 'nota', r.decision_note,
             'total', s.total, 'pedido_a', r.requested_at, 'resuelto_a', r.decided_at) x
        from bar_void_requests r join bar_sales s on s.id = r.sale_id
       where r.requested_by = v_uid and r.event_id = p_event and r.requested_at > now() - interval '12 hours'
       order by r.requested_at desc limit 8) q), '[]'::jsonb),
    'por_resolver', case when private.is_bar_lead(p_event) then (select count(*) from bar_void_requests where event_id = p_event and status = 'pendiente') else 0 end);
end $$;


--
-- Name: bar_my_sales(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_my_sales(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_uid uuid := auth.uid(); v_s bar_shifts;
begin
  if v_uid is null or (not private.has_role(p_event, 'barra') and not private.is_owner(p_event)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at is null;
  if v_s.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x->>'hora' desc) from (
    select jsonb_build_object('ref', s.client_ref, 'hora', s.at, 'total', s.total, 'efectivo', case when s.extra_method = 'efectivo' then s.paid_extra else 0 end,
        'transferencia', case when s.extra_method = 'qr_mp' then s.paid_extra else 0 end, 'saldo', s.from_wallet, 'beneficio', s.discount,
        'anulada', s.voided_at, 'motivo', s.void_reason,
        'productos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', p.name, 'cantidad', (i->>'quantity')::int)), '[]'::jsonb)
                        from jsonb_array_elements(s.items) i left join bar_products p on p.id = (i->>'product_id')::uuid),
        'pedido', (select jsonb_build_object('estado', r.status, 'nota', r.decision_note) from bar_void_requests r where r.sale_id = s.id order by r.requested_at desc limit 1)) x
      from bar_sales s where s.shift_id = v_s.id order by s.at desc limit 60) q), '[]'::jsonb);
end $$;


--
-- Name: bar_shift_close(uuid, integer, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_shift_close(p_event uuid, p_counted integer, p_note text DEFAULT NULL::text, p_shift uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_uid uuid := auth.uid(); v_s bar_shifts; v_cash int; v_wd int; v_exp int;
begin
  if v_uid is null or (not private.has_role(p_event, 'barra') and not private.is_owner(p_event)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_counted is null or p_counted < 0 or p_counted > 50000000 then raise exception 'Revisá la plata que contaste.' using errcode = '22023'; end if;
  if p_shift is null then
    select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at is null for update;
    if not found then
      -- Si la respuesta de un cierre se perdió y se reintenta, se devuelve el mismo resultado.
      select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at > now() - interval '10 minutes' order by closed_at desc limit 1;
      if not found then raise exception 'No tenés una caja abierta.' using errcode = '22023'; end if;
    end if;
  else
    select * into v_s from bar_shifts where id = p_shift and event_id = p_event for update;
    if not found then raise exception 'Esa caja no existe.' using errcode = '22023'; end if;
    if v_s.user_id <> v_uid and not private.is_bar_lead(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  end if;
  if v_s.closed_at is not null then
    return jsonb_build_object('cerrada', true, 'esperado', v_s.expected_cash, 'contado', v_s.counted_cash, 'diferencia', v_s.difference, 'repetido', true);
  end if;
  if exists (select 1 from bar_void_requests r join bar_sales s on s.id = r.sale_id where s.shift_id = v_s.id and r.status = 'pendiente') then
    raise exception 'Hay un pedido para deshacer una venta esperando al encargado. Resolvelo antes de cerrar la caja.' using errcode = '22023';
  end if;
  select coalesce(sum(paid_extra), 0) into v_cash from bar_sales where shift_id = v_s.id and extra_method = 'efectivo' and voided_at is null;
  select coalesce(sum(amount), 0) into v_wd from bar_withdrawals where shift_id = v_s.id;
  v_exp := v_s.opening_float + v_cash - v_wd;
  update bar_shifts set closed_at = now(), closed_by = v_uid, counted_cash = p_counted, expected_cash = v_exp, difference = p_counted - v_exp,
    cash_sales = v_cash, withdrawals = v_wd, close_note = nullif(btrim(coalesce(p_note, '')), '') where id = v_s.id;
  perform private.audit(p_event, 'barra.caja_cerrada', 'bar_shifts', v_s.id::text,
    jsonb_build_object('barra', v_s.station, 'fondo', v_s.opening_float, 'efectivo', v_cash, 'retiros', v_wd, 'esperado', v_exp,
                       'contado', p_counted, 'diferencia', p_counted - v_exp, 'cajero', v_s.user_id, 'por_encargado', v_s.user_id <> v_uid));
  return jsonb_build_object('cerrada', true, 'esperado', v_exp, 'contado', p_counted, 'diferencia', p_counted - v_exp);
end $$;


--
-- Name: bar_shift_open(uuid, text, integer, uuid, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_shift_open(p_event uuid, p_station text, p_float integer, p_ref uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_uid uuid := auth.uid(); v_s bar_shifts; v_station text := btrim(coalesce(p_station, ''));
begin
  if v_uid is null or (not private.has_role(p_event, 'barra') and not private.is_owner(p_event)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_ref is null then raise exception 'Pedido inválido' using errcode = '22023'; end if;
  select * into v_s from bar_shifts where open_ref = p_ref;
  if found then
    if v_s.user_id <> v_uid then raise exception 'Sin permiso' using errcode = '42501'; end if;
    return private.bar_shift_json(v_s);
  end if;
  if v_station = '' or length(v_station) > 40 then raise exception 'Ponele un nombre a la barra (hasta 40 letras).' using errcode = '22023'; end if;
  if p_float is null or p_float < 0 or p_float > 5000000 then raise exception 'Revisá la plata con la que abrís la caja.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('shift:' || p_event::text || ':' || v_uid::text, 0));
  select * into v_s from bar_shifts where event_id = p_event and user_id = v_uid and closed_at is null;
  if found then return private.bar_shift_json(v_s) || jsonb_build_object('ya_abierta', true); end if;
  insert into bar_shifts (event_id, user_id, station, opening_float, open_ref, client_opened_at)
  values (p_event, v_uid, v_station, p_float, p_ref, case when p_at between now() - interval '12 hours' and now() then p_at end)
  returning * into v_s;
  perform private.audit(p_event, 'barra.caja_abierta', 'bar_shifts', v_s.id::text, jsonb_build_object('barra', v_station, 'fondo', p_float));
  return private.bar_shift_json(v_s);
end $$;


--
-- Name: bar_shift_review(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_shift_review(p_shift uuid, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_s bar_shifts;
begin
  select * into v_s from bar_shifts where id = p_shift;
  if not found then raise exception 'Esa caja no existe.' using errcode = '22023'; end if;
  if auth.uid() is null or not private.is_owner(v_s.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update bar_shifts set review_note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now() where id = v_s.id;
  perform private.audit(v_s.event_id, 'barra.caja_revisada', 'bar_shifts', v_s.id::text, jsonb_build_object('nota', nullif(btrim(coalesce(p_note, '')), ''), 'cajero', v_s.user_id));
end $$;


--
-- Name: bar_stock_count(uuid, text, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_stock_count(p_event uuid, p_kind text, p_items jsonb, p_note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_i jsonb; v_n int := 0; v_p bar_products;
begin
  if auth.uid() is null or not private.is_bar_lead(p_event) then raise exception 'Solo un encargado o un dueño puede contar el inventario.' using errcode = '42501'; end if;
  if p_kind not in ('apertura', 'reposicion', 'merma', 'cierre') then raise exception 'Tipo de conteo inválido.' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 200 then raise exception 'No hay nada para guardar.' using errcode = '22023'; end if;
  for v_i in select value from jsonb_array_elements(p_items) loop
    select * into v_p from bar_products where id = (v_i->>'product_id')::uuid and event_id = p_event and track_stock;
    if not found then raise exception 'Hay un producto que no se cuenta.' using errcode = '22023'; end if;
    if coalesce((v_i->>'qty')::int, -1) not between 0 and 100000 then raise exception 'Revisá las cantidades.' using errcode = '22023'; end if;
    if p_kind in ('reposicion', 'merma') and (v_i->>'qty')::int = 0 then continue; end if;
    insert into bar_stock_counts (event_id, product_id, kind, qty, note, client_ref)
      values (p_event, v_p.id, p_kind, (v_i->>'qty')::int, nullif(btrim(coalesce(p_note, '')), ''), nullif(v_i->>'ref', '')::uuid)
      on conflict (client_ref) do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  if v_n > 0 then
    perform private.audit(p_event, 'barra.inventario', 'bar_stock_counts', p_kind, jsonb_build_object('tipo', p_kind, 'productos', v_n, 'nota', nullif(btrim(coalesce(p_note, '')), '')));
  end if;
  return jsonb_build_object('guardados', v_n);
end $$;


--
-- Name: bar_stock_left(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_stock_left(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not (private.is_owner(p_event) or private.has_role(p_event, 'barra')) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r->>'id', 'quedan', (r->>'deberia')::int,
             'base', (r->>'apertura')::int + coalesce((r->>'reposiciones')::int, 0)))
      from jsonb_array_elements(private.bar_stock_rows(p_event)) r
     where r->>'apertura' is not null and r->>'cierre' is null
  ), '[]'::jsonb);
end $$;


--
-- Name: bar_stock_status(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_stock_status(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_bar_lead(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return private.bar_stock_rows(p_event);
end $$;


--
-- Name: bar_summary(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_summary(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v jsonb;
begin
  if not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  with s as (select * from bar_sales where event_id = p_event and voided_at is null)
  select jsonb_build_object(
    'total', coalesce((select sum(total) from s), 0),
    'sales', (select count(*) from s),
    'cash', coalesce((select sum(paid_extra) from s where extra_method = 'efectivo'), 0),
    'digital', coalesce((select sum(paid_extra) from s where extra_method = 'qr_mp'), 0),
    'wallet', coalesce((select sum(from_wallet) from s), 0),
    'discount', coalesce((select sum(discount) from s), 0),
    'stations', coalesce((select jsonb_agg(x order by x->>'station') from (
      select jsonb_build_object('station', names.station,
        'total', coalesce((select sum(total) from s where station = names.station), 0),
        'cash', coalesce((select sum(paid_extra) from s where station = names.station and extra_method = 'efectivo'), 0),
        'digital', coalesce((select sum(paid_extra) from s where station = names.station and extra_method = 'qr_mp'), 0),
        'wallet', coalesce((select sum(from_wallet) from s where station = names.station), 0),
        'sales', (select count(*) from s where station = names.station),
        'open_cash', coalesce((select sum(paid_extra) from s where station = names.station and extra_method = 'efectivo'
          and accepted_at >= coalesce(last_close.period_end, '-infinity'::timestamptz)), 0),
        'last_close', case when last_close.id is null then null else jsonb_build_object(
          'system_cash', last_close.system_cash, 'counted_cash', last_close.counted_cash,
          'difference', last_close.counted_cash - last_close.system_cash,
          'period_start', last_close.period_start, 'period_end', last_close.period_end) end) x
      from (select station from s union select station from bar_closings where event_id = p_event) names
      left join lateral (select * from bar_closings where event_id = p_event and station = names.station
        order by period_end desc, id desc limit 1) last_close on true) q), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(x order by (x->>'units')::int desc) from (
      select jsonb_build_object('product_id', (i->>'product_id'), 'name', p.name, 'units', sum((i->>'quantity')::int), 'amount', sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, p.price))) x
      from s, jsonb_array_elements(s.items) i join bar_products p on p.id = (i->>'product_id')::uuid group by i->>'product_id', p.name) q), '[]'::jsonb),
    'hours', coalesce((select jsonb_agg(x order by x->>'hour') from (
      select jsonb_build_object('hour', to_char(date_trunc('hour', at at time zone 'America/Argentina/Buenos_Aires'), 'HH24:00'), 'total', sum(total)) x
      from s group by date_trunc('hour', at at time zone 'America/Argentina/Buenos_Aires')) q), '[]'::jsonb)
  ) into v;
  return v;
end $$;


--
-- Name: bar_void(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_void(p_ref uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  raise exception 'Actualizá la app: ahora para deshacer una venta hay que escribir el motivo.' using errcode = '22023';
end $$;


--
-- Name: bar_void_decide(uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_void_decide(p_request uuid, p_approve boolean, p_note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_uid uuid := auth.uid(); v_r bar_void_requests; v_s bar_sales; v_sh bar_shifts;
begin
  select * into v_r from bar_void_requests where id = p_request for update;
  if not found then raise exception 'Ese pedido no existe.' using errcode = '22023'; end if;
  if v_uid is null or not private.is_bar_lead(v_r.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_r.status <> 'pendiente' then return jsonb_build_object('estado', v_r.status, 'repetido', true); end if;
  if v_r.requested_by = v_uid and not private.is_owner(v_r.event_id) then raise exception 'No podés resolver tu propio pedido: que lo haga otra persona.' using errcode = '42501'; end if;
  select * into v_s from bar_sales where id = v_r.sale_id for update;
  select * into v_sh from bar_shifts where id = v_s.shift_id;
  if p_approve and v_sh.closed_at is not null and not private.is_owner(v_r.event_id) then
    raise exception 'Esa caja ya está cerrada: lo resuelve un dueño.' using errcode = '22023';
  end if;
  if p_approve then perform private.bar_apply_void(v_s.id, v_r.reason, v_r.requested_by); end if;
  update bar_void_requests set status = case when p_approve then 'aprobada' else 'rechazada' end, decided_by = v_uid, decided_at = now(),
    decision_note = nullif(btrim(coalesce(p_note, '')), '') where id = v_r.id;
  perform private.audit(v_r.event_id, 'barra.anulacion_resuelta', 'bar_sales', v_s.id::text,
    jsonb_build_object('aprobada', p_approve, 'motivo', v_r.reason, 'total', v_s.total, 'nota', nullif(btrim(coalesce(p_note, '')), '')));
  return jsonb_build_object('estado', case when p_approve then 'aprobada' else 'rechazada' end);
end $$;


--
-- Name: bar_void_v2(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_void_v2(p_ref uuid, p_reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_s bar_sales; v_uid uuid := auth.uid(); v_sh bar_shifts; v_reason text := btrim(coalesce(p_reason, '')); v_recent boolean; v_req uuid;
begin
  select * into v_s from bar_sales where client_ref = p_ref for update;
  if not found then return jsonb_build_object('estado', 'no_existe'); end if;
  if v_uid is null or (not private.has_role(v_s.event_id, 'barra') and not private.is_owner(v_s.event_id)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_s.voided_at is not null then return jsonb_build_object('estado', 'ya_anulada'); end if;
  if length(v_reason) < 3 then raise exception 'Escribí el motivo.' using errcode = '22023'; end if;
  select * into v_sh from bar_shifts where id = v_s.shift_id;
  v_recent := least(now() - v_s.at, now() - v_s.accepted_at) <= interval '5 minutes';
  if private.is_bar_lead(v_s.event_id) and (v_s."by" <> v_uid or v_recent or private.is_owner(v_s.event_id)) then
    if v_sh.closed_at is not null and not private.is_owner(v_s.event_id) then raise exception 'Esa caja ya está cerrada: lo resuelve un dueño.' using errcode = '22023'; end if;
    perform private.bar_apply_void(v_s.id, v_reason, case when v_s."by" <> v_uid then v_s."by" end);
    return jsonb_build_object('estado', 'anulada');
  end if;
  if v_s."by" <> v_uid then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_sh.closed_at is not null then raise exception 'Tu caja ya está cerrada: pedile a un dueño que lo revise.' using errcode = '22023'; end if;
  if v_recent then
    perform private.bar_apply_void(v_s.id, v_reason, null);
    return jsonb_build_object('estado', 'anulada');
  end if;
  insert into bar_void_requests (event_id, sale_id, requested_by, reason) values (v_s.event_id, v_s.id, v_uid, v_reason)
    on conflict (sale_id) where status = 'pendiente' do nothing returning id into v_req;
  if v_req is null then select id into v_req from bar_void_requests where sale_id = v_s.id and status = 'pendiente'; end if;
  perform private.audit(v_s.event_id, 'barra.anulacion_pedida', 'bar_sales', v_s.id::text, jsonb_build_object('motivo', v_reason, 'total', v_s.total));
  return jsonb_build_object('estado', 'pedido', 'pedido', v_req);
end $$;


--
-- Name: bar_withdraw(uuid, uuid, integer, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bar_withdraw(p_event uuid, p_shift uuid, p_amount integer, p_ref uuid, p_note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_uid uuid := auth.uid(); v_s bar_shifts;
begin
  if v_uid is null or not private.is_bar_lead(p_event) then raise exception 'Solo un encargado o un dueño puede retirar plata.' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 5000000 then raise exception 'Revisá el monto a retirar.' using errcode = '22023'; end if;
  if p_ref is null then raise exception 'Pedido inválido' using errcode = '22023'; end if;
  select * into v_s from bar_shifts where id = p_shift and event_id = p_event for update;
  if not found then raise exception 'Esa caja no existe.' using errcode = '22023'; end if;
  if v_s.user_id = v_uid then raise exception 'No podés retirar de tu propia caja: que lo haga otra persona.' using errcode = '42501'; end if;
  if exists (select 1 from bar_withdrawals where client_ref = p_ref) then
    return jsonb_build_object('repetido', true, 'esperado', private.bar_shift_expected(v_s.id));
  end if;
  if v_s.closed_at is not null then raise exception 'Esa caja ya está cerrada.' using errcode = '22023'; end if;
  insert into bar_withdrawals (event_id, shift_id, amount, note, client_ref) values (p_event, v_s.id, p_amount, nullif(btrim(coalesce(p_note, '')), ''), p_ref);
  perform private.audit(p_event, 'barra.retiro', 'bar_shifts', v_s.id::text, jsonb_build_object('monto', p_amount, 'cajero', v_s.user_id, 'barra', v_s.station));
  return jsonb_build_object('esperado', private.bar_shift_expected(v_s.id));
end $$;


--
-- Name: benefit_preview(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.benefit_preview(p_token text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((
    select jsonb_build_object('title', b.title, 'kind', b.kind, 'quantity', b.quantity, 'amount', b.amount, 'pct', b.pct,
      'type_name', tt.name, 'product_name', bp.name,
      'state', case when l.revoked then 'anulado' when l.claimed_by is not null then 'reclamado'
                    when b.claim_until is not null and b.claim_until < now() then 'vencido' else 'disponible' end,
      'mine', l.claimed_by = auth.uid())
      from benefit_links l join benefits b on b.id = l.benefit_id
      left join ticket_types tt on tt.id = b.ticket_type_id left join bar_products bp on bp.id = b.product_id
     where l.token = p_token), jsonb_build_object('state', 'no_existe'));
$$;


--
-- Name: cancel_pending_order(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_pending_order(p_order uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders;
begin
  if auth.uid() is null then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into v_o from orders where id = p_order and buyer_id = auth.uid() for update;
  if not found then raise exception 'No encontramos esa compra.' using errcode = '22023'; end if;
  if v_o.status <> 'pendiente' then raise exception 'Esa compra ya no está pendiente.' using errcode = '22023'; end if;
  if v_o.pay_method = 'transferencia' and v_o.transfer_reported_at is not null then
    raise exception 'Ya avisaste la transferencia: esperá a que el equipo la revise.' using errcode = '22023';
  end if;
  perform confirm_payment(v_o.id, null, false);
end $$;


--
-- Name: cash_sale(uuid, uuid, integer, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cash_sale(p_event uuid, p_ticket_type uuid, p_quantity integer, p_buyer jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  v_uid uuid := auth.uid(); v_p promoters; v_batch batches; v_type ticket_types;
  v_owed int; v_amount int; v_order uuid; v_buyer uuid; v_parent uuid; v_owner boolean;
  v_name text := btrim(coalesce(p_buyer->>'name', ''));
  v_dni text := regexp_replace(coalesce(p_buyer->>'dni', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_buyer->>'email', '')));
begin
  v_owner := private.is_owner(p_event);
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido del comprador.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  select * into v_p from promoters where user_id = v_uid and event_id = p_event for update;   -- serializa sus ventas
  if not found and not v_owner then raise exception 'No tenés código de pública. Pedile a un dueño que te lo active.' using errcode = '22023'; end if;
  if exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'Esa persona está bloqueada: no se le puede vender.' using errcode = '42501';
  end if;

  select * into v_type from ticket_types where id = p_ticket_type and event_id = p_event;
  if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > v_type.max_per_order then raise exception 'Podés vender hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;
  if not v_owner and coalesce((select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
      where i.ticket_type_id = p_ticket_type and o.status in ('pendiente', 'pagada') and o.buyer_dni = v_dni), 0) + p_quantity > v_type.max_per_order then
    raise exception 'El máximo por persona de % es %: ese DNI ya tiene entradas.', v_type.name, v_type.max_per_order using errcode = '22023';
  end if;
  select * into v_batch from batches
   where ticket_type_id = p_ticket_type and sold + reserved < quota
     and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
   order by sort_order limit 1 for update;
  if not found or v_batch.quota - v_batch.sold - v_batch.reserved < p_quantity then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;

  v_amount := v_batch.price * p_quantity;
  if v_p.user_id is not null then
    select coalesce(sum(amount) filter (where kind in ('venta', 'ajuste')), 0) - coalesce(sum(amount) filter (where kind = 'rendicion'), 0)
      into v_owed from cash_ledger where event_id = p_event and promoter_id = v_uid;
    if v_owed + v_amount > v_p.cash_limit then
      raise exception 'Superás tu tope de efectivo sin rendir (%). Rendile a tu organizador primero.', v_p.cash_limit using errcode = '22023';
    end if;
  end if;

  -- Comprador: si ya tiene cuenta, la entrada es suya ya; si no, la reclama al registrarse con ese mail.
  select id into v_buyer from profiles where lower(email) = v_email;
  insert into orders (event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status, subtotal, total, created_by, paid_at)
  values (p_event, coalesce(v_buyer, v_uid), v_name, v_dni, v_email, case when v_p.user_id is not null then v_uid end, 'efectivo', 'pendiente', v_amount, v_amount, v_uid, now())
  returning id into v_order;
  insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee) values (v_order, v_batch.id, p_ticket_type, p_quantity, v_batch.price, 0);
  update batches set reserved = reserved + p_quantity where id = v_batch.id;
  perform confirm_payment(v_order, null, true);
  if v_buyer is null then
    update tickets set owner_id = null, holder_email = v_email where order_id = v_order;
  end if;

  select parent_id into v_parent from event_roles where user_id = v_uid and event_id = p_event and role = 'rrpp';
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, order_id, by)
  values (p_event, 'venta', v_amount, v_uid, coalesce(v_parent, v_uid), v_order, v_uid);
  perform private.audit(p_event, 'venta.efectivo', 'order', v_order::text, jsonb_build_object('monto', v_amount, 'comprador', v_name));
  return v_order;
end $_$;


--
-- Name: cash_void(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cash_void(p_order uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_i order_items; v_parent uuid;
begin
  select * into v_o from orders where id = p_order for update;
  if not found or v_o.channel <> 'efectivo' then raise exception 'Esa venta en efectivo no existe.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_o.status <> 'pagada' then raise exception 'La venta ya estaba anulada.' using errcode = '22023'; end if;
  if exists (select 1 from tickets where order_id = p_order and status = 'usada') then raise exception 'Una de las entradas ya ingresó: no se puede anular.' using errcode = '22023'; end if;
  update orders set status = 'anulada' where id = p_order;
  update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
  update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
  for v_i in select * from order_items where order_id = p_order loop
    update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
  end loop;
  select parent_id into v_parent from event_roles where user_id = v_o.created_by and event_id = v_o.event_id and role = 'rrpp';
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, order_id, by)
  values (v_o.event_id, 'ajuste', -v_o.total, v_o.created_by, coalesce(v_parent, v_o.created_by), p_order, auth.uid());
  perform private.audit(v_o.event_id, 'venta.anular', 'order', p_order::text, jsonb_build_object('monto', v_o.total, 'comprador', v_o.buyer_name));
end $$;


--
-- Name: catalog_batches(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.catalog_batches(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,'ticket_type_id',b.ticket_type_id,'name',b.name,'sort_order',b.sort_order,
    'price',b.price,'service_fee',b.service_fee,'opens_at',b.opens_at,'closes_at',b.closes_at,
    'updated_at',b.updated_at,'free',b.free,'bar_credit',b.bar_credit,'entry_until',b.entry_until,
    'max_per_dni',b.max_per_dni,'description',b.description,
    'available_units',least(greatest(0,b.quota-b.sold-b.reserved),greatest(1,t.max_per_order)),
    'remaining',case when coalesce((e.settings->>'show_remaining')::boolean,false) then greatest(0,b.quota-b.sold-b.reserved) end,
    'has_capacity',b.quota>0,'has_sales',b.sold>0,
    'low_stock',greatest(0,b.quota-b.sold-b.reserved)<=greatest(15,round(b.quota*0.2))) order by b.sort_order),'[]'::jsonb)
  from public.batches b join public.ticket_types t on t.id=b.ticket_type_id join public.events e on e.id=t.event_id
  where t.event_id=p_event and (select private.catalog_visible(p_event));
$$;


--
-- Name: check_in(uuid, text, text, boolean, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_in(p_ticket uuid, p_gate text, p_device text, p_offline boolean DEFAULT false, p_at timestamp with time zone DEFAULT now()) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_t tickets; v_bal int; v_deadline timestamptz; v_vip boolean; v_due int;
begin
  select * into v_t from tickets where id=p_ticket for update;
  if not found then return jsonb_build_object('ok',false,'reason','no_existe'); end if;
  if not private.has_role(v_t.event_id,'puerta') and not private.is_owner(v_t.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_t.status='anulada' then return jsonb_build_object('ok',false,'reason','anulada'); end if;
  if v_t.status='usada' then return jsonb_build_object('ok',false,'reason','usada','used_at',v_t.used_at,'name',v_t.holder_name); end if;
  if exists(select 1 from blacklist where event_id=v_t.event_id and dni=v_t.holder_dni) then
    return jsonb_build_object('ok',false,'reason','blacklist','name',v_t.holder_name);
  end if;
  select private.night_deadline(e.starts_at,b.entry_until),tt.vip into v_deadline,v_vip
    from batches b join events e on e.id=v_t.event_id join ticket_types tt on tt.id=v_t.ticket_type_id where b.id=v_t.batch_id;
  if v_deadline is not null and p_at>v_deadline then
    return jsonb_build_object('ok',false,'reason','horario','name',v_t.holder_name,'deadline',v_deadline);
  end if;
  update tickets set status='usada',used_at=p_at where id=p_ticket;
  insert into checkins(event_id,ticket_id,direction,gate,device_id,scanned_by,at,offline)
    values(v_t.event_id,p_ticket,'in',p_gate,p_device,auth.uid(),p_at,p_offline);
  select balance into v_bal from wallets where id=v_t.wallet_id;
  select greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid) into v_due from orders o where o.id=v_t.order_id;
  return jsonb_build_object('ok',true,'name',v_t.holder_name,'dni',v_t.holder_dni,'wallet_balance',v_bal,
    'vip',coalesce(v_vip,false),'balance_due',coalesce(v_due,0));
end $$;


--
-- Name: check_in_token(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_in_token(p_token text, p_gate text, p_device text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  parts text[] := string_to_array(btrim(coalesce(p_token, '')), '.');
  v_id uuid; v_win text; v_event uuid; v_key text; v_now bigint;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'MC1' then return jsonb_build_object('ok', false, 'reason', 'formato'); end if;
  begin v_id := parts[2]::uuid; exception when others then return jsonb_build_object('ok', false, 'reason', 'formato'); end;
  v_win := parts[3];
  select t.event_id, private.qr_key(s.secret) into v_event, v_key
    from tickets t join ticket_secrets s on s.ticket_id = t.id where t.id = v_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_event, 'puerta') and not private.is_owner(v_event) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  if left(encode(extensions.hmac(v_id::text || '.' || v_win, v_key, 'sha256'), 'hex'), 12) <> lower(parts[4]) then
    return jsonb_build_object('ok', false, 'reason', 'firma_invalida');
  end if;
  if v_win <> 'S' then
    v_now := floor(extract(epoch from now()) / 30);
    -- Ventana actual ± 1 (relojes de celular desfasados). Más vieja = captura de pantalla.
    if v_win !~ '^[0-9]+$' or abs(v_win::bigint - v_now) > 1 then return jsonb_build_object('ok', false, 'reason', 'vencido'); end if;
  end if;
  return check_in(v_id, p_gate, p_device, false, now()) || jsonb_build_object('fijo', v_win = 'S');
end $_$;


--
-- Name: claim_benefit(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_benefit(p_token text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_l benefit_links; v_until timestamptz;
begin
  if auth.uid() is null then raise exception 'Ingresá para reclamar tu beneficio.' using errcode = '28000'; end if;
  select l.* into v_l from benefit_links l where l.token = p_token for update;
  if not found then raise exception 'Ese link no existe.' using errcode = '22023'; end if;
  select claim_until into v_until from benefits where id = v_l.benefit_id;
  if v_l.revoked then raise exception 'Este beneficio fue anulado.' using errcode = '22023'; end if;
  if v_l.claimed_by = auth.uid() then return v_l.id; end if;
  if v_l.claimed_by is not null then raise exception 'Este link ya lo reclamó otra persona.' using errcode = '22023'; end if;
  if v_until is not null and v_until < now() then raise exception 'Se venció el plazo para reclamarlo.' using errcode = '22023'; end if;
  update benefit_links set claimed_by = auth.uid(), claimed_at = now() where id = v_l.id;
  perform private.audit(v_l.event_id, 'beneficio.reclamar', 'benefit_link', v_l.id::text, '{}'::jsonb);
  return v_l.id;
end $$;


--
-- Name: claim_goal_reward(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_goal_reward(p_goal uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_g promoter_goals; v_row jsonb; v_board jsonb; v_count int; v_b uuid; v_l uuid; v_order uuid;
begin
  select * into v_g from promoter_goals where id=p_goal for update;
  if not found or auth.uid() is null or not private.has_role(v_g.event_id,'rrpp') or not v_g.active
    or (v_g.promoter_id is not null and v_g.promoter_id<>auth.uid()) then raise exception 'No podés reclamar este objetivo.' using errcode='42501'; end if;
  select order_id into v_order from goal_awards where goal_id=p_goal and promoter_id=auth.uid();
  if found then return v_order; end if;
  if v_g.reward_ticket_type_id is null then raise exception 'Este objetivo no tiene un premio de entrada o mesa.'; end if;
  if not exists(select 1 from ticket_types where id=v_g.reward_ticket_type_id and event_id=v_g.event_id and archived_at is null) then raise exception 'El premio ya no está disponible.'; end if;
  v_board := promoter_board(v_g.event_id);
  select value into v_row from jsonb_array_elements(v_board->'rows') where (value->>'promoter_id')::uuid=auth.uid();
  v_count := coalesce((v_row->>case when v_board->>'basis'='ingresadas' then 'checked_in' else 'entries' end)::int,0);
  if v_count<v_g.min_count then raise exception 'Todavía no alcanzaste este objetivo.'; end if;
  insert into benefits(event_id,title,kind,ticket_type_id,quantity)
    values(v_g.event_id,'Premio por '||v_g.min_count||' entradas','entrada',v_g.reward_ticket_type_id,v_g.reward_quantity) returning id into v_b;
  insert into benefit_links(benefit_id,event_id,claimed_by,claimed_at) values(v_b,v_g.event_id,auth.uid(),now()) returning id into v_l;
  perform redeem_benefit(v_l);
  select order_id into v_order from benefit_links where id=v_l;
  insert into goal_awards(goal_id,promoter_id,order_id) values(p_goal,auth.uid(),v_order);
  perform private.audit(v_g.event_id,'objetivo.premio','goal',p_goal::text,jsonb_build_object('order_id',v_order));
  return v_order;
end $$;


--
-- Name: confirm_free_order(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.confirm_free_order(p_order uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders;
begin
  select * into v_o from orders where id = p_order for update;
  if not found or v_o.status <> 'pendiente' or v_o.total <> 0 or v_o.pay_method <> 'gratis' then
    raise exception 'Esta compra no es gratis.' using errcode = '22023';
  end if;
  perform confirm_payment(p_order, 'GRATIS-' || v_o.short_code, true);
end $$;


--
-- Name: confirm_mp_payment(uuid, text, text, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_i order_items; v_ok boolean := true; v_other_order uuid; v_needs_manual boolean := false;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;

  if p_payment_id is not null then
    select order_id into v_other_order
      from payment_attempts
     where provider = 'mercadopago' and provider_payment_id = p_payment_id
     for update;
    if found and v_other_order <> p_order then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      values (v_o.event_id, null, 'pago.identidad_invalida', 'orders', p_order::text,
              jsonb_build_object('mp_payment_id', p_payment_id, 'otra_orden', v_other_order));
      return 'pago_asociado_a_otra_orden';
    end if;

    insert into payment_attempts (provider_payment_id, order_id, event_id, status, amount, currency, approved_at, refunded_at)
    values (p_payment_id, p_order, v_o.event_id, p_status, coalesce(p_amount, 0), p_currency,
            case when p_status = 'approved' then now() end,
            case when p_status in ('refunded', 'charged_back') then now() end)
    on conflict (provider, provider_payment_id) do update set
      status = case
        when payment_attempts.status in ('refunded', 'charged_back') and excluded.status not in ('refunded', 'charged_back')
          then payment_attempts.status
        else excluded.status
      end,
      amount = excluded.amount,
      currency = excluded.currency,
      approved_at = coalesce(payment_attempts.approved_at, excluded.approved_at),
      refunded_at = coalesce(payment_attempts.refunded_at, excluded.refunded_at),
      updated_at = now();
  end if;

  if p_status = 'approved' then
    if p_payment_id is not null and v_o.mp_payment_id is not distinct from p_payment_id and v_o.status in ('expirada', 'anulada', 'reembolsada') then return 'repetido'; end if;
    if v_o.status = 'pagada' then
      if v_o.mp_payment_id = p_payment_id then return 'repetido'; end if;
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      select v_o.event_id, null, 'pago.duplicado', 'orders', p_order::text,
             jsonb_build_object('mp_payment_id', p_payment_id, 'pago_principal', v_o.mp_payment_id, 'monto', p_amount, 'total', v_o.total)
       where not exists (
         select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
           and a.action = 'pago.duplicado' and a.detail->>'mp_payment_id' = p_payment_id
       );
      return 'pago_duplicado';
    end if;
    if round(p_amount) <> v_o.total or coalesce(p_currency, '') <> 'ARS' then
      insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
      select v_o.event_id, null, 'pago.monto_distinto', 'orders', p_order::text,
             jsonb_build_object('mp_payment_id', p_payment_id, 'monto', p_amount, 'moneda', p_currency, 'total', v_o.total)
       where not exists (
         select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
           and a.action = 'pago.monto_distinto' and a.detail->>'mp_payment_id' = p_payment_id
       );
      return 'monto_distinto';
    end if;
    if v_o.status = 'expirada' then
      for v_i in select * from order_items where order_id = p_order loop
        if not exists (select 1 from batches where id = v_i.batch_id and sold + reserved + v_i.quantity <= quota) then v_ok := false; end if;
      end loop;
      if v_ok then
        begin
          for v_i in select * from order_items where order_id = p_order loop
            update batches set reserved = reserved + v_i.quantity where id = v_i.batch_id;
          end loop;
        exception when sqlstate '22023' then v_ok := false;
        end;
      end if;
      if not v_ok then
        update orders set status = 'anulada', mp_payment_id = p_payment_id where id = p_order;
        insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
        select v_o.event_id, null, 'pago.sin_cupo', 'orders', p_order::text,
               jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'accion', 'devolver el pago')
         where not exists (
           select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
             and a.action = 'pago.sin_cupo' and a.detail->>'mp_payment_id' = p_payment_id
         );
        return 'sin_cupo';
      end if;
      update orders set status = 'pendiente' where id = p_order;
    end if;
    if v_o.status not in ('pendiente', 'expirada') then return 'estado_' || v_o.status; end if;
    perform confirm_payment(p_order, p_payment_id, true);
    return 'aprobado';
  elsif p_status in ('rejected', 'cancelled') then
    return 'rechazado';
  elsif p_status in ('refunded', 'charged_back') then
    -- Solo el cobro que emitió las entradas puede invalidarlas.
    if v_o.status = 'pagada' and v_o.mp_payment_id = p_payment_id then
      if private.order_has_consumed_value(p_order) then
        v_needs_manual := true;
      else
        update orders set status = 'reembolsada' where id = p_order;
        update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
        update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
        for v_i in select * from order_items where order_id = p_order loop
          update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
        end loop;
      end if;
      if v_needs_manual then
        insert into order_refund_reservations(order_id, payment_id, state)
        values (p_order, p_payment_id, 'manual')
        on conflict (order_id) do update set payment_id = excluded.payment_id, state = 'manual';
      else
        delete from order_refund_reservations where order_id = p_order and payment_id = p_payment_id;
      end if;
    end if;
    insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
    select v_o.event_id, null, 'pago.' || p_status, 'orders', p_order::text,
           jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total,
                              'pago_principal', v_o.mp_payment_id)
     where not exists (
       select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
         and a.action = 'pago.' || p_status and a.detail->>'mp_payment_id' = p_payment_id
     );
    return case when v_needs_manual then 'requiere_ajuste_manual' else 'devuelto' end;
  end if;
  return 'sin_cambios';
end $$;


--
-- Name: confirm_payment(uuid, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.confirm_payment(p_order uuid, p_mp_payment_id text, p_approved boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_i order_items; v_t ticket_types; v_b batches; v_w uuid; v_shared uuid; v_leader uuid; v_id uuid;
        v_credit int; v_people int; n int; m int; v_first text; v_tid uuid;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if v_o.status = 'pagada' then return; end if;
  if v_o.status <> 'pendiente' then raise exception 'Orden no pendiente'; end if;

  for v_i in select * from order_items where order_id = p_order loop
    update batches set reserved = greatest(0, reserved - v_i.quantity),
                       sold = sold + case when p_approved then v_i.quantity else 0 end
     where id = v_i.batch_id;
  end loop;

  if not p_approved then
    update orders set status = 'expirada' where id = p_order;
    update sales_links set order_id = null where order_id = p_order;
    return;
  end if;

  update orders set status = 'pagada', paid_at = now(), mp_payment_id = p_mp_payment_id where id = p_order;
  update coupons set uses = least(uses + 1, max_uses) where event_id = v_o.event_id and code = v_o.coupon_code;
  perform private.issue_settled_order(p_order);
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, null, 'orden.pagada', 'order', p_order::text, jsonb_build_object('pago', p_mp_payment_id, 'total', v_o.total, 'medio', v_o.pay_method));
end $$;


--
-- Name: confirm_transfer(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.confirm_transfer(p_order uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_r text;
begin
  select * into v_o from orders where id = p_order;
  if not found or v_o.pay_method <> 'transferencia' then raise exception 'No es una compra por transferencia.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede confirmar transferencias.' using errcode = '42501'; end if;
  v_r := confirm_mp_payment(p_order, 'TR-' || v_o.short_code, 'approved', v_o.total, 'ARS');
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'transferencia.confirmada', 'orders', p_order::text, jsonb_build_object('resultado', v_r, 'total', v_o.total));
  return v_r;
end $$;


--
-- Name: coupon_preview(uuid, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.coupon_preview(p_event uuid, p_code text, p_subtotal integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare c coupons;
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión.' using errcode = '28000'; end if;
  select * into c from coupons where event_id = p_event and lower(code) = lower(btrim(coalesce(p_code, ''))) and active
     and uses + (select count(*) from orders oc where oc.event_id = p_event and oc.status = 'pendiente' and oc.reserved_until > now() and lower(oc.coupon_code) = lower(coupons.code)) < max_uses;
  if not found then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'code', c.code,
    'discount', case when c.kind = 'porcentaje' then (greatest(p_subtotal, 0) * least(c.value, 100)) / 100 else least(c.value, greatest(p_subtotal, 0)) end);
end $$;


--
-- Name: create_benefit(uuid, text, text, integer, uuid, integer, integer, uuid, integer, text, text, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_benefit(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid DEFAULT NULL::uuid, p_quantity integer DEFAULT 1, p_amount integer DEFAULT NULL::integer, p_product uuid DEFAULT NULL::uuid, p_pct integer DEFAULT NULL::integer, p_category text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_claim_until timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS text[]
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_id uuid; v_tokens text[] := '{}'; v_t text; i int;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede crear beneficios.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_title, ''))) < 3 then raise exception 'Poné un nombre (ej. Sorteo historia 25/10).' using errcode = '22023'; end if;
  if p_links is null or p_links < 1 or p_links > 200 then raise exception 'Entre 1 y 200 links.' using errcode = '22023'; end if;
  if p_kind = 'entrada' and not exists (select 1 from ticket_types where id = p_ticket_type and event_id = p_event) then
    raise exception 'Elegí qué entrada se regala.' using errcode = '22023'; end if;
  if p_kind = 'saldo' and coalesce(p_amount, 0) <= 0 then raise exception 'Poné el monto de saldo.' using errcode = '22023'; end if;
  if p_kind = 'producto' and not exists (select 1 from bar_products where id = p_product and event_id = p_event) then
    raise exception 'Elegí el producto de la carta.' using errcode = '22023'; end if;
  if p_kind = 'descuento' and coalesce(p_pct, 0) = 0 and coalesce(p_amount, 0) = 0 then
    raise exception 'Poné el %% o el monto de descuento.' using errcode = '22023'; end if;
  insert into benefits (event_id, title, kind, ticket_type_id, quantity, amount, product_id, pct, category, note, claim_until)
  values (p_event, btrim(p_title), p_kind, p_ticket_type, greatest(coalesce(p_quantity, 1), 1), p_amount, p_product, p_pct,
          nullif(p_category, ''), nullif(p_note, ''), p_claim_until)
  returning id into v_id;
  for i in 1 .. p_links loop
    insert into benefit_links (benefit_id, event_id) values (v_id, p_event) returning token into v_t;
    v_tokens := v_tokens || v_t;
  end loop;
  perform private.audit(p_event, 'beneficio.crear', 'benefit', v_id::text, jsonb_build_object('links', p_links, 'tipo', p_kind));
  return v_tokens;
end $$;


--
-- Name: create_benefit_v2(uuid, text, text, integer, uuid, integer, integer, uuid, integer, text, text, timestamp with time zone, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_benefit_v2(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid DEFAULT NULL::uuid, p_quantity integer DEFAULT 1, p_amount integer DEFAULT NULL::integer, p_product uuid DEFAULT NULL::uuid, p_pct integer DEFAULT NULL::integer, p_category text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_claim_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_batch uuid DEFAULT NULL::uuid) RETURNS text[]
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_tokens text[]; v_id uuid;
begin
  if p_batch is not null and (p_kind <> 'entrada' or not exists (select 1 from batches where id = p_batch and ticket_type_id = p_ticket_type)) then
    raise exception 'Esa tanda no es de la entrada elegida.' using errcode = '22023'; end if;
  v_tokens := public.create_benefit(p_event, p_title, p_kind, p_links, p_ticket_type, p_quantity, p_amount, p_product, p_pct, p_category, p_note, p_claim_until);
  if p_batch is not null then
    select benefit_id into v_id from benefit_links where token = v_tokens[1];
    update benefits set batch_id = p_batch where id = v_id;
  end if;
  return v_tokens;
end $$;


--
-- Name: create_order(uuid, jsonb, jsonb, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_order(p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text DEFAULT NULL::text, p_coupon text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select public.create_order_for(auth.uid(), p_event, p_items, p_buyer, p_promoter_code, p_coupon);
$$;


--
-- Name: create_order_for(uuid, uuid, jsonb, jsonb, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_order_for(p_user uuid, p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text DEFAULT NULL::text, p_coupon text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  v_order uuid := gen_random_uuid();
  v_uid uuid := p_user;
  v_owner boolean;
  v_ev events;
  v_line record; v_type ticket_types; v_batch batches;
  v_sub int := 0; v_fees int := 0; v_disc int := 0; v_all_free boolean := true; v_need int; v_take int;
  v_promoter uuid; v_coupon coupons;
  v_name text := btrim(coalesce(p_buyer->>'name', ''));
  v_dni text := regexp_replace(coalesce(p_buyer->>'dni', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_buyer->>'email', '')));
  v_vibe text := nullif(p_buyer->>'vibe', '');
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión para comprar.' using errcode = '28000'; end if;
  if length(v_name) < 3 then raise exception 'Escribí tu nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if v_vibe is not null and v_vibe not in ('cornudo', 'infiel') then v_vibe := null; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Elegí al menos una entrada.' using errcode = '22023'; end if;

  select * into v_ev from events where id = p_event for update;
  if found and (v_ev.status = 'finalizado' or (not v_ev.is_sandbox and private.event_end(v_ev.starts_at, v_ev.ends_at) <= clock_timestamp())) then
    raise exception 'La fecha ya terminó.' using errcode = '22023';
  end if;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  -- El rol sale de la base y del usuario verificado por crear-pago, no del navegador.
  select exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.role = 'owner' and r.active) into v_owner;
  -- El owner puede probar la compra aunque la venta no esté abierta.
  if not v_owner and v_ev.status::text <> 'en_venta' and not (v_ev.status::text in ('borrador', 'pausada') and exists (
       select 1 from event_roles r where r.event_id = p_event and r.user_id = v_uid and r.active and r.role not in ('cliente', 'invitado'))) then
    raise exception 'La venta no está abierta.' using errcode = '22023';
  end if;
  if not v_owner and exists (select 1 from blacklist where event_id = p_event and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No podemos procesar esta compra. Escribinos si creés que es un error.' using errcode = '42501';
  end if;
  if not v_owner and (select count(*) from orders where event_id = p_event and buyer_id = v_uid and status = 'pendiente') >= 3 then
    raise exception 'Ya tenés compras sin terminar. Pagalas o esperá a que se liberen.' using errcode = '22023';
  end if;

  select p.user_id into v_promoter from promoters p
   where p.event_id = p_event and p_promoter_code is not null and btrim(p_promoter_code) <> ''
     and (lower(p.slug) = lower(btrim(p_promoter_code)) or lower(p.code) = lower(btrim(p_promoter_code)))
     and exists (select 1 from event_roles r where r.user_id = p.user_id and r.event_id = p_event and r.active and r.role in ('rrpp', 'organizador')) for share of p;
  if nullif(btrim(p_promoter_code), '') is not null and v_promoter is null and nullif(p_buyer->>'sales_link_token', '') is null then
    raise exception 'Este código de pública no está disponible. Podés continuar sin código.' using errcode='MC101';
  end if;
  if v_promoter is not null and not (select p.can_sell from promoters p where p.user_id=v_promoter and p.event_id=p_event) then
    raise exception 'Este código de pública tiene las ventas deshabilitadas. Podés continuar sin código.' using errcode='MC101';
  end if;

  insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, promoter_id, channel, status,
                      subtotal, fees, total, reserved_until, created_by, short_code, vibe)
  values (v_order, p_event, v_uid, v_name, v_dni, v_email, v_promoter, 'online', 'pendiente',
          0, 0, 0, now() + make_interval(mins => coalesce((v_ev.settings->>'reservation_minutes')::int, 15)), v_uid,
          private.new_short_code(), v_vibe);

  for v_line in
    select (x->>'ticket_type_id')::uuid as type_id, sum((x->>'quantity')::numeric) as qty
      from jsonb_array_elements(p_items) x group by 1
  loop
    if v_line.qty is null or v_line.qty <> trunc(v_line.qty) or v_line.qty < 1 then raise exception 'Cantidad inválida.' using errcode = '22023'; end if;
    select * into v_type from ticket_types where id = v_line.type_id and event_id = p_event and sellable and archived_at is null and (active or exists(
    select 1 from sales_links sl where sl.token::text=p_buyer->>'sales_link_token' and sl.event_id=p_event and sl.order_id is null and sl.expires_at>now()
      and exists(select 1 from jsonb_array_elements(sl.items) z where (z->>'ticketTypeId')::uuid=v_line.type_id)
  ));
    if not found then raise exception 'Tipo de entrada inválido.' using errcode = '22023'; end if;
    perform 1 from public.ticket_types where id = v_type.id for share;
    if not v_owner and v_line.qty > v_type.max_per_order then raise exception 'Podés comprar hasta % de %.', v_type.max_per_order, v_type.name using errcode = '22023'; end if;
    if not v_owner and nullif(p_buyer->>'sales_link_token', '') is null and coalesce((
         select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
          where i.ticket_type_id = v_type.id and o.status in ('pendiente', 'pagada')
            and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + v_line.qty > v_type.max_per_order then
      raise exception 'El máximo por persona de % es %, y ya tenés %.', v_type.name, v_type.max_per_order, coalesce((
         select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
          where i.ticket_type_id = v_type.id and o.status in ('pendiente', 'pagada')
            and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) using errcode = '22023';
    end if;

    -- Se toma de la tanda actual y, si no alcanza, se completa con las siguientes (las gratis no se mezclan).
    v_need := v_line.qty::int;
    for v_batch in select * from batches
       where ticket_type_id = v_type.id and sold + reserved < quota
         and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now())
       order by sort_order for update
    loop
      exit when v_need = 0;
      if v_batch.free then
        -- Tanda gratis: tope por persona (DNI y cuenta), contando compras pendientes y pagadas.
        if not v_owner and (v_need > least(v_type.max_per_order, coalesce(v_batch.max_per_dni, v_type.max_per_order)) or coalesce((
             select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
              where i.batch_id = v_batch.id and o.status in ('pendiente', 'pagada')
                and (o.buyer_dni = v_dni or o.buyer_id = v_uid)), 0) + v_need > least(v_type.max_per_order, coalesce(v_batch.max_per_dni, v_type.max_per_order))) then
          raise exception 'El QR gratis es uno por persona y ya tenés el tuyo.' using errcode = '22023';
        end if;
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        if v_take < v_need then raise exception 'Quedan % QR gratis.', v_take using errcode = '22023'; end if;
      else
        v_take := least(v_need, v_batch.quota - v_batch.sold - v_batch.reserved);
        v_all_free := false;
      end if;
      update batches set reserved = reserved + v_take where id = v_batch.id;
      insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee)
      values (v_order, v_batch.id, v_type.id, v_take,
              case when v_batch.free then 0 else v_batch.price end, case when v_batch.free then 0 else v_batch.service_fee end);
      if not v_batch.free then
        v_sub  := v_sub  + v_batch.price * v_take;
        v_fees := v_fees + v_batch.service_fee * v_take;
      end if;
      v_need := v_need - v_take;
      exit when v_batch.free;
    end loop;
    if v_need = v_line.qty then raise exception '% está agotada.', v_type.name using errcode = '22023'; end if;
    if v_need > 0 then raise exception 'Quedan % de %.', v_line.qty - v_need, v_type.name using errcode = '22023'; end if;
  end loop;

  if p_coupon is not null and btrim(p_coupon) <> '' then
    select * into v_coupon from coupons where event_id = p_event and lower(code) = lower(btrim(p_coupon)) and active and uses + (select count(*) from orders oc where oc.event_id = p_event and oc.status = 'pendiente' and oc.reserved_until > now() and lower(oc.coupon_code) = lower(coupons.code)) < max_uses for update;
    if not found then raise exception 'El cupón no es válido o ya se usó.' using errcode = '22023'; end if;
    v_disc := case when v_coupon.kind = 'porcentaje' then (v_sub * least(v_coupon.value, 100)) / 100 else least(v_coupon.value, v_sub) end;
    update orders set coupon_code = v_coupon.code where id = v_order;
  end if;

  update orders set subtotal = v_sub - v_disc, fees = v_fees, total = v_sub - v_disc + v_fees,
                    pay_method = case when v_all_free then 'gratis' else pay_method end
   where id = v_order;
  if (select total from orders where id = v_order) <= 0 and not v_all_free then raise exception 'El total tiene que ser mayor a 0.' using errcode = '22023'; end if;
  return v_order;
end $_$;


--
-- Name: create_sales_link(uuid, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_uid uuid := auth.uid(); v_t ticket_types; v_b batches; v_i jsonb; v_q int; v_deposit int;
  v_total int := 0; v_now int := 0; v_items jsonb := '[]'; v_token uuid; v_seen uuid[] := '{}';
begin
  if v_uid is null or not (
    private.is_owner(p_event)
    or (p_promoter = v_uid and (private.has_role(p_event,'rrpp') or private.has_role(p_event,'organizador')))
    or (private.has_role(p_event,'organizador') and exists(select 1 from event_roles where event_id=p_event and user_id=p_promoter and parent_id=v_uid and role='rrpp' and active))
  ) then raise exception 'No podés crear links para esta pública.' using errcode='42501'; end if;
  perform 1 from promoters p where p.user_id=p_promoter and p.event_id=p_event and p.can_sell for share;
  if not found then raise exception 'Esta publica tiene las ventas deshabilitadas' using errcode='42501'; end if;
  if not exists(select 1 from promoters p join event_roles r on r.event_id=p.event_id and r.user_id=p.user_id
    where p.event_id=p_event and p.user_id=p_promoter and r.active and r.role in ('rrpp','organizador')) then
    raise exception 'La pública no tiene un código activo.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Elegí entre 1 y 20 productos.'; end if;
  for v_i in select value from jsonb_array_elements(p_items) loop
    select * into v_t from ticket_types where id=(v_i->>'ticketTypeId')::uuid and event_id=p_event and archived_at is null and sellable;
    if not found then raise exception 'Producto no disponible.'; end if;
    if v_t.id=any(v_seen) then raise exception 'Producto repetido.'; end if;
    v_seen := array_append(v_seen,v_t.id);
    v_q := (v_i->>'quantity')::int;
    if v_q is null or v_q < 1 or v_q > least(100,v_t.max_per_order) then raise exception 'Cantidad inválida.'; end if;
    select * into v_b from batches where ticket_type_id=v_t.id and quota-sold-reserved >= v_q
      and (opens_at is null or opens_at<=now()) and (closes_at is null or closes_at>now()) order by sort_order limit 1;
    if not found or v_b.free then raise exception 'La seña requiere un producto con precio y cupo disponible.'; end if;
    v_deposit := coalesce((v_i->>'deposit')::int,v_b.price+v_b.service_fee);
    if v_deposit < v_b.price+v_b.service_fee and (v_t.kind not in ('mesa','vip') or not v_t.allow_deposit) then raise exception '% se paga completo: no admite seña.', v_t.name; end if;
    if v_deposit <= v_b.service_fee or v_deposit > v_b.price+v_b.service_fee then raise exception 'La seña debe superar el cargo de servicio y no exceder el precio.'; end if;
    v_total := v_total+(v_b.price+v_b.service_fee)*v_q;
    v_now := v_now+v_deposit*v_q;
    v_items := v_items || jsonb_build_array(jsonb_build_object('ticketTypeId',v_t.id,'quantity',v_q,'name',v_t.name,'fullAmount',(v_b.price+v_b.service_fee)*v_q));
  end loop;
  insert into sales_links(event_id,promoter_id,created_by,items,full_total,pay_now)
    values(p_event,p_promoter,v_uid,v_items,v_total,v_now) returning token into v_token;
  perform private.audit(p_event,'seña.link','sales_link',v_token::text,jsonb_build_object('total',v_total,'ahora',v_now));
  return v_token;
end $$;


--
-- Name: create_sales_link_order_for(uuid, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_sales_link_order_for(p_user uuid, p_token uuid, p_buyer jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_l sales_links; v_id uuid; v_full int; v_items jsonb; v_slug text;
begin
  select * into v_l from sales_links where token=p_token for update;
  if not found or v_l.expires_at<=now() then raise exception 'Este link venció.'; end if;
  if v_l.order_id is not null then raise exception 'Este link ya tiene una compra. Revisá Mis entradas o pedí uno nuevo.'; end if;
  if v_l.pay_now < v_l.full_total and exists (select 1 from jsonb_array_elements(v_l.items) x join ticket_types t on t.id = (x->>'ticketTypeId')::uuid where not t.allow_deposit) then
    raise exception 'Este link era con seña y ahora la mesa se paga completa. Pedí un link nuevo.';
  end if;
  perform 1 from promoters p where p.event_id=v_l.event_id and p.user_id=v_l.promoter_id and p.can_sell for share;
  if not found then raise exception 'Esta publica tiene las ventas deshabilitadas' using errcode='42501'; end if;
  select slug into v_slug from promoters where event_id=v_l.event_id and user_id=v_l.promoter_id;
  select jsonb_agg(jsonb_build_object('ticket_type_id',x->>'ticketTypeId','quantity',(x->>'quantity')::int)) into v_items from jsonb_array_elements(v_l.items) x;
  v_id := create_order_for(p_user,v_l.event_id,v_items,p_buyer || jsonb_build_object('sales_link_token',v_l.token),v_slug,null);
  select total into v_full from orders where id=v_id for update;
  if v_full<>v_l.full_total then raise exception 'Cambió el precio. Pedí un nuevo link antes de pagar.'; end if;
  update orders set contract_total=v_full, subtotal=v_l.pay_now-fees,total=v_l.pay_now, balance_due_at=case when v_full>v_l.pay_now then private.deposit_due_at(v_l.event_id) end where id=v_id;
  update sales_links set order_id=v_id where token=p_token;
  return v_id;
end $$;


--
-- Name: create_ticket_type_with_batch(uuid, text, public.ticket_kind, text, integer, integer, integer, text, integer, integer, integer, boolean, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_type uuid;
begin
  if nullif(btrim(p_name), '') is null or nullif(btrim(p_batch_name), '') is null then
    raise exception using errcode = '23514', message = 'name must not be blank';
  end if;

  insert into public.ticket_types (
    event_id, name, kind, description, people_per_unit, bar_credit, max_per_order
  ) values (
    p_event, btrim(p_name), p_kind, coalesce(p_description, ''),
    p_people_per_unit, p_bar_credit, p_max_per_order
  ) returning id into v_type;

  insert into public.batches (
    ticket_type_id, name, price, quota, service_fee, free, max_per_dni
  ) values (
    v_type, btrim(p_batch_name), p_price, p_quota, p_service_fee,
    coalesce(p_free, false), p_max_per_dni
  );

  return v_type;
end $$;


--
-- Name: create_ticket_type_with_batch(uuid, text, public.ticket_kind, text, integer, integer, integer, text, integer, integer, integer, boolean, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer, p_batch_description text DEFAULT ''::text) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_type uuid;
begin
  if nullif(btrim(p_name), '') is null or nullif(btrim(p_batch_name), '') is null then
    raise exception using errcode = '23514', message = 'name must not be blank';
  end if;
  insert into public.ticket_types (event_id, name, kind, description, people_per_unit, bar_credit, max_per_order)
  values (p_event, btrim(p_name), p_kind, coalesce(p_description, ''), p_people_per_unit, p_bar_credit, p_max_per_order)
  returning id into v_type;
  insert into public.batches (ticket_type_id, name, description, price, quota, service_fee, free, max_per_dni)
  values (v_type, btrim(p_batch_name), coalesce(p_batch_description, ''), p_price, p_quota, p_service_fee, coalesce(p_free, false), p_max_per_dni);
  return v_type;
end $$;


--
-- Name: data_version(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.data_version(p_event uuid) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'extensions'
    AS $$
  select case when exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role not in ('cliente', 'invitado'))
  then concat_ws(':',
    (select coalesce(max(id), 0) from audit_log where event_id = p_event),
    (select count(*) from orders where event_id = p_event),
    (select coalesce(max(paid_at)::text, '-') from orders where event_id = p_event),
    (select count(*) from checkins where event_id = p_event),
    (select count(*) from cash_ledger where event_id = p_event),
    (select count(*) from guest_list where event_id = p_event),
    (select count(*) from bar_sales where event_id = p_event))
  end;
$$;


--
-- Name: door_admit(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.door_admit(p_ticket uuid, p_gate text, p_device text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb;
begin
  if private.other_party(p_ticket) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta');
  else
    v := private.door_admit_core(p_ticket, p_gate, p_device);
  end if;
  perform private.log_scan('puerta', 'manual', p_ticket, v, p_gate, p_device);
  return v;
end $$;


--
-- Name: door_guests(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.door_guests(p_event uuid) RETURNS TABLE(guest_id uuid, name text, dni text, kind public.guest_kind, valid_until text, promoter_name text, checked_in_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select g.id, g.name, g.dni, g.kind, g.valid_until, p.name, g.checked_in_at
    from guest_list g left join profiles p on p.id = g.promoter_id
   where g.event_id = p_event and g.removed_at is null and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;


--
-- Name: door_list(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.door_list(p_event uuid) RETURNS TABLE(ticket_id uuid, holder_name text, holder_dni text, type_name text, status public.ticket_status, blocked boolean, verify_key text, used_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select t.id, t.holder_name, t.holder_dni, tt.name, t.status,
         exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni),
         private.qr_key(s.secret), t.used_at
    from tickets t
    join ticket_secrets s on s.ticket_id = t.id
    join ticket_types tt on tt.id = t.ticket_type_id
   where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;


--
-- Name: door_list_v2(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.door_list_v2(p_event uuid) RETURNS TABLE(ticket_id uuid, pass_id uuid, holder_name text, holder_dni text, type_name text, status public.ticket_status, blocked boolean, verify_key text, used_at timestamp with time zone, vip boolean, deadline timestamp with time zone, balance_due integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select t.id,coalesce(t.pass_id,t.id),t.holder_name,t.holder_dni,tt.name,t.status,
    exists(select 1 from blacklist bl where bl.event_id=t.event_id and bl.dni=t.holder_dni),
    private.qr_key(s.secret),t.used_at,tt.vip,private.night_deadline(e.starts_at,bt.entry_until),
    greatest(0,coalesce(o.contract_total,o.total)-o.total-o.balance_paid)
  from tickets t
  join ticket_secrets s on s.ticket_id=t.id
  join ticket_types tt on tt.id=t.ticket_type_id
  join batches bt on bt.id=t.batch_id
  join events e on e.id=t.event_id
  join orders o on o.id=t.order_id
  where t.event_id=p_event and (private.has_role(p_event,'puerta') or private.is_owner(p_event));
$$;


--
-- Name: door_offline_list(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.door_offline_list(p_event uuid) RETURNS TABLE(ticket_id uuid, holder_name text, holder_dni text, status public.ticket_status, secret_hash text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select t.id, t.holder_name, t.holder_dni, t.status, encode(extensions.digest(s.secret, 'sha256'), 'hex')
    from tickets t join ticket_secrets s on s.ticket_id = t.id
   where t.event_id = p_event and (private.has_role(p_event, 'puerta') or private.is_owner(p_event));
$$;


--
-- Name: FUNCTION door_offline_list(p_event uuid); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.door_offline_list(p_event uuid) IS 'Lista para la puerta sin señal. secret_hash = clave de verificación K = sha256(secreto): con ella se verifica la firma del QR en el celular.';


--
-- Name: door_sync(jsonb, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.door_sync(p_items jsonb, p_gate text, p_device text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb; v_item jsonb; v_id uuid; v_at timestamptz; v_conf jsonb; v_keep jsonb := '[]'; v_other jsonb := '[]';
begin
  -- Los ingresos de otra fiesta se rechazan; el resto sigue como siempre.
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    begin v_id := (v_item->>'ticket_id')::uuid; exception when others then v_id := null; end;
    if v_id is not null and private.other_party(v_id) then v_other := v_other || jsonb_build_array(jsonb_build_object('ticket_id', v_id, 'reason', 'otra_fiesta'));
    else v_keep := v_keep || jsonb_build_array(v_item); end if;
  end loop;
  v := private.door_sync_core(v_keep, p_gate, p_device);
  if jsonb_array_length(v_other) > 0 then v := v || jsonb_build_object('conflicts', coalesce(v->'conflicts', '[]') || v_other); end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    begin v_id := (v_item->>'ticket_id')::uuid; v_at := (v_item->>'at')::timestamptz; exception when others then continue; end;
    -- Un reintento del mismo lote no se anota dos veces.
    continue when exists (select 1 from qr_scans where ticket_id = v_id and action = 'sin_senal' and at = v_at);
    select c into v_conf from jsonb_array_elements(coalesce(v->'conflicts', '[]')) c where c->>'ticket_id' = v_id::text limit 1;
    perform private.log_scan('puerta', 'sin_senal', v_id,
      case when v_conf is null then '{"ok":true}'::jsonb else jsonb_build_object('ok', false, 'reason', v_conf->>'reason', 'name', v_conf->>'name') end,
      p_gate, p_device, v_at);
    v_conf := null;
  end loop;
  return v;
end $$;


--
-- Name: event_sale_offer(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.event_sale_offer(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  with event as (
    select e.* from public.events e
    where e.id = p_event and not e.is_sandbox
      and e.status in ('en_venta', 'pausada', 'agotado')
      and (e.settings->>'web_hidden') is distinct from 'true'
      and coalesce(private.public_wait_until(e.settings) <= now(), true)
  ), occupancy as (
    select coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit), 0) as total,
      coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit) filter (where t.sector = 'vip'), 0) as vip,
      coalesce(sum((b.sold + b.reserved)::bigint * t.people_per_unit) filter (where t.sector = 'comun'), 0) as common
    from event e join public.ticket_types t on t.event_id = e.id join public.batches b on b.ticket_type_id = t.id
  ), rows as (
    select t.id as type_id, b.id as batch_id, b.price, b.service_fee, b.free,
      case when b.id is null or e.status <> 'en_venta' or now() >= private.event_end(e.starts_at, e.ends_at) then 0
      else greatest(0, least(t.max_per_order, b.quota - b.sold - b.reserved,
        floor((e.capacity - o.total) / greatest(1, t.people_per_unit)),
        floor((coalesce(nullif(e.settings->'sector_capacity'->>t.sector, '')::numeric, e.capacity)
          - case when t.sector = 'vip' then o.vip else o.common end) / greatest(1, t.people_per_unit)),
        case when b.free then coalesce(b.max_per_dni, 1) else t.max_per_order end)) end as max_units,
      case when now() >= private.event_end(e.starts_at, e.ends_at) then 'finalizada'
        when e.status = 'pausada' then 'pausada'
        when e.status = 'agotado' or t.sold_outside then 'agotada'
        when b.id is null then 'sin_tanda' end as reason
    from event e cross join occupancy o join public.ticket_types t on t.event_id = e.id
    left join lateral (
      select * from public.batches b
      where b.ticket_type_id = t.id and not t.sold_outside
        and b.quota > b.sold + b.reserved
        and (b.opens_at is null or b.opens_at <= now())
        and (b.closes_at is null or b.closes_at > now())
      order by b.sort_order, b.id limit 1
    ) b on true
    where t.active and t.sellable and t.archived_at is null
  )
  select case when not exists (select 1 from event) then null
    else coalesce((select jsonb_agg(jsonb_build_object(
      'typeId', type_id, 'batchId', batch_id, 'maxUnits', max_units,
      'price', case when free then 0 else price end,
      'fee', case when free then 0 else service_fee end,
      'reason', coalesce(reason, case when max_units = 0 then 'sin_cupo' end)
    ) order by type_id) from rows), '[]'::jsonb)
  end
$$;


--
-- Name: expire_reservations(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.expire_reservations() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o record; v_i order_items; n int:=0;
begin
  for v_o in select id from orders where status='pendiente' and reserved_until<now()
    and not(pay_method='transferencia' and transfer_reported_at is not null and transfer_reported_at > now() - interval '48 hours') for update skip locked loop
    perform confirm_payment(v_o.id,null,false); n:=n+1;
  end loop;
  for v_o in select id,event_id from orders where status='pagada' and contract_total>total+balance_paid
    and balance_due_at<now() and not exists(select 1 from tickets where order_id=orders.id and status='usada')
    for update skip locked loop
    for v_i in select * from order_items where order_id=v_o.id loop
      update batches set sold=greatest(0,sold-v_i.quantity) where id=v_i.batch_id;
    end loop;
    update tickets set status='anulada' where order_id=v_o.id and status='valida';
    update orders set status='expirada' where id=v_o.id;
    perform private.audit(v_o.event_id,'seña.vencida','orders',v_o.id::text,jsonb_build_object('seña_no_reintegrada',true));
    n:=n+1;
  end loop;
  update event_roles r set active = false
   where r.active and r.role in ('puerta','barra')
     and exists (select 1 from events e where e.id = r.event_id and e.status = 'finalizado')
     and exists (select 1 from audit_log a where a.event_id = r.event_id and a.action = 'evento.finalizado' and a.at < now() - interval '12 hours');
  update events set status='en_venta',settings=settings-'sale_opens_at'
    where status::text in ('borrador','pausada') and (settings->>'sale_opens_at')::timestamptz<=now();
  return n;
end $$;


--
-- Name: guest_admit(uuid, text, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_admit(p_guest uuid, p_gate text, p_at timestamp with time zone DEFAULT now()) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_g guest_list; v_hhmm text;
begin
  select * into v_g from guest_list where id = p_guest and removed_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_existe'); end if;
  if not private.has_role(v_g.event_id, 'puerta') and not private.is_owner(v_g.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_g.checked_in_at is not null then return jsonb_build_object('ok', false, 'reason', 'usada', 'name', v_g.name, 'used_at', v_g.checked_in_at); end if;
  if exists (select 1 from blacklist where event_id = v_g.event_id and regexp_replace(dni, '[^0-9]', '', 'g') = v_g.dni) then
    return jsonb_build_object('ok', false, 'reason', 'blacklist', 'name', v_g.name);
  end if;
  -- Horario de la lista (la noche cruza la medianoche: después de las 12 del mediodía es "antes").
  v_hhmm := to_char(p_at at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI');
  if v_g.valid_until is not null and v_hhmm < '12:00' and v_hhmm > v_g.valid_until then
    return jsonb_build_object('ok', false, 'reason', 'fuera_de_horario', 'name', v_g.name, 'valid_until', v_g.valid_until);
  end if;
  update guest_list set checked_in_at = p_at where id = p_guest;
  return jsonb_build_object('ok', true, 'name', v_g.name, 'dni', v_g.dni, 'kind', v_g.kind, 'discount_pct', v_g.discount_pct);
end $$;


--
-- Name: guest_buyers(uuid, text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_buyers(p_event uuid, p_q text DEFAULT ''::text, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_scopes text[]; v_det text[];
  v_name boolean; v_dni boolean; v_mail boolean; v_tel boolean;
  v_q text := lower(btrim(coalesce(p_q, '')));
  v_like text;
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  select a.scopes, coalesce(a.details, '{}') into v_scopes, v_det from private.guest_access_of(p_event) a;
  if auth.uid() is null or v_scopes is null or not ('compradores' = any(v_scopes)) then
    raise exception 'No tenés acceso a los compradores de esta fecha.' using errcode = '42501';
  end if;
  v_name := 'comp_nombre' = any(v_det); v_dni := 'comp_dni' = any(v_det);
  v_mail := 'comp_mail' = any(v_det); v_tel := 'comp_tel' = any(v_det);
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  with o as (
    select o.id, o.short_code, o.buyer_name, o.buyer_dni, o.buyer_email, pr.phone, coalesce(o.paid_at, o.created_at) as at
      from orders o left join profiles pr on pr.id = o.buyer_id
     where o.event_id = p_event and o.status = 'pagada'
       and (v_q = '' or lower(coalesce(o.short_code, '')) like v_like
            or (v_name and lower(o.buyer_name) like v_like)
            or (v_dni and o.buyer_dni like v_like)
            or (v_mail and lower(o.buyer_email) like v_like)
            or (v_tel and coalesce(pr.phone, '') like v_like))
  ), page as (select * from o order by at desc, id limit v_limit offset v_offset)
  select jsonb_build_object(
    'total', (select count(*) from o),
    'fields', to_jsonb(array(select f from unnest(array['name', 'dni', 'email', 'phone']) with ordinality a(f, i)
                              where (f = 'name' and v_name) or (f = 'dni' and v_dni) or (f = 'email' and v_mail) or (f = 'phone' and v_tel)
                              order by i)),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'code', p.short_code, 'at', p.at,
        'entradas', (select coalesce(sum(i.quantity), 0) from order_items i where i.order_id = p.id),
        'tipos', (select coalesce(string_agg(distinct t.name, ', '), '') from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = p.id))
        || case when v_name then jsonb_build_object('name', p.buyer_name) else '{}'::jsonb end
        || case when v_dni then jsonb_build_object('dni', p.buyer_dni) else '{}'::jsonb end
        || case when v_mail then jsonb_build_object('email', p.buyer_email) else '{}'::jsonb end
        || case when v_tel then jsonb_build_object('phone', p.phone) else '{}'::jsonb end
      order by p.at desc, p.id) from page p), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;


--
-- Name: guest_view(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_view(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_scopes text[]; v_det text[];
  v_plata boolean; v_out jsonb; v_block jsonb;
  v_none constant jsonb := '{}'::jsonb;
begin
  select a.scopes, a.details into v_scopes, v_det from private.guest_access_of(p_event) a;
  if auth.uid() is null or v_scopes is null then
    raise exception 'No tenés acceso a esta fecha.' using errcode = '42501';
  end if;
  select jsonb_build_object('event', jsonb_build_object('id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'venue', e.venue,
           'status', e.status, 'capacity', e.capacity), 'scopes', to_jsonb(v_scopes), 'details', to_jsonb(v_det))
    into v_out from events e where e.id = p_event;

  if 'ventas' = any(v_scopes) then
    v_plata := 'ventas_plata' = any(v_det);
    with paid as (
      select o.*, coalesce(o.paid_at, o.created_at) as at,
             (select coalesce(sum(i.quantity * t.people_per_unit), 0) from order_items i join ticket_types t on t.id = i.ticket_type_id
               where i.order_id = o.id) as people
        from orders o where o.event_id = p_event and o.status = 'pagada'
    ), items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(i.quantity * t.people_per_unit) as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    ), outside as (select coalesce(sum(amount), 0) as amount from outside_sales where event_id = p_event)
    select jsonb_build_object(
      'compras', (select count(*) from paid),
      'vendidas', (select count(*) from tickets where event_id = p_event and status <> 'anulada'),
      'cupo', (select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
                where t.event_id = p_event and t.archived_at is null),
      'ultima', (select max(at) from paid),
      'por_dia', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'cantidad', c) || case when v_plata then jsonb_build_object('monto', m) else v_none end order by b)
          from (select private.bucket_of(at, 'dia') b, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'cantidad', qty, 'personas', people)
                                             || case when v_plata then jsonb_build_object('monto', amount) else v_none end
          order by case when v_plata then amount end desc, qty desc, name) from items), '[]'::jsonb),
      'por_publica', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'cantidad', c, 'personas', pp)
                                                || case when v_plata then jsonb_build_object('monto', m) else v_none end
          order by case when v_plata then m end desc, c desc, n)
          from (select coalesce(pr.name, case when p.promoter_id is null then 'Directo (sin pública)' else 'Pública' end) n,
                       sum(p.total) m, count(*) c, sum(p.people) pp
                  from paid p left join profiles pr on pr.id = p.promoter_id group by 1) s), '[]'::jsonb)
    ) || case when v_plata then jsonb_build_object(
      'recaudado', coalesce((select sum(total + coalesce(balance_paid, 0)) from paid), 0) + (select amount from outside),
      'por_fuera', (select amount from outside),
      'devuelto', coalesce((select sum(total) from orders where event_id = p_event and status = 'reembolsada'), 0)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('ventas', v_block);
  end if;

  if 'ingreso' = any(v_scopes) then
    with door as (
      select s.*,
        case when not s.ok or s.action in ('grupo', 'consulta') then 0
             when s.action = 'grupo_ingreso' then coalesce(s.admitted, 1) else 1 end as people
        from qr_scans s where s.event_id = p_event and s.place = 'puerta'
    ), tk as (
      select count(*) filter (where k.status in ('valida', 'usada')) as sold,
             count(*) filter (where k.status = 'usada' or (k.status = 'valida' and k.used_at is not null)) as inside
        from tickets k where k.event_id = p_event
    )
    select jsonb_build_object(
      'vendidas', (select sold from tk),
      'adentro', (select inside from tk),
      'capacidad', (select capacity from events where id = p_event),
      'entraron', (select coalesce(sum(people), 0) from door),
      'ultimos_15', (select coalesce(sum(people), 0) from door where at >= now() - interval '15 minutes'),
      'primera', (select min(at) from door where people > 0),
      'ultima', (select max(at) from door where people > 0)
    ) || case when 'ingreso_hora' = any(v_det) then jsonb_build_object(
      'por_hora', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e)
                                             || case when 'ingreso_puertas' = any(v_det) then jsonb_build_object('rechazos', r) else v_none end order by b)
          from (select private.bucket_of(at, 'hora') b, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb)
    ) else v_none end
      || case when 'ingreso_puertas' = any(v_det) then jsonb_build_object(
      'rechazos', (select count(*) from door where not ok),
      'lecturas', (select count(*) from door),
      'sin_senal', (select count(*) from door where action = 'sin_senal'),
      'por_puesto', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'entraron', e, 'rechazos', r) order by e desc, n)
          from (select coalesce(gate, 'Puerta') n, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('ingreso', v_block);
  end if;

  if 'barra' = any(v_scopes) then
    v_plata := 'barra_plata' = any(v_det);
    with s as (select * from bar_sales where event_id = p_event and voided_at is null)
    select jsonb_build_object(
      'ventas', (select count(*) from s),
      'anuladas', (select count(*) from bar_sales where event_id = p_event and voided_at is not null)
    ) || case when v_plata then jsonb_build_object('total', coalesce((select sum(total) from s), 0)) else v_none end
      -- guest_access_of ya saca barra_pagos si no está barra_plata.
      || case when 'barra_pagos' = any(v_det) then jsonb_build_object(
      'efectivo', coalesce((select sum(paid_extra) from s where extra_method = 'efectivo'), 0),
      'transferencia', coalesce((select sum(paid_extra) from s where extra_method = 'qr_mp'), 0),
      'saldo', coalesce((select sum(from_wallet) from s), 0),
      'beneficios', coalesce((select sum(discount) from s), 0)
    ) else v_none end
      || case when 'barra_productos' = any(v_det) then jsonb_build_object(
      'por_producto', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'cantidad', qty)
                                                 || case when v_plata then jsonb_build_object('monto', amount) else v_none end
          order by qty desc, name) from (
          select p.name, sum((i->>'quantity')::int) qty, sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, p.price)) amount
            from s, jsonb_array_elements(s.items) i join bar_products p on p.id = (i->>'product_id')::uuid
           group by i->>'product_id', p.name) q), '[]'::jsonb)
    ) else v_none end
      || case when 'barra_detalle' = any(v_det) then jsonb_build_object(
      'por_barra', coalesce((select jsonb_agg(jsonb_build_object('nombre', station, 'cantidad', c)
                                              || case when v_plata then jsonb_build_object('monto', m) else v_none end
          order by case when v_plata then m end desc, c desc, station)
          from (select coalesce(station, 'Barra') station, sum(total) m, count(*) c from s group by 1) x), '[]'::jsonb),
      'por_hora', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'cantidad', c)
                                             || case when v_plata then jsonb_build_object('monto', m) else v_none end order by b)
          from (select private.bucket_of(at, 'hora') b, sum(total) m, count(*) c from s group by 1) x), '[]'::jsonb)
    ) else v_none end into v_block;
    v_out := v_out || jsonb_build_object('barra', v_block);
  end if;

  return v_out;
end $$;


--
-- Name: mail_claim(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_claim(p_limit integer DEFAULT 10) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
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


--
-- Name: mail_done(uuid, uuid, boolean, text, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_done(p_id uuid, p_lease uuid, p_ok boolean, p_error text DEFAULT NULL::text, p_provider_id text DEFAULT NULL::text, p_retry_minutes integer DEFAULT NULL::integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  update mail_outbox set status=case when p_ok then 'enviado' when p_retry_minutes is null or attempts>=24 then 'error' else 'pendiente' end,
    sent_at=case when p_ok then now() end,provider_id=coalesce(p_provider_id,provider_id),
    last_error=case when p_ok then null else left(p_error,500) end,lease=null,
    next_try_at=now()+make_interval(mins=>greatest(1,least(coalesce(p_retry_minutes,1),1440)))
  where id=p_id and lease=p_lease and status='enviando';
end $$;


--
-- Name: mail_prepare(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_prepare(p_id uuid, p_lease uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare r mail_outbox; v_passes jsonb; v_name text; v_ev events; v_o orders; v_extra jsonb := '{}'::jsonb; v_skip text;
  v_reg regret_requests; v_inv event_invitations; v_rem event_reminders; v_kind text;
begin
  select * into r from mail_outbox where id = p_id and lease = p_lease and status = 'enviando' and next_try_at > now() for update;
  if not found then return null; end if;
  v_kind := r.kind;
  select * into v_ev from events where id = r.event_id;
  if r.order_id is not null then select * into v_o from orders where id = r.order_id; end if;

  if r.kind = 'prueba' and r.dedupe like 'recordatorio:%' then
    select * into v_rem from event_reminders where id = r.ref_id;
    if v_rem.id is null or v_rem.completed_at is not null or v_rem.cancelled_at is not null or v_ev.status = 'finalizado' then
      v_skip := 'El recordatorio ya no está activo.';
    else
      select p.name into v_name from profiles p where lower(p.email) = r.to_email limit 1;
      v_kind := 'recordatorio';
      v_extra := jsonb_build_object('reminder', jsonb_build_object('title', v_rem.title, 'detail', v_rem.detail, 'remind_at', v_rem.remind_at));
    end if;
  elsif r.kind = 'compra' then
    select o.buyer_name, (select jsonb_agg(private.mail_pass(l.id) order by l.id) from tickets l
      where l.order_id = o.id and l.id = coalesce(l.pass_id, l.id) and l.status = 'valida' and lower(btrim(l.holder_email)) = r.to_email)
      into v_name, v_passes from orders o where o.id = r.order_id and o.status = 'pagada';
    if v_passes is null then v_skip := 'Las entradas cambiaron de titular o ya no son válidas.'; end if;
    if r.kind = 'compra' and v_o.id is not null then
      v_extra := jsonb_build_object('order', jsonb_build_object('code', v_o.short_code, 'subtotal', v_o.subtotal, 'fees', v_o.fees, 'coupon', v_o.coupon_code,
        'total', coalesce(v_o.contract_total, v_o.total), 'paid', v_o.total + coalesce(v_o.balance_paid, 0),
        'balance', greatest(coalesce(v_o.contract_total, v_o.total) - v_o.total - coalesce(v_o.balance_paid, 0), 0),
        'balance_due_at', v_o.balance_due_at, 'pay_method', v_o.pay_method,
        'stage', case when r.dedupe like 'sena:%' then 'sena' when coalesce(v_o.balance_paid, 0) > 0 then 'saldo' else 'completa' end,
        'items', (select string_agg(i.quantity || '× ' || tt.name, ', ' order by tt.sort_order) from order_items i join ticket_types tt on tt.id = i.ticket_type_id where i.order_id = v_o.id)));
    end if;
  elsif r.kind in ('recibida', 'reenvio') then
    select l.holder_name, jsonb_build_array(private.mail_pass(l.id)) into v_name, v_passes from tickets l
      where l.id = r.pass_id and l.id = coalesce(l.pass_id, l.id) and l.status = 'valida' and lower(btrim(l.holder_email)) = r.to_email
      and (r.kind <> 'recibida' or r.dedupe = 'recibida:' || private.qr_static(l.id));
    if v_passes is null then v_skip := 'Las entradas cambiaron de titular o ya no son válidas.'; end if;
  elsif r.kind = 'transferencia' then
    if v_o.id is null or v_o.status <> 'pendiente' or v_o.pay_method <> 'transferencia' then v_skip := 'La compra ya no espera la transferencia.';
    else
      v_name := v_o.buyer_name;
      v_extra := jsonb_build_object('order', jsonb_build_object('id', v_o.id, 'code', v_o.short_code, 'total', v_o.total, 'reserved_until', v_o.reserved_until,
        'items', (select string_agg(i.quantity || '× ' || tt.name, ', ' order by tt.sort_order) from order_items i join ticket_types tt on tt.id = i.ticket_type_id where i.order_id = v_o.id),
        'alias', v_ev.settings->>'transfer_alias', 'holder', v_ev.settings->>'transfer_holder', 'bank', v_ev.settings->>'transfer_bank', 'cbu', v_ev.settings->>'transfer_cbu'));
    end if;
  elsif r.kind in ('vencida', 'devolucion') then
    if v_o.id is null or (r.kind = 'vencida' and v_o.status <> 'expirada') or (r.kind = 'devolucion' and v_o.status <> 'reembolsada') then
      v_skip := 'La compra cambió de estado.';
    else
      v_name := v_o.buyer_name;
      v_extra := jsonb_build_object('order', jsonb_build_object('code', v_o.short_code, 'total', v_o.total,
        'items', (select string_agg(i.quantity || '× ' || tt.name, ', ' order by tt.sort_order) from order_items i join ticket_types tt on tt.id = i.ticket_type_id where i.order_id = v_o.id)));
    end if;
  elsif r.kind in ('arrepentimiento', 'arrepentimiento_resuelto') then
    select * into v_reg from regret_requests where id = r.ref_id;
    if v_reg.id is null then v_skip := 'El pedido ya no existe.';
    else
      v_name := v_reg.name;
      v_extra := jsonb_build_object('regret', jsonb_build_object('code', v_reg.code, 'status', v_reg.status, 'note', v_reg.note, 'in_term', v_reg.in_term, 'order', v_reg.order_ref));
    end if;
  elsif r.kind = 'equipo' then
    select * into v_inv from event_invitations where id = r.ref_id;
    if v_inv.id is null or v_inv.revoked_at is not null then
      v_skip := 'La invitación se canceló.';
    else
      v_name := nullif(v_inv.name, '');
      v_extra := jsonb_build_object('invite', jsonb_build_object('role', v_inv.role::text,
        'has_account', exists (select 1 from profiles p where lower(p.email) = r.to_email)));
    end if;
  else
    select p.name into v_name from profiles p where lower(p.email) = r.to_email limit 1;
  end if;

  if v_skip is not null or (v_passes is not null and exists (select 1 from jsonb_array_elements(v_passes) x where x->>'token' is null)) then
    update mail_outbox set status = 'omitido', last_error = coalesce(v_skip, 'Las entradas cambiaron de titular o ya no son válidas.'), lease = null where id = r.id;
    return null;
  end if;
  return jsonb_build_object('id', r.id, 'kind', v_kind, 'to', r.to_email, 'name', v_name, 'passes', coalesce(v_passes, '[]'::jsonb),
    'event', jsonb_build_object('name', v_ev.name, 'starts_at', v_ev.starts_at, 'venue', v_ev.venue, 'address', v_ev.address, 'doors_open', v_ev.doors_open)) || v_extra;
end $$;


--
-- Name: mail_report(boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_report(p_configured boolean, p_error text DEFAULT NULL::text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  update private.mail_state set configured=p_configured,checked_at=now(),last_error=left(p_error,500) where id=1
$$;


--
-- Name: mail_set_reply_to(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_set_reply_to(p_event uuid, p_email text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede hacer esto.' using errcode = '42501'; end if;
  if v is not null and v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  update private.mail_state set reply_to = v where id = 1;
  return v;
end $_$;


--
-- Name: mail_status(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_status(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede ver esto.' using errcode = '42501'; end if;
  return (select jsonb_build_object('configured', configured, 'checked_at', checked_at, 'last_error', last_error, 'reply_to', reply_to,
    'sent', (select count(*) from mail_outbox where event_id = p_event and status = 'enviado'),
    'pending', (select count(*) from mail_outbox where event_id = p_event and status in ('pendiente', 'enviando')),
    'failed', (select count(*) from mail_outbox where event_id = p_event and status = 'error'),
    'last_sent_at', (select max(sent_at) from mail_outbox where event_id = p_event),
    'last_failure', (select jsonb_build_object('to', to_email, 'error', last_error, 'at', created_at) from mail_outbox
      where event_id = p_event and status = 'error' order by created_at desc limit 1)) from private.mail_state where id = 1);
end $$;


--
-- Name: mail_test(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_test(p_event uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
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


--
-- Name: mail_worker_authorize(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_worker_authorize(p_token text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare parts text[]; v_now bigint:=floor(extract(epoch from now())); v_epoch bigint; v_key text;
begin
  if p_token is null or p_token !~ '^MCMAIL\.[0-9]{10}\.[0-9a-f]{32}\.[0-9a-f]{64}$' then return false; end if;
  parts:=string_to_array(p_token,'.'); v_epoch:=parts[2]::bigint;
  if v_epoch<v_now-60 or v_epoch>v_now+5 then return false; end if;
  select worker_token into v_key from private.mail_state where id=1;
  return parts[4]=encode(extensions.hmac(parts[1]||'.'||parts[2]||'.'||parts[3],v_key,'sha256'),'hex');
end $_$;


--
-- Name: mail_worker_config(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mail_worker_config() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select jsonb_build_object('enabled', enabled, 'sender', sender, 'siteUrl', site_url, 'replyTo', reply_to) from private.mail_state where id = 1
$$;


--
-- Name: mark_order_refunded(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_order_refunded(p_order uuid, p_actor uuid, p_payment_id text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_i order_items;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then return 'orden_inexistente'; end if;
  if v_o.status = 'pagada' and p_payment_id = v_o.mp_payment_id then
    if private.order_has_consumed_value(p_order) then
      raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
    end if;
    update orders set status = 'reembolsada' where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
    delete from order_refund_reservations where order_id = p_order and payment_id = p_payment_id;
  end if;
  update payment_attempts set status = 'refunded', refunded_at = coalesce(refunded_at, now()), updated_at = now()
   where provider = 'mercadopago' and provider_payment_id = p_payment_id and order_id = p_order;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  select v_o.event_id, p_actor, 'pago.devuelto', 'orders', p_order::text,
         jsonb_build_object('mp_payment_id', p_payment_id, 'total', v_o.total, 'comprador', v_o.buyer_name)
   where not exists (
     select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
       and a.action = 'pago.devuelto' and a.detail->>'mp_payment_id' = p_payment_id
   );
  return 'devuelto';
end $$;


--
-- Name: my_bootstrap(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.my_bootstrap(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'extensions'
    AS $$
  select jsonb_build_object(
    'event', (select to_jsonb(e) from events e where e.id = p_event),
    'ticket_types', coalesce((select jsonb_agg(to_jsonb(t) order by t.sort_order) from ticket_types t where t.event_id = p_event), '[]'),
    'batches', (select coalesce(jsonb_agg(b || jsonb_build_object('quota',(b->>'available_units')::integer,'sold',0,'reserved',0)),'[]'::jsonb) from jsonb_array_elements(public.catalog_batches(p_event)) b),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('items',
                 coalesce((select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id), '[]')) order by o.created_at)
               from orders o where o.event_id = p_event and o.buyer_id = (select auth.uid())
                 and (o.channel = 'online' or lower(o.buyer_email) = (select lower(email) from profiles where id = (select auth.uid())))), '[]'),
    'tickets', coalesce((select jsonb_agg(to_jsonb(k)) from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid())), '[]'),
    'wallets', coalesce((select jsonb_agg(to_jsonb(w)) from wallets w where w.id in (
                 select k.wallet_id from tickets k where k.event_id = p_event and k.owner_id = (select auth.uid()) and k.wallet_id is not null)), '[]'),
    'secrets', coalesce((select jsonb_object_agg(s.ticket_id, s.secret) from my_ticket_secrets() s), '{}'),
    'roles', coalesce((select jsonb_agg(r.role) from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active), '[]')
  );
$$;


--
-- Name: my_events(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.my_events() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(jsonb_agg(x order by x->>'starts_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'venue', e.venue, 'status', e.status,
      'cover', e.settings->>'cover', 'capacity', e.capacity,
      'bar', coalesce((e.settings->>'bar_enabled')::boolean, true), 'door', coalesce((e.settings->>'door_enabled')::boolean, true),
      'web', not coalesce((e.settings->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((e.settings->>'show_remaining')::boolean, false),
      'roles', (select jsonb_agg(distinct r.role) from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active),
      'sold', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end,
      'quota', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(b.quota * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
           where t.event_id = e.id and t.archived_at is null) end,
      'revenue', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select coalesce(sum(o.total + coalesce(o.balance_paid, 0)), 0) from orders o where o.event_id = e.id and o.status = 'pagada') end,
      'inside', case when private.is_owner(e.id) or private.has_role(e.id, 'organizador') then (
          select count(*) from tickets t where t.event_id = e.id and t.used_at is not null) end,
      'deletable', d.owner and d.block is null,
      'delete_block', case when d.owner then d.block end
    ) x
    from events e
    cross join lateral (select private.is_owner(e.id) as owner) o
    cross join lateral (select o.owner, case when o.owner then private.event_delete_block(e.id) end as block) d
   where not e.is_sandbox
     and exists (select 1 from event_roles r where r.event_id = e.id and r.user_id = auth.uid() and r.active and r.role <> 'cliente')
  ) s
$$;


--
-- Name: my_purchase_events(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.my_purchase_events() RETURNS TABLE(id uuid, name text, venue text, starts_at timestamp with time zone, ends_at timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select e.id, e.name, e.venue, e.starts_at, e.ends_at
  from public.events e
  join (
    select event_id from public.orders where buyer_id = (select auth.uid())
    union
    select event_id from public.tickets where owner_id = (select auth.uid()) and status <> 'anulada'
  ) owned on owned.event_id = e.id
  where not e.is_sandbox
  order by e.starts_at desc, e.id
$$;


--
-- Name: my_ticket_secrets(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.my_ticket_secrets() RETURNS TABLE(ticket_id uuid, secret text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select s.ticket_id, private.qr_key(s.secret) from ticket_secrets s join tickets t on t.id = s.ticket_id
   where t.owner_id = auth.uid() and t.status = 'valida';
$$;


--
-- Name: order_mail_history(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.order_mail_history(p_order uuid) RETURNS TABLE(kind text, to_email text, status text, attempts integer, last_error text, created_at timestamp with time zone, sent_at timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_event uuid;
begin
  select o.event_id into v_event from public.orders o where o.id = p_order;
  if v_event is null or auth.uid() is null or not private.is_owner(v_event) then
    raise exception 'Solo owner puede ver los mails' using errcode = '42501';
  end if;
  return query select m.kind, m.to_email, m.status, m.attempts, m.last_error, m.created_at, m.sent_at
    from public.mail_outbox m where m.order_id = p_order order by m.created_at desc limit 50;
end $$;


--
-- Name: outside_sales_list(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.outside_sales_list(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede ver los cobros por fuera.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc) from outside_sales s where s.event_id=p_event),'[]'::jsonb);
end $$;


--
-- Name: owner_account_deletable(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_account_deletable(p_user uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v jsonb;
begin
  if auth.uid() is null then raise exception 'Tu sesión venció. Volvé a ingresar.' using errcode = '42501'; end if;
  if p_user is distinct from auth.uid() and not private.is_real_owner(auth.uid()) then
    raise exception 'Solo un dueño puede borrar cuentas.' using errcode = '42501';
  end if;
  v := private.account_delete_blockers(p_user);
  return jsonb_build_object('deletable', jsonb_array_length(v) = 0, 'reasons', v);
end $$;


--
-- Name: owner_cancel_invitation(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_cancel_invitation(p_invitation uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v event_invitations;
begin
  select * into v from event_invitations where id = p_invitation for update;
  if not found then raise exception 'Esa invitación ya no existe.' using errcode = 'P0002'; end if;
  if auth.uid() is null or not private.is_owner(v.event_id) then
    raise exception 'Solo un dueño puede cancelar invitaciones.' using errcode = '42501';
  end if;
  if v.accepted_at is not null then
    raise exception 'Esa persona ya entró con la invitación: para sacarla, usá "Quitar acceso" o "Quitar del equipo".' using errcode = '22023';
  end if;
  delete from event_invitations where id = p_invitation;
  perform private.audit(v.event_id, 'invitacion.cancelada', 'event_invitations', v.id::text, jsonb_build_object('rol', v.role));
end $$;


--
-- Name: owner_close_event(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_close_event(p_event uuid, p_confirmation text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_event events; v_roles int := 0; v_invites int := 0; v_reminders int := 0;
begin
  select * into v_event from events where id = p_event for update;
  if v_event.id is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede finalizar el evento.' using errcode = '42501'; end if;
  if p_confirmation is distinct from 'FINALIZAR ' || v_event.name then raise exception 'La confirmación no coincide.' using errcode = '22023'; end if;
  if v_event.status <> 'finalizado' then
    update events set status = 'finalizado' where id = p_event;
    update event_roles set active = false where event_id = p_event and active and role in ('organizador','rrpp');
    get diagnostics v_roles = row_count;
    update event_invitations set revoked_at = now() where event_id = p_event and accepted_at is null and revoked_at is null;
    get diagnostics v_invites = row_count;
    update event_reminders set cancelled_at = now() where event_id = p_event and completed_at is null and cancelled_at is null;
    get diagnostics v_reminders = row_count;
    perform private.audit(p_event, 'evento.finalizado', 'events', p_event::text,
      jsonb_build_object('accesos_retirados', v_roles, 'invitaciones_retiradas', v_invites, 'recordatorios_cancelados', v_reminders));
  end if;
  return jsonb_build_object('accesses_revoked', v_roles, 'invitations_revoked', v_invites, 'reminders_cancelled', v_reminders);
end $$;


--
-- Name: owner_create_event(uuid, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb DEFAULT '{}'::jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  v_src events; v_ev uuid := gen_random_uuid(); t ticket_types; b batches; p bar_products; v_new uuid;
  m_type jsonb := '{}'; m_batch jsonb := '{}'; m_prod jsonb := '{}';
  v_name text := nullif(btrim(p_data->>'name'), '');
  v_starts timestamptz;
  v_cover text := nullif(btrim(p_data->>'cover'), '');
  c_types boolean := coalesce((p_copy->>'entradas')::boolean, true);
  c_bar boolean := coalesce((p_copy->>'barra')::boolean, true);
  c_team boolean := coalesce((p_copy->>'equipo')::boolean, true);
  c_rules boolean := coalesce((p_copy->>'comisiones')::boolean, true);
  c_block boolean := coalesce((p_copy->>'bloqueados')::boolean, true);
  -- ¿Manejamos barra y puerta en esta fecha? (si el lugar maneja la barra, no se copia la carta)
  c_bar_on boolean := coalesce((p_data->>'bar_enabled')::boolean, true);
  c_door_on boolean := coalesce((p_data->>'door_enabled')::boolean, true);
begin
  if auth.uid() is null or not private.is_owner(p_from) then raise exception 'Solo un dueño puede crear una fecha.' using errcode = '42501'; end if;
  select * into v_src from events where id = p_from;
  if v_src.is_sandbox then raise exception 'Creala desde una fecha real, no desde la prueba.' using errcode = '22023'; end if;
  begin v_starts := (p_data->>'starts_at')::timestamptz; exception when others then v_starts := null; end;
  if v_starts is null then raise exception 'Falta el día y la hora.' using errcode = '22023'; end if;
  if v_starts < now() then raise exception 'La fecha ya pasó.' using errcode = '22023'; end if;
  if v_cover is not null and v_cover !~ '^https://' then raise exception 'La imagen de portada no es válida.' using errcode = '22023'; end if;
  -- Lo que se copia a la fecha nueva no se reparte a las otras fechas (el equipo compartido ya está en ellas, y la
  -- fecha de origen puede estar desactualizada si ya terminó).
  perform set_config('mc.copiando_fecha', '1', true);

  insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings)
  values (v_ev, coalesce(v_name, v_src.name), v_starts,
          coalesce(nullif(btrim(p_data->>'venue'), ''), v_src.venue),
          coalesce(nullif(btrim(p_data->>'address'), ''), v_src.address),
          coalesce(nullif(p_data->>'capacity', '')::int, v_src.capacity),
          coalesce(nullif(btrim(p_data->>'doors_open'), ''), v_src.doors_open),
          coalesce(nullif(p_data->>'min_age', '')::int, v_src.min_age),
          'borrador',
          (coalesce(v_src.settings, '{}'::jsonb) - 'site_gate_enabled' - 'site_gate_until' - 'sale_opens_at' - 'archived_types' - 'cover'
             - 'bar_enabled' - 'door_enabled' - 'venue_plan' - 'web_hidden')
            || case when v_cover is null then '{}'::jsonb else jsonb_build_object('cover', v_cover) end
            || jsonb_build_object('bar_enabled', c_bar_on, 'door_enabled', c_door_on));

  -- Dueños siempre (el que crea, y los demás dueños de la fecha de origen).
  insert into event_roles (user_id, event_id, role, active)
    select distinct r.user_id, v_ev, 'owner'::app_role, true from event_roles r where r.event_id = p_from and r.role = 'owner' and r.active
  on conflict (user_id, event_id, role) do nothing;
  insert into event_roles (user_id, event_id, role, active) values (auth.uid(), v_ev, 'owner', true)
  on conflict (user_id, event_id, role) do update set active = true;

  if c_types then
    for t in select * from ticket_types where event_id = p_from and archived_at is null order by sort_order loop
      v_new := gen_random_uuid(); m_type := m_type || jsonb_build_object(t.id, v_new);
      insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false))).*;
      for b in select * from batches where ticket_type_id = t.id loop
        m_batch := m_batch || jsonb_build_object(b.id, gen_random_uuid());
        insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0,
          -- Las tandas con apertura o cierre programados se corren a la fecha nueva (mismo tiempo antes de la fiesta).
          'opens_at', b.opens_at + (v_starts - v_src.starts_at), 'closes_at', b.closes_at + (v_starts - v_src.starts_at)))).*;
      end loop;
    end loop;
  end if;

  if c_bar and c_bar_on then
    for p in select * from bar_products where event_id = p_from loop
      m_prod := m_prod || jsonb_build_object(p.id, gen_random_uuid());
      insert into bar_products select (jsonb_populate_record(null::bar_products, to_jsonb(p) || jsonb_build_object('id', m_prod->>p.id::text, 'event_id', v_ev))).*;
    end loop;
    insert into bar_product_costs (product_id, event_id, unit_cost)
      select (m_prod->>c.product_id::text)::uuid, v_ev, c.unit_cost from bar_product_costs c where c.event_id = p_from and m_prod ? c.product_id::text;
  end if;

  if c_team then
    insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
      select r.user_id, v_ev, r.role, r.parent_id, true, r.bar_lead from event_roles r
       where r.event_id = p_from and r.active and r.role not in ('cliente', 'invitado')
    on conflict (user_id, event_id, role) do nothing;
    insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
      select p2.user_id, v_ev, p2.code, p2.slug, p2.guest_quota, p2.cash_limit, p2.can_sell from promoters p2
       where p2.event_id = p_from
         and exists (select 1 from event_roles r where r.event_id = p_from and r.user_id = p2.user_id and r.active and r.role in ('rrpp', 'organizador', 'owner'))
    on conflict do nothing;
    -- El equipo vigente es el de las fechas abiertas: si después de la fecha de origen hubo altas, bajas o cambios de link,
    -- manda eso (la de origen puede haber terminado y quedado vieja).
    insert into event_roles (user_id, event_id, role, parent_id, active, bar_lead)
      select distinct on (r.user_id, r.role) r.user_id, v_ev, r.role, r.parent_id, r.active, r.bar_lead
        from event_roles r join events e on e.id = r.event_id
       where e.id in (select private.open_events()) and e.id <> v_ev and r.role not in ('cliente', 'invitado')
       order by r.user_id, r.role, e.starts_at
    on conflict (user_id, event_id, role) do update set parent_id = excluded.parent_id, active = excluded.active, bar_lead = excluded.bar_lead;
    insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
      select distinct on (p2.user_id) p2.user_id, v_ev, p2.code, p2.slug, p2.guest_quota, p2.cash_limit, p2.can_sell
        from promoters p2 join events e on e.id = p2.event_id
       where e.id in (select private.open_events()) and e.id <> v_ev
         and not exists (select 1 from promoters x where x.event_id = v_ev and x.user_id <> p2.user_id and (x.code = p2.code or x.slug = p2.slug))
       order by p2.user_id, e.starts_at
    on conflict (user_id, event_id) do update set code = excluded.code, slug = excluded.slug, guest_quota = excluded.guest_quota,
      cash_limit = excluded.cash_limit, can_sell = excluded.can_sell;
    -- Invitaciones que todavía no se aceptaron: siguen valiendo para la fecha nueva.
    insert into event_invitations (event_id, email, name, role, parent_id, created_by)
      select v_ev, i.email, i.name, i.role, i.parent_id, auth.uid() from event_invitations i
       where i.event_id = p_from and i.accepted_at is null and i.revoked_at is null and i.role <> 'invitado'
    on conflict (event_id, email, role) do nothing;
  end if;

  if c_rules then
    insert into commission_rules select (jsonb_populate_record(null::commission_rules, to_jsonb(r) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'ticket_type_id', m_type->>r.ticket_type_id::text, 'batch_id', m_batch->>r.batch_id::text))).*
      from commission_rules r where r.event_id = p_from and r.active
        and (r.ticket_type_id is null or m_type ? r.ticket_type_id::text) and (r.batch_id is null or m_batch ? r.batch_id::text)
        and (r.promoter_id is null or (c_team and exists (select 1 from promoters x where x.event_id = v_ev and x.user_id = r.promoter_id)));
    insert into promoter_goals select (jsonb_populate_record(null::promoter_goals, to_jsonb(g) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'reward_ticket_type_id', m_type->>g.reward_ticket_type_id::text))).*
      from promoter_goals g where g.event_id = p_from and g.active
        and (g.reward_ticket_type_id is null or m_type ? g.reward_ticket_type_id::text)
        and (g.promoter_id is null or (c_team and exists (select 1 from promoters x where x.event_id = v_ev and x.user_id = g.promoter_id)));
  end if;

  if c_block then
    insert into blacklist (event_id, dni, name, reason, at, "by")
      select v_ev, dni, name, reason, at, "by" from blacklist where event_id = p_from
    on conflict (event_id, dni) do nothing;
  end if;

  perform set_config('mc.copiando_fecha', '', true);
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_ev, auth.uid(), 'evento.creado', 'events', v_ev::text,
          jsonb_build_object('desde', p_from, 'copia', p_copy, 'nombre', coalesce(v_name, v_src.name), 'fecha', v_starts));
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_from, auth.uid(), 'evento.creado', 'events', v_ev::text, jsonb_build_object('fecha_nueva', v_ev, 'fecha', v_starts));
  
  update public.events set
    ends_at = nullif(p_data->>'ends_at', '')::timestamptz,
    settings = settings || jsonb_build_object(
      'web_hidden', coalesce((p_data->>'web_hidden')::boolean, false),
      'show_remaining', coalesce((p_data->>'show_remaining')::boolean, false)
    )
    where id = v_ev;
  return v_ev;

end $$;


--
-- Name: owner_delete_bar_product(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_delete_bar_product(p_product uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_p bar_products;
begin
  select * into v_p from bar_products where id = p_product for update;
  if auth.uid() is null or v_p.id is null or not private.is_owner(v_p.event_id) then
    raise exception 'Solo un dueño puede borrar un producto de la carta.' using errcode = '42501';
  end if;
  -- bar_sales.items es jsonb (sin FK): se busca el producto en cada venta, también las anuladas (son historial).
  if exists (select 1 from bar_sales s, jsonb_array_elements(case when jsonb_typeof(s.items) = 'array' then s.items else '[]'::jsonb end) i
              where i->>'product_id' = p_product::text) then
    raise exception 'Ya se vendió en la barra: no se puede borrar. Apagá "Disponible" para sacarlo de la carta.' using errcode = '22023';
  end if;
  if exists (select 1 from benefits where product_id = p_product) then
    raise exception 'Hay regalos de este producto en Beneficios: no se puede borrar. Apagá "Disponible" para sacarlo de la carta.' using errcode = '22023';
  end if;
  if exists (select 1 from bar_stock_counts where product_id = p_product) then
    raise exception 'Ya se contó en el inventario: no se puede borrar. Apagá "Disponible" para sacarlo de la carta.' using errcode = '22023';
  end if;
  delete from bar_product_costs where product_id = p_product;
  delete from bar_products where id = p_product;
  perform private.audit(v_p.event_id, 'barra.producto_borrado', 'bar_products', p_product::text,
    jsonb_build_object('nombre', v_p.name, 'categoria', v_p.category, 'precio', v_p.price));
end $$;


--
-- Name: owner_delete_batch(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_delete_batch(p_batch uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_b batches; v_t ticket_types;
begin
  select * into v_b from batches where id = p_batch for update;
  select * into v_t from ticket_types where id = v_b.ticket_type_id;
  if auth.uid() is null or v_b.id is null or not private.is_owner(v_t.event_id) then
    raise exception 'Solo un dueño puede borrar una tanda.' using errcode = '42501';
  end if;
  if v_b.sold > 0 or v_b.reserved > 0
     or exists (select 1 from order_items where batch_id = p_batch) or exists (select 1 from tickets where batch_id = p_batch) then
    raise exception 'Ya tiene ventas o reservas: no se puede borrar. Para cerrarla, poné el cupo igual a lo vendido.' using errcode = '22023';
  end if;
  if exists (select 1 from benefits where batch_id = p_batch) then
    raise exception 'Hay regalos que salen de esta tanda en Beneficios: no se puede borrar.' using errcode = '22023';
  end if;
  if exists (select 1 from commission_rules where batch_id = p_batch) then
    raise exception 'Tiene una comisión propia en Públicas: no se puede borrar.' using errcode = '22023';
  end if;
  delete from batches where id = p_batch;
  perform private.audit(v_t.event_id, 'tanda.borrar', 'batches', p_batch::text,
    jsonb_build_object('nombre', v_b.name, 'entrada', v_t.name, 'precio', v_b.price, 'cupo', v_b.quota));
end $$;


--
-- Name: owner_delete_benefit(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_delete_benefit(p_benefit uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_b benefits; n bigint; v_links int;
begin
  select * into v_b from benefits where id = p_benefit for update;
  if auth.uid() is null or v_b.id is null or not private.is_owner(v_b.event_id) then
    raise exception 'Solo un dueño puede borrar un beneficio.' using errcode = '42501';
  end if;
  perform 1 from benefit_links where benefit_id = p_benefit for update;
  select count(*) into n from benefit_links
   where benefit_id = p_benefit and (claimed_by is not null or claimed_at is not null or redeemed_at is not null or used_at is not null or order_id is not null);
  if n > 0 then
    raise exception 'Ya reclamaron % %: no se puede borrar. Anulá los links libres para que nadie más lo reclame.',
      n, case when n = 1 then 'link' else 'links' end using errcode = '22023';
  end if;
  if exists (select 1 from bar_sales where perk_link in (select id from benefit_links where benefit_id = p_benefit)) then
    raise exception 'Ya se usó en la barra: no se puede borrar.' using errcode = '22023';
  end if;
  if exists (select 1 from promoter_payouts where benefit_id = p_benefit) then
    raise exception 'Es un pago a una pública en consumo: queda en el historial y no se puede borrar.' using errcode = '22023';
  end if;
  select count(*) into v_links from benefit_links where benefit_id = p_benefit;
  delete from benefit_links where benefit_id = p_benefit;
  delete from benefits where id = p_benefit;
  perform private.audit(v_b.event_id, 'beneficio.borrar', 'benefits', p_benefit::text,
    jsonb_build_object('nombre', v_b.title, 'tipo', v_b.kind, 'links', v_links));
end $$;


--
-- Name: owner_delete_event(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_delete_event(p_event uuid, p_confirm_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_ev events; v_block text; v_counts jsonb; s text := p_event::text;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede borrar una fecha.' using errcode = '42501';
  end if;
  -- Bloquea la fecha: una compra que empieza ahora espera y después falla (no puede colgarse de una fecha borrada).
  select * into v_ev from events where id = p_event for update;
  if private.norm_name(p_confirm_name) <> private.norm_name(v_ev.name) then
    raise exception 'El nombre no coincide: escribilo igual que la fecha (%).', v_ev.name using errcode = '22023';
  end if;
  v_block := private.event_delete_block(p_event);
  if v_block is not null then raise exception '%', v_block using errcode = '22023'; end if;

  v_counts := jsonb_build_object(
    'entradas', (select count(*) from ticket_types where event_id = p_event),
    'tandas', (select count(*) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'carta', (select count(*) from bar_products where event_id = p_event),
    'publicas', (select count(*) from promoters where event_id = p_event),
    'equipo', (select count(*) from event_roles where event_id = p_event),
    'invitaciones', (select count(*) from event_invitations where event_id = p_event),
    'cupones', (select count(*) from coupons where event_id = p_event),
    'beneficios', (select count(*) from benefits where event_id = p_event),
    'objetivos', (select count(*) from promoter_goals where event_id = p_event),
    'comisiones', (select count(*) from commission_rules where event_id = p_event),
    'lista', (select count(*) from guest_list where event_id = p_event),
    'bloqueados', (select count(*) from blacklist where event_id = p_event),
    'web', (select count(*) from web_content where scope = s) + (select count(*) from web_versions where scope = s));

  -- Hijos sin plata, en orden de dependencias. Lo que va por cascade (equipo, tipos→tandas, públicas, cupones,
  -- invitaciones, correos entrantes) se va solo con la fecha.
  delete from benefit_links where event_id = p_event;
  delete from benefits where event_id = p_event;
  delete from promoter_goals where event_id = p_event;
  delete from commission_rules where event_id = p_event;
  delete from guest_list where event_id = p_event;
  delete from bar_product_costs where event_id = p_event;
  delete from bar_products where event_id = p_event;
  delete from sales_links where event_id = p_event;
  delete from blacklist where event_id = p_event;
  delete from guest_access where event_id = p_event;
  delete from mail_outbox where event_id = p_event;
  delete from push_outbox where event_id = p_event;
  delete from event_reminders where event_id = p_event;
  delete from event_incidents where event_id = p_event;
  delete from recon_runs where event_id = p_event;
  delete from page_events where event_id = p_event;
  delete from sandbox_accounts where event_id = p_event;
  delete from web_content where scope = s;
  delete from web_versions where scope = s;
  delete from events where id = p_event;

  -- La fecha deja de existir: el registro queda sin fecha (event_id null) y con su id en entity_id.
  perform private.audit(null, 'evento.borrar', 'events', s, jsonb_build_object(
    'nombre', v_ev.name, 'fecha', v_ev.starts_at, 'lugar', v_ev.venue, 'estado', v_ev.status, 'borrado', v_counts));
  return v_counts;
end $$;


--
-- Name: owner_delete_goal(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_delete_goal(p_goal uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_g promoter_goals; n bigint;
begin
  select * into v_g from promoter_goals where id = p_goal for update;
  if auth.uid() is null or v_g.id is null or not private.is_owner(v_g.event_id) then
    raise exception 'Solo un dueño puede borrar un objetivo.' using errcode = '42501';
  end if;
  select count(*) into n from goal_awards where goal_id = p_goal;
  if n > 0 then
    raise exception 'Ya lo % % %: no se puede borrar. Pausalo para que no cuente más.',
      case when n = 1 then 'ganó' else 'ganaron' end, n, case when n = 1 then 'pública' else 'públicas' end using errcode = '22023';
  end if;
  delete from promoter_goals where id = p_goal;
  perform private.audit(v_g.event_id, 'objetivo.borrar', 'promoter_goals', p_goal::text,
    jsonb_build_object('entradas', v_g.min_count, 'premio', v_g.reward, 'publica', v_g.promoter_id, 'premio_entrada', v_g.reward_ticket_type_id));
end $$;


--
-- Name: owner_delete_ticket_type(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_delete_ticket_type(p_type uuid, p_confirm_name text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_t ticket_types; n bigint; v_batches int;
begin
  select * into v_t from ticket_types where id = p_type for update;
  if auth.uid() is null or v_t.id is null or not private.is_owner(v_t.event_id) then
    raise exception 'Solo un dueño puede borrar una entrada.' using errcode = '42501';
  end if;
  if private.norm_name(p_confirm_name) <> private.norm_name(v_t.name) then
    raise exception 'El nombre no coincide: escribilo igual que la entrada (%).', v_t.name using errcode = '22023';
  end if;
  perform 1 from batches where ticket_type_id = p_type for update;
  select count(*) into n from tickets where ticket_type_id = p_type;
  if n > 0 then raise exception 'Tiene % %: no se puede borrar. Archivala para sacarla de la venta.', n, case when n = 1 then 'entrada emitida' else 'entradas emitidas' end using errcode = '22023'; end if;
  select count(*) into n from order_items where ticket_type_id = p_type or batch_id in (select id from batches where ticket_type_id = p_type);
  if n > 0 or exists (select 1 from batches where ticket_type_id = p_type and (sold > 0 or reserved > 0)) then
    raise exception 'Ya tiene ventas o reservas: no se puede borrar. Archivala para sacarla de la venta.' using errcode = '22023';
  end if;
  if v_t.sold_outside or exists (select 1 from outside_sales where ticket_type_id = p_type) then
    raise exception 'Está vendida por fuera: no se puede borrar. Archivala para sacarla de la vista.' using errcode = '22023';
  end if;
  if exists (select 1 from benefits where ticket_type_id = p_type or batch_id in (select id from batches where ticket_type_id = p_type)) then
    raise exception 'Hay regalos de esta entrada en Beneficios: no se puede borrar. Archivala para sacarla de la venta.' using errcode = '22023';
  end if;
  if exists (select 1 from promoter_goals where reward_ticket_type_id = p_type) then
    raise exception 'Es el premio de un objetivo de públicas: no se puede borrar. Archivala para sacarla de la venta.' using errcode = '22023';
  end if;
  if exists (select 1 from commission_rules where ticket_type_id = p_type or batch_id in (select id from batches where ticket_type_id = p_type)) then
    raise exception 'Tiene una comisión propia en Públicas: no se puede borrar. Archivala para sacarla de la venta.' using errcode = '22023';
  end if;
  select count(*) into v_batches from batches where ticket_type_id = p_type;
  delete from ticket_types where id = p_type;   -- sus tandas se van por cascade
  perform private.audit(v_t.event_id, 'entrada.borrar', 'ticket_types', p_type::text,
    jsonb_build_object('nombre', v_t.name, 'tandas', v_batches));
end $$;


--
-- Name: owner_event_devices(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_event_devices(p_event uuid) RETURNS TABLE(device text, area text, station text, operator_name text, pending integer, seen_at timestamp with time zone, confirmed_at timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if (select auth.uid()) is null or not private.is_owner(p_event) then
    raise exception 'Sin permiso.' using errcode = '42501';
  end if;
  return query select d.device, d.area, d.station, coalesce(p.name, ''), d.pending, d.seen_at, d.confirmed_at
    from private.event_devices d left join public.profiles p on p.id = d.user_id
    where d.event_id = p_event order by d.area, d.station, d.seen_at desc;
end $$;


--
-- Name: owner_event_options(uuid, boolean, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_event_options(p_event uuid, p_web boolean DEFAULT NULL::boolean, p_show_remaining boolean DEFAULT NULL::boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v jsonb;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede cambiar esta fecha.' using errcode = '42501'; end if;
  select coalesce(settings, '{}'::jsonb) into v from events where id = p_event for update;
  if p_web is not null then v := case when p_web then v - 'web_hidden' else v || '{"web_hidden": true}'::jsonb end; end if;
  if p_show_remaining is not null then v := case when p_show_remaining then v || '{"show_remaining": true}'::jsonb else v - 'show_remaining' end; end if;
  update events set settings = v where id = p_event;
  perform private.audit(p_event, 'evento.opciones', 'event', p_event::text,
    jsonb_strip_nulls(jsonb_build_object('web', p_web, 'quedan', p_show_remaining)));
end $$;


--
-- Name: owner_guest_list(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_guest_list(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede ver los invitados.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', r.user_id, 'name', p.name, 'email', p.email, 'active', r.active,
             'scopes', to_jsonb(coalesce(g.scopes, '{}'::text[])), 'details', to_jsonb(coalesce(g.details, '{}'::text[])),
             'updated_at', g.updated_at)
           order by r.active desc, p.name)
      from event_roles r
      join profiles p on p.id = r.user_id
      left join guest_access g on g.event_id = r.event_id and g.user_id = r.user_id
     where r.event_id = p_event and r.role = 'invitado'), '[]'::jsonb);
end $$;


--
-- Name: owner_guest_set_access(uuid, uuid, text[], text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_guest_set_access(p_event uuid, p_user uuid, p_scopes text[], p_details text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_all_scopes constant text[] := array['ventas', 'ingreso', 'barra', 'compradores'];
  v_before guest_access%rowtype;
  v_scopes text[]; v_details text[];
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede cambiar lo que ve un invitado.' using errcode = '42501';
  end if;
  if not exists (select 1 from event_roles where event_id = p_event and user_id = p_user and role = 'invitado') then
    raise exception 'Esa persona no es invitada en esta fecha.' using errcode = '22023';
  end if;
  if p_scopes is null or not (p_scopes <@ v_all_scopes) or p_details is null or not (p_details <@ private.guest_details_all()) then
    raise exception 'Permiso desconocido.' using errcode = '22023';
  end if;
  -- Sin repetidos y siempre en el mismo orden.
  v_scopes := array(select s from unnest(v_all_scopes) with ordinality a(s, i) where s = any(p_scopes) order by i);
  v_details := array(select d from unnest(private.guest_details_all()) with ordinality a(d, i) where d = any(p_details) order by i);
  select * into v_before from guest_access where event_id = p_event and user_id = p_user for update;
  insert into guest_access (event_id, user_id, scopes, details, updated_at, updated_by)
  values (p_event, p_user, v_scopes, v_details, now(), auth.uid())
  on conflict (event_id, user_id) do update
    set scopes = excluded.scopes, details = excluded.details, updated_at = now(), updated_by = auth.uid();
  perform private.audit(p_event, 'invitado.permisos', 'guest_access', p_user::text, jsonb_build_object(
    'antes', jsonb_build_object('scopes', to_jsonb(coalesce(v_before.scopes, '{}'::text[])), 'details', to_jsonb(coalesce(v_before.details, '{}'::text[]))),
    'despues', jsonb_build_object('scopes', to_jsonb(v_scopes), 'details', to_jsonb(v_details))));
  return jsonb_build_object('scopes', to_jsonb(v_scopes), 'details', to_jsonb(v_details));
end $$;


--
-- Name: owner_guest_set_scopes(uuid, uuid, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_guest_set_scopes(p_event uuid, p_user uuid, p_scopes text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_details text[];
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede cambiar lo que ve un invitado.' using errcode = '42501';
  end if;
  select details into v_details from guest_access where event_id = p_event and user_id = p_user;
  return public.owner_guest_set_access(p_event, p_user, p_scopes, coalesce(v_details, '{}'))->'scopes';
end $$;


--
-- Name: owner_health(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_health(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
begin
  if not exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.role = 'owner' and r.active) then
    raise exception 'Solo un dueño puede ver las alarmas.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', key, 'titulo', title, 'detalle', body, 'url', url))
                     from private.health_problems() where event_id = p_event), '[]'::jsonb);
end $$;


--
-- Name: owner_inbound_mail_mark_read(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_inbound_mail_mark_read(p_event uuid, p_mail uuid, p_read boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede actualizar la bandeja.' using errcode = '42501'; end if;
  update public.inbound_emails
     set read_at = case when coalesce(p_read, true) then coalesce(read_at, now()) else null end
   where id = p_mail and event_id = p_event;
end $$;


--
-- Name: owner_incident_create(uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_incident_create(p_event uuid, p_title text, p_detail text DEFAULT ''::text, p_severity text DEFAULT 'media'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_id uuid; v_title text := btrim(coalesce(p_title, '')); v_detail text := btrim(coalesce(p_detail, ''));
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar incidentes.' using errcode = '42501'; end if;
  if length(v_title) < 3 or length(v_title) > 120 then raise exception 'El título debe tener entre 3 y 120 caracteres.' using errcode = '22023'; end if;
  if length(v_detail) > 1000 then raise exception 'El detalle es demasiado largo.' using errcode = '22023'; end if;
  if p_severity not in ('baja', 'media', 'alta') then raise exception 'Prioridad inválida.' using errcode = '22023'; end if;
  insert into event_incidents(event_id, title, detail, severity, created_by)
    values (p_event, v_title, v_detail, p_severity, auth.uid()) returning id into v_id;
  perform private.audit(p_event, 'incidente.creado', 'event_incidents', v_id::text,
    jsonb_build_object('titulo', v_title, 'prioridad', p_severity));
  return v_id;
end $$;


--
-- Name: owner_incident_resolve(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_incident_resolve(p_incident uuid, p_resolved boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_event uuid;
begin
  select event_id into v_event from event_incidents where id = p_incident for update;
  if v_event is null or not private.is_owner(v_event) then raise exception 'Solo un dueño puede resolver incidentes.' using errcode = '42501'; end if;
  update event_incidents set resolved_at = case when p_resolved then now() else null end,
    resolved_by = case when p_resolved then auth.uid() else null end where id = p_incident;
  perform private.audit(v_event, case when p_resolved then 'incidente.resuelto' else 'incidente.reabierto' end,
    'event_incidents', p_incident::text, '{}'::jsonb);
end $$;


--
-- Name: owner_operations(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_operations(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_result jsonb;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede ver la operación.' using errcode = '42501'; end if;
  with automatic as (
    select 'mail:' || m.id as id, 'correo'::text as kind,
      case when m.status = 'error' then 'Correo que no salió' else 'Correo demorado' end as title,
      concat(m.to_email, case when m.last_error is not null then ' · ' || m.last_error else '' end) as detail,
      case when m.status = 'error' then 'alta' else 'media' end as severity,
      m.created_at, '/panel/operacion'::text as href
      from mail_outbox m where m.event_id = p_event and
        (m.status = 'error' or (m.status in ('pendiente','enviando') and m.next_try_at < now() - interval '10 minutes'))
    union all
    select 'pago:' || p.provider_payment_id, 'pago', 'Pago para revisar',
      concat(o.buyer_name, ' · cobrado $', round(p.amount)::int, ' · compra $', o.total), 'alta',
      coalesce(p.approved_at, p.created_at), '/panel/compradores'
      from payment_attempts p join orders o on o.id = p.order_id
     where p.event_id = p_event and p.provider = 'mercadopago' and p.status = 'approved'
       and ((round(p.amount) <> o.total or o.mp_payment_id is distinct from p.provider_payment_id or o.status not in ('pagada','reembolsada')) and not (o.status = 'expirada' and o.mp_payment_id is not distinct from p.provider_payment_id and exists (select 1 from audit_log sv where sv.entity = 'orders' and sv.entity_id = p.order_id::text and sv.action = 'seña.vencida')))
    union all
    select 'entrada:' || o.id, 'pago', 'Compra pagada sin entrada',
      concat(o.buyer_name, ' · compra ', coalesce(o.short_code, left(o.id::text, 8))), 'alta',
      coalesce(o.paid_at, o.created_at), '/panel/compradores'
      from orders o where o.event_id = p_event and o.status = 'pagada'
       and not exists (select 1 from tickets t where t.order_id = o.id)
    union all
    select 'arrepentimiento:' || r.id, 'arrepentimiento', 'Pedido de arrepentimiento',
      concat(r.name, ' · ', r.code, case when not r.in_term then ' · fuera de plazo' else '' end),
      case when r.in_term then 'alta' else 'media' end, r.created_at, '/panel/compradores'
      from regret_requests r where r.event_id = p_event and r.status = 'pendiente'
    union all
    select 'transferencia:' || o.id, 'transferencia', 'Transferencia avisada',
      concat(o.buyer_name, ' · ', coalesce(o.short_code, left(o.id::text, 8)), ' · $', o.total), 'media',
      o.transfer_reported_at, '/panel/ventas'
      from orders o where o.event_id = p_event and o.status = 'pendiente' and o.pay_method = 'transferencia' and o.transfer_reported_at is not null
  ), manual as (
    select i.id::text as id, 'manual'::text as kind, i.title, i.detail, i.severity, i.created_at,
      null::text as href, true as manual, i.resolved_at
      from event_incidents i where i.event_id = p_event order by i.created_at desc limit 100
  ), incidents as (
    select id, kind, title, detail, severity, created_at, href, false as manual, null::timestamptz as resolved_at from automatic
    union all select id, kind, title, detail, severity, created_at, href, manual, resolved_at from manual
  )
  select jsonb_build_object(
    'event', jsonb_build_object('name', e.name, 'status', e.status, 'starts_at', e.starts_at),
    'incidents', coalesce((select jsonb_agg(to_jsonb(x) order by (x.resolved_at is null) desc,
      case x.severity when 'alta' then 1 when 'media' then 2 else 3 end, x.created_at desc) from incidents x), '[]'::jsonb),
    'reminders', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'detail', r.detail,
      'recipient_email', r.recipient_email, 'remind_at', r.remind_at, 'completed_at', r.completed_at,
      'cancelled_at', r.cancelled_at, 'queued_at', r.queued_at) order by (r.completed_at is null and r.cancelled_at is null) desc, r.remind_at)
      from event_reminders r where r.event_id = p_event), '[]'::jsonb),
    'active_non_owner_accesses', (select count(*) from event_roles r where r.event_id = p_event and r.active and r.role in ('organizador','rrpp','puerta','barra')),
    'pending_invitations', (select count(*) from event_invitations i where i.event_id = p_event and i.accepted_at is null and i.revoked_at is null)
  ) into v_result from events e where e.id = p_event;
  return v_result;
end $_$;


--
-- Name: owner_pay_promoter(uuid, uuid, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_pay_promoter(p_event uuid, p_promoter uuid, p_amount integer, p_note text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_owed int; v_id uuid;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar pagos.' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'El monto tiene que ser mayor a 0.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('rrpp:payout:' || p_event::text || ':' || p_promoter::text, 0));
  select coalesce((x->>'owed')::int, 0) into v_owed
    from jsonb_array_elements(public.promoter_board(p_event)->'rows') x where x->>'promoter_id' = p_promoter::text;
  if v_owed is null then raise exception 'Esa pública no figura en la liquidación.' using errcode = '22023'; end if;
  if p_amount > v_owed then raise exception 'Se le debe % y estás registrando %: no se puede pagar de más.', v_owed, p_amount using errcode = '22023'; end if;
  insert into public.promoter_payouts(event_id, promoter_id, amount, note) values (p_event, p_promoter, p_amount, nullif(btrim(coalesce(p_note, '')), '')) returning id into v_id;
  perform private.audit(p_event, 'liquidacion.pago', 'promoter_payouts', v_id::text, jsonb_build_object('pública', p_promoter, 'monto', p_amount, 'debía', v_owed));
  return v_id;
end $$;


--
-- Name: owner_pay_promoter_credit(uuid, uuid, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_pay_promoter_credit(p_event uuid, p_promoter uuid, p_amount integer, p_note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_owed int; v_id uuid; v_benefit uuid; v_link uuid; v_token text; v_name text;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede registrar pagos.' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'El monto tiene que ser mayor a 0.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('rrpp:payout:' || p_event::text || ':' || p_promoter::text, 0));
  select coalesce((x->>'owed')::int, 0) into v_owed
    from jsonb_array_elements(public.promoter_board(p_event)->'rows') x where x->>'promoter_id' = p_promoter::text;
  if v_owed is null then raise exception 'Esa pública no figura en la liquidación.' using errcode = '22023'; end if;
  if p_amount > v_owed then raise exception 'Se le debe % y estás registrando %: no se puede pagar de más.', v_owed, p_amount using errcode = '22023'; end if;
  select coalesce(nullif(btrim(name), ''), 'Pública') into v_name from profiles where id = p_promoter;

  insert into benefits (event_id, title, kind, quantity, amount, note)
  values (p_event, 'Pago en consumo · ' || coalesce(v_name, 'Pública'), 'saldo', 1, p_amount, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_benefit;
  insert into benefit_links (benefit_id, event_id, claimed_by, claimed_at)
  values (v_benefit, p_event, p_promoter, now()) returning id, token into v_link, v_token;

  insert into promoter_payouts (event_id, promoter_id, amount, note, method, benefit_id)
  values (p_event, p_promoter, p_amount, nullif(btrim(coalesce(p_note, '')), ''), 'consumo', v_benefit) returning id into v_id;
  perform private.audit(p_event, 'liquidacion.pago_consumo', 'promoter_payouts', v_id::text,
    jsonb_build_object('pública', p_promoter, 'monto', p_amount, 'debía', v_owed, 'beneficio', v_benefit));
  return jsonb_build_object('payout_id', v_id, 'benefit_id', v_benefit, 'link_id', v_link, 'token', v_token);
end $$;


--
-- Name: owner_reinvite_team_member(uuid, text, public.app_role, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_reinvite_team_member(p_event uuid, p_email text, p_role public.app_role, p_name text DEFAULT ''::text, p_parent uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare inv event_invitations; v_user uuid; v_applied integer;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede invitar al equipo.' using errcode='42501'; end if;
  if p_role='cliente' then raise exception 'Elegí un rol del equipo.' using errcode='22023'; end if;
  select * into inv from event_invitations where event_id=p_event and email=lower(btrim(p_email)) and role=p_role for update;
  if not found then raise exception 'Recargá la lista y volvé a invitar.' using errcode='22023'; end if;
  select id into v_user from profiles where lower(email)=inv.email;
  if exists(select 1 from event_roles where event_id=p_event and user_id=v_user and role=p_role and active) then
    raise exception 'Esa persona ya tiene ese acceso activo.' using errcode='22023';
  end if;
  if inv.accepted_at is null and inv.revoked_at is null then
    raise exception 'Ya hay una invitación pendiente. Usá Reenviar invitación.' using errcode='22023';
  end if;
  if p_parent is not null and (p_role<>'rrpp' or not exists(select 1 from event_roles where event_id=p_event and user_id=p_parent and role='organizador' and active)) then
    raise exception 'Elegí un organizador activo de esta fiesta.' using errcode='22023';
  end if;
  update event_invitations set name=coalesce(nullif(btrim(p_name),''),inv.name),parent_id=p_parent,
    revoked_at=null,accepted_at=null,accepted_user=null,created_by=auth.uid() where id=inv.id;
  if v_user is not null then v_applied:=private.apply_invitations(v_user,inv.email,p_event); end if;
  perform private.mail_enqueue(p_event,'equipo',inv.email,null,null,'equipo:reinvitacion:'||inv.id||':'||gen_random_uuid(),inv.id);
  insert into audit_log(event_id,actor_id,action,entity,entity_id,detail)
    values(p_event,auth.uid(),'equipo.reinvitado','event_invitations',inv.id::text,jsonb_build_object('rol',p_role,'aplicada',coalesce(v_applied,0)>0));
  return jsonb_build_object('applied',coalesce(v_applied,0)>0);
end $$;


--
-- Name: owner_reminder_complete(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_reminder_complete(p_reminder uuid, p_completed boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_event uuid;
begin
  select event_id into v_event from event_reminders where id = p_reminder for update;
  if v_event is null or not private.is_owner(v_event) then raise exception 'Solo un dueño puede completar recordatorios.' using errcode = '42501'; end if;
  update event_reminders set completed_at = case when p_completed then now() else null end,
    completed_by = case when p_completed then auth.uid() else null end where id = p_reminder;
  perform private.audit(v_event, case when p_completed then 'recordatorio.completado' else 'recordatorio.reabierto' end,
    'event_reminders', p_reminder::text, '{}'::jsonb);
end $$;


--
-- Name: owner_reminder_create(uuid, text, text, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_reminder_create(p_event uuid, p_title text, p_detail text, p_remind_at timestamp with time zone, p_recipient_email text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_id uuid; v_title text := btrim(coalesce(p_title, '')); v_detail text := btrim(coalesce(p_detail, ''));
  v_email text := lower(btrim(coalesce(p_recipient_email, ''))); v_starts timestamptz; v_status event_status;
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede crear recordatorios.' using errcode = '42501'; end if;
  select starts_at, status into v_starts, v_status from events where id = p_event for update;
  if v_status = 'finalizado' then raise exception 'El evento ya está finalizado.' using errcode = '22023'; end if;
  if length(v_title) < 3 or length(v_title) > 120 then raise exception 'El título debe tener entre 3 y 120 caracteres.' using errcode = '22023'; end if;
  if length(v_detail) > 1000 then raise exception 'El detalle es demasiado largo.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if p_remind_at is null or p_remind_at >= v_starts then raise exception 'El recordatorio tiene que ser antes del evento.' using errcode = '22023'; end if;
  insert into event_reminders(event_id, title, detail, recipient_email, remind_at, created_by)
    values (p_event, v_title, v_detail, v_email, p_remind_at, auth.uid()) returning id into v_id;
  perform private.audit(p_event, 'recordatorio.creado', 'event_reminders', v_id::text,
    jsonb_build_object('titulo', v_title, 'fecha', p_remind_at, 'destinatario', v_email));
  return v_id;
end $_$;


--
-- Name: owner_remove_team_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_remove_team_member(p_event uuid, p_user uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_roles app_role[]; v_hist text[]; r app_role;
begin
  if auth.uid() is null or not private.is_owner(p_event) then
    raise exception 'Solo un dueño puede quitar a alguien del equipo.' using errcode = '42501';
  end if;
  if p_user = auth.uid() then raise exception 'No te podés quitar a vos del equipo.' using errcode = '22023'; end if;
  select array_agg(role order by role) into v_roles from (
    select role from event_roles where event_id = p_event and user_id = p_user and role <> 'cliente' for update) x;
  if v_roles is null then raise exception 'Esa persona no está en el equipo de esta fecha.' using errcode = 'P0002'; end if;
  v_hist := private.team_member_history(p_event, p_user);
  if cardinality(v_hist) > 0 then
    raise exception 'No se puede quitar del equipo: en esta fecha tiene %. Para que no entre más, usá "Quitar acceso".',
      array_to_string(v_hist, ', ') using errcode = '23514';
  end if;

  -- Que nada de esto se copie a las otras fechas (el equipo compartido).
  perform set_config('mc.copiando_fecha', '1', true);
  update event_roles set parent_id = null where event_id = p_event and parent_id = p_user;
  delete from guest_access where event_id = p_event and user_id = p_user;
  delete from promoters where event_id = p_event and user_id = p_user;
  foreach r in array v_roles loop
    insert into private.team_removed (event_id, user_id, role, removed_by) values (p_event, p_user, r, auth.uid())
    on conflict (event_id, user_id, role) do update set removed_at = now(), removed_by = excluded.removed_by;
  end loop;
  delete from event_roles where event_id = p_event and user_id = p_user and role <> 'cliente';
  perform set_config('mc.copiando_fecha', '', true);

  perform private.audit(p_event, 'equipo.quitado', 'event_roles', p_user::text, jsonb_build_object('roles', to_jsonb(v_roles)));
  return jsonb_build_object('roles', to_jsonb(v_roles));
end $$;


--
-- Name: owner_resend_team_invitation(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_resend_team_invitation(p_invitation uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  v_inv event_invitations;
  v_caller uuid := auth.uid();
  v_dedupe text;
  v_enqueued boolean;
begin
  if v_caller is null then
    raise exception 'Ingresá para reenviar.' using errcode = '42501';
  end if;

  select * into v_inv from event_invitations where id = p_invitation for update;
  if not found then
    raise exception 'No encontramos esa invitación.' using errcode = '22023';
  end if;

  if not private.is_owner(v_inv.event_id) then
    raise exception 'Solo un dueño puede reenviar invitaciones.' using errcode = '42501';
  end if;

  if v_inv.revoked_at is not null then
    raise exception 'La invitación fue cancelada.' using errcode = '22023';
  end if;

  if v_inv.accepted_at is not null then
    raise exception 'La persona ya aceptó la invitación y tiene acceso.' using errcode = '22023';
  end if;

  -- Comprobar que no exista otro envío de esa invitación todavía pendiente o en proceso
  if exists (
    select 1 from mail_outbox
    where kind = 'equipo' and ref_id = v_inv.id and status in ('pendiente', 'enviando')
  ) then
    raise exception 'Ya hay un correo de invitación pendiente de envío.' using errcode = '22023';
  end if;

  -- Aplicar un cooldown razonable de 2 minutos para evitar abuso
  if exists (
    select 1 from mail_outbox
    where kind = 'equipo' and ref_id = v_inv.id and created_at > now() - interval '2 minutes'
  ) then
    raise exception 'Esperá un momento antes de reenviar la invitación.' using errcode = '22023';
  end if;

  v_dedupe := 'equipo:' || v_inv.id || ':reenvio:' || gen_random_uuid();
  v_enqueued := private.mail_enqueue(
    v_inv.event_id,
    'equipo',
    v_inv.email,
    null,
    null,
    v_dedupe,
    v_inv.id
  );

  if not v_enqueued then
    raise exception 'La invitación no tiene un mail válido.' using errcode = '22023';
  end if;

  perform private.audit(
    v_inv.event_id,
    'invitacion.reenviada',
    'event_invitations',
    v_inv.id::text,
    jsonb_build_object('email', v_inv.email, 'rol', v_inv.role::text)
  );

  return jsonb_build_object('ok', true, 'email', v_inv.email, 'role', v_inv.role::text);
end $$;


--
-- Name: owner_set_promoter_sales(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_set_promoter_sales(p_event uuid, p_promoter uuid, p_enabled boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare old_state boolean;
begin
if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo owner puede gestionar ventas' using errcode='42501'; end if;
if p_event is null or p_promoter is null or p_enabled is null then raise exception 'Datos invalidos' using errcode='22023'; end if;
if auth.uid()=p_promoter then raise exception 'No podes modificar tu propio permiso' using errcode='42501'; end if;
select p.can_sell into old_state from public.promoters p where p.event_id=p_event and p.user_id=p_promoter and exists(select 1 from public.event_roles r where r.event_id=p_event and r.user_id=p_promoter and r.role='rrpp' and r.active) for update of p;
if not found then raise exception 'Publica no encontrada o inactiva' using errcode='22023'; end if;
if old_state is distinct from p_enabled then update public.promoters set can_sell=p_enabled where event_id=p_event and user_id=p_promoter; end if;
end $$;


--
-- Name: owner_set_web_visible(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_set_web_visible(p_event uuid, p_visible boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede mostrar u ocultar la fecha.' using errcode = '42501'; end if;
  update events set settings = case when p_visible then coalesce(settings, '{}'::jsonb) - 'web_hidden'
                                    else coalesce(settings, '{}'::jsonb) || '{"web_hidden": true}'::jsonb end
   where id = p_event;
  perform private.audit(p_event, 'evento.web', 'event', p_event::text, jsonb_build_object('visible', p_visible));
end $$;


--
-- Name: owner_web_discard(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_web_discard(p_scope text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform private.web_guard(p_scope);
  update web_content set draft = null, draft_at = null, draft_by = null where scope = p_scope;
end $$;


--
-- Name: owner_web_get(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_web_get(p_scope text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform private.web_guard(p_scope);
  return jsonb_build_object(
    'draft',        (select draft from web_content where scope = p_scope),
    'published',    (select published from web_content where scope = p_scope),
    'draft_at',     (select draft_at from web_content where scope = p_scope),
    'published_at', (select published_at from web_content where scope = p_scope),
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object('id', v.id, 'at', v.published_at,
               'by', coalesce(nullif(p.name, ''), 'Alguien del equipo')) order by v.published_at desc)
      from (select * from web_versions where scope = p_scope order by published_at desc limit 20) v
      left join profiles p on p.id = v.published_by), '[]'::jsonb)
  );
end $$;


--
-- Name: owner_web_publish(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_web_publish(p_scope text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_draft jsonb;
begin
  perform private.web_guard(p_scope);
  select draft into v_draft from web_content where scope = p_scope for update;
  if v_draft is null then raise exception 'No hay cambios para publicar.'; end if;
  update web_content set published = v_draft, published_at = now(), published_by = auth.uid(),
    draft = null, draft_at = null, draft_by = null where scope = p_scope;
  insert into web_versions (scope, content, published_by) values (p_scope, v_draft, auth.uid());
  perform private.audit(case when p_scope = 'marca' then null else p_scope::uuid end,
    'web.publicar', 'web', p_scope, '{}'::jsonb);
end $$;


--
-- Name: owner_web_restore(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_web_restore(p_version bigint) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v web_versions;
begin
  select * into v from web_versions where id = p_version;
  if v.id is null then raise exception 'No encontramos esa versión.'; end if;
  perform private.web_guard(v.scope);
  insert into web_content (scope, draft, draft_at, draft_by) values (v.scope, v.content, now(), auth.uid())
  on conflict (scope) do update set draft = excluded.draft, draft_at = now(), draft_by = auth.uid();
  return v.content;
end $$;


--
-- Name: owner_web_save(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_web_save(p_scope text, p_content jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform private.web_guard(p_scope);
  if p_content is null or jsonb_typeof(p_content) <> 'object' then raise exception 'El contenido no es válido.'; end if;
  if octet_length(p_content::text) > 200000 then raise exception 'Es demasiado contenido para una sola página.'; end if;
  insert into web_content (scope, draft, draft_at, draft_by) values (p_scope, p_content, now(), auth.uid())
  on conflict (scope) do update set draft = excluded.draft, draft_at = now(), draft_by = auth.uid();
end $$;


--
-- Name: pass_admit(uuid, integer, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pass_admit(p_pass uuid, p_count integer, p_gate text, p_device text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb;
begin
  if private.other_party(p_pass) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta');
  else
    v := private.pass_admit_core(p_pass, p_count, p_gate, p_device);
  end if;
  perform private.log_scan('puerta', 'grupo_ingreso', p_pass, v, p_gate, p_device);
  return v;
end $$;


--
-- Name: pass_check(text, text, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pass_check(p_token text, p_gate text, p_device text, p_count integer DEFAULT NULL::integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v jsonb; v_id uuid := (private.qr_verify(p_token)->>'id')::uuid;
begin
  if private.other_party(v_id) then
    v := jsonb_build_object('ok', false, 'reason', 'otra_fiesta') || coalesce(private.party_of(v_id), '{}');
    perform private.log_scan('puerta', 'ingreso', v_id, v, p_gate, p_device, now(), p_token);
    return v;
  end if;
  v := private.pass_check_core(p_token, p_gate, p_device, p_count);
  v_id := coalesce((v->>'pass_id')::uuid, v_id);
  perform private.log_scan('puerta', case when (v->>'group')::boolean and (v->>'pending')::boolean then 'grupo' when (v->>'group')::boolean then 'grupo_ingreso' else 'ingreso' end,
    v_id, v, p_gate, p_device, now(), p_token);
  return v;
end $$;


--
-- Name: patch_event_settings(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.patch_event_settings(p_event uuid, p_patch jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare
  current_settings jsonb;
  next_settings jsonb;
  entry record;
  gate_until timestamptz;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception 'Los ajustes tienen que ser un objeto.' using errcode = '22023';
  end if;

  for entry in select key, value from jsonb_each(p_patch) loop
    case
      when entry.key in ('mp_fee_pct', 'reservation_minutes', 'transfer_deadline_hours', 'transfer_reservation_minutes') then
        if jsonb_typeof(entry.value) <> 'number' or (entry.value #>> '{}')::numeric < 0
            or (entry.key <> 'mp_fee_pct' and (entry.value #>> '{}') !~ '^[0-9]+$') then
          raise exception 'Revisá los números de los ajustes de venta.' using errcode = '22023';
        end if;
      when entry.key in ('bar_enabled', 'door_enabled', 'site_gate_enabled') then
        if jsonb_typeof(entry.value) <> 'boolean' then
          raise exception 'El ajuste debe estar activado o desactivado.' using errcode = '22023';
        end if;
      when entry.key = 'sector_capacity' then
        if jsonb_typeof(entry.value) <> 'object' then
          raise exception 'Revisá los topes por sector.' using errcode = '22023';
        end if;
        if exists (select 1 from jsonb_each(entry.value) as sector
          where sector.key not in ('comun', 'vip') or jsonb_typeof(sector.value) <> 'number'
            or (sector.value #>> '{}') !~ '^[0-9]+$') then
          raise exception 'Los topes por sector tienen que ser números enteros no negativos.' using errcode = '22023';
        end if;
      when entry.key = 'deposit_due_time' then
        if jsonb_typeof(entry.value) <> 'string' or (entry.value #>> '{}') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          raise exception 'La hora límite de las señas no es válida.' using errcode = '22023';
        end if;
      when entry.key = 'venue_plan' then
        if entry.value = 'null'::jsonb then continue; end if;
        if entry.value->>'layout' is distinct from 'image'
            or coalesce(entry.value->>'image', '') !~ '^https://[^[:space:]]+$'
            or jsonb_typeof(coalesce(entry.value->'tables', '[]'::jsonb)) <> 'array' then
          raise exception 'El plano necesita una imagen HTTPS y posiciones válidas.' using errcode = '22023';
        end if;
        if exists (select 1 from jsonb_array_elements(coalesce(entry.value->'tables', '[]'::jsonb)) as spot
          where jsonb_typeof(spot->'x') is distinct from 'number'
             or jsonb_typeof(spot->'y') is distinct from 'number'
             or (spot->>'x')::numeric not between 0 and 100
             or (spot->>'y')::numeric not between 0 and 100
             or not exists (select 1 from public.ticket_types t where t.id::text = spot->>'ticketTypeId' and t.event_id = p_event and t.kind = 'mesa')) then
          raise exception 'Cada posición debe pertenecer a una mesa de esta fecha.' using errcode = '22023';
        end if;
      when entry.key = 'site_gate_until' then
        if jsonb_typeof(entry.value) not in ('string', 'null') then
          raise exception 'La fecha de reapertura no es válida.' using errcode = '22023';
        end if;
      when entry.key in ('transfer_alias', 'transfer_holder', 'transfer_bank', 'transfer_cbu', 'cover') then
        if jsonb_typeof(entry.value) <> 'string' then
          raise exception 'Revisá el formato de los ajustes.' using errcode = '22023';
        end if;
      when entry.key = 'goal_mode' and entry.value in ('"mayor"'::jsonb, '"acumulado"'::jsonb) then null;
      when entry.key = 'goal_basis' and entry.value in ('"pagadas"'::jsonb, '"ingresadas"'::jsonb) then null;
      else raise exception 'Ese ajuste no se puede editar desde este formulario.' using errcode = '22023';
    end case;
  end loop;

  -- SELECT FOR UPDATE aplica la política de UPDATE y lee lo último guardado al obtener el bloqueo.
  select settings into current_settings from public.events where id = p_event for update;
  if not found then raise exception 'Sin permiso.' using errcode = '42501'; end if;
  next_settings := current_settings || p_patch;
  if p_patch ? 'sector_capacity' then
    next_settings := jsonb_set(next_settings, '{sector_capacity}',
      (case when jsonb_typeof(current_settings->'sector_capacity') = 'object'
        then current_settings->'sector_capacity' else '{}'::jsonb end) || (p_patch->'sector_capacity'));
  end if;

  if p_patch ?| array['site_gate_enabled', 'site_gate_until'] then
    begin
      gate_until := (next_settings->>'site_gate_until')::timestamptz;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception 'La fecha de reapertura no es válida.' using errcode = '22023';
    end;
    if next_settings->'site_gate_enabled' = 'true'::jsonb
        and (gate_until is null or not isfinite(gate_until) or gate_until <= now()) then
      raise exception 'Elegí una fecha futura para reabrir la web.' using errcode = '22023';
    end if;
  end if;

  if next_settings is distinct from current_settings then
    update public.events set settings = next_settings where id = p_event;
  end if;
end $_$;


--
-- Name: promoter_board(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.promoter_board(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_owner boolean := private.is_owner(p_event); v_mode text; v_basis text; v_rows jsonb;
begin
  if not (v_owner or private.has_role(p_event, 'rrpp') or private.has_role(p_event, 'organizador')) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select coalesce(settings->>'goal_mode', 'mayor'), coalesce(settings->>'goal_basis', 'pagadas') into v_mode, v_basis from events where id = p_event;
  with prom as (
    select r.user_id, p.name from event_roles r join profiles p on p.id = r.user_id
     where r.event_id = p_event and r.role = 'rrpp' and (v_owner or r.user_id in (select private.visible_promoters(p_event))) and (r.active or exists (select 1 from tickets tk where tk.event_id = p_event and tk.promoter_id = r.user_id) or exists (select 1 from promoter_payouts po where po.event_id = p_event and po.promoter_id = r.user_id))
  ), sold as (
    select t.promoter_id,
           count(*) filter (where tt.commission_pct is null and not b.free) as entries,
           count(*) filter (where tt.commission_pct is null and not b.free and t.status = 'usada') as checked_in
      from tickets t join ticket_types tt on tt.id = t.ticket_type_id join batches b on b.id = t.batch_id
      join orders o on o.id = t.order_id
     where t.event_id = p_event and t.promoter_id is not null and o.status = 'pagada' and t.status <> 'anulada'
     group by 1
  ), vip as (
    select o.promoter_id, sum(i.quantity) as units,
           sum(round(i.quantity * i.unit_price * net.factor * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total))))) as amount,
           sum(round(i.quantity * i.unit_price * net.factor * tt.commission_pct / 100.0 * ((o.total+o.balance_paid)::numeric/greatest(1,coalesce(nullif(o.contract_total,0),o.total)))))::int as commission
      from orders o join order_items i on i.order_id = o.id join ticket_types tt on tt.id = i.ticket_type_id
      -- subtotal ya descuenta el cupón, sin los cargos. El denominador incluye
      -- TODAS las líneas, también generales, para repartir proporcionalmente.
      -- En señas subtotal es el primer cobro menos cargos: no es un descuento;
      -- se conserva su proporción cobrada/contrato, incluido balance_paid.
      cross join lateral (
        select case when o.contract_total is null then
          o.subtotal::numeric / greatest(1, (select sum(oi.quantity::numeric * oi.unit_price) from order_items oi where oi.order_id = o.id))
          else 1::numeric end as factor
      ) net
     where o.event_id = p_event and o.status = 'pagada' and o.promoter_id is not null and tt.commission_pct is not null
     group by 1
  ), base as (
    select pr.user_id, pr.name, coalesce(s.entries, 0) as entries, coalesce(s.checked_in, 0) as checked_in,
           coalesce(v.units, 0) as vip_units, coalesce(v.amount, 0) as vip_amount, coalesce(v.commission, 0) as vip_commission,
           coalesce((select sum(amount) from promoter_payouts po where po.event_id = p_event and po.promoter_id = pr.user_id), 0) as paid
      from prom pr left join sold s on s.promoter_id = pr.user_id left join vip v on v.promoter_id = pr.user_id
  ), goals as (
    select b.*,
      (select case when v_mode = 'acumulado' then coalesce(sum(g.reward), 0)
              else coalesce((array_agg(g.reward order by g.min_count desc, g.reward desc))[1], 0) end
         from promoter_goals g where g.event_id = p_event and g.active and (g.promoter_id is null or g.promoter_id = b.user_id)
          and g.min_count <= case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as goal_reward,
      (select min(g.min_count) from promoter_goals g where g.event_id = p_event and g.active
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end) as next_goal,
      (select g.reward from promoter_goals g where g.event_id = p_event and g.active
          and (g.promoter_id is null or g.promoter_id = b.user_id) and g.min_count > case when v_basis = 'ingresadas' then b.checked_in else b.entries end order by g.min_count limit 1) as next_reward
    from base b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'promoter_id', g.user_id, 'name', g.name, 'entries', g.entries, 'checked_in', g.checked_in, 'vip_units', g.vip_units,
      'next_goal', g.next_goal, 'me', g.user_id = auth.uid())
    || case when v_owner or g.user_id = auth.uid() then jsonb_build_object(
      'next_reward', g.next_reward,
      'vip_amount', g.vip_amount, 'vip_commission', g.vip_commission, 'goal_reward', g.goal_reward,
      'earned', g.vip_commission + g.goal_reward, 'paid', g.paid, 'owed', g.vip_commission + g.goal_reward - g.paid) else '{}'::jsonb end
    order by g.entries desc, g.vip_units desc, g.name), '[]'::jsonb)
    into v_rows from goals g;
  return jsonb_build_object('mode', v_mode, 'basis', v_basis, 'rows', v_rows);
end $$;


--
-- Name: promoter_public(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.promoter_public(p_event uuid, p_code text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object('name', split_part(btrim(pr.name), ' ', 1), 'can_sell', p.can_sell)
    from public.promoters p join public.profiles pr on pr.id = p.user_id
   where p.event_id = p_event and nullif(btrim(p_code), '') is not null
     and (lower(p.slug) = lower(btrim(p_code)) or lower(p.code) = lower(btrim(p_code)))
     and exists (select 1 from public.event_roles r where r.event_id = p.event_id and r.user_id = p.user_id
                  and r.active and r.role in ('rrpp', 'organizador'))
   order by p.user_id limit 1;
$$;


--
-- Name: public_home(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.public_home(p_fecha text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  with eligible as (
    select e.id, e.name, e.starts_at, e.venue, e.status, private.public_wait_until(e.settings) as wait_until,
      private.event_end(e.starts_at, e.ends_at) as ends_at,
      to_char((e.starts_at at time zone 'America/Argentina/Buenos_Aires') - interval '8 hours', 'DD-MM') as slug,
      jsonb_build_object('cover', e.settings->>'cover',
        'site_gate_enabled', e.settings->'site_gate_enabled',
        'site_gate_until', e.settings->'site_gate_until') as settings
    from public.events e
    where not e.is_sandbox
      and e.status in ('en_venta', 'pausada', 'agotado')
      and (e.settings->>'web_hidden') is distinct from 'true'
      and private.event_end(e.starts_at, e.ends_at) > now()
  ), chosen as (
    select *
    from eligible
    where nullif(trim(p_fecha), '') is null
       or lower(trim(p_fecha)) in (id::text, slug)
    order by starts_at, id
    limit 1
  )
  select jsonb_build_object(
    'brand', (select published from public.web_content where scope = 'marca'),
    'event', (select case when wait_until > now() then jsonb_build_object(
      'id', id, 'starts_at', starts_at, 'ends_at', ends_at, 'status', status,
      'settings', jsonb_build_object('site_gate_enabled', true, 'site_gate_until', wait_until))
      else to_jsonb(chosen) - 'wait_until' end from chosen),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'starts_at', starts_at, 'ends_at', ends_at,
      'venue', venue, 'status', status, 'slug', slug, 'cover', settings->>'cover'
    ) order by starts_at, id) from eligible
      where wait_until is null or wait_until <= now()), '[]'::jsonb),
    'server_now', now()
  )
$$;


--
-- Name: public_promoter_ref(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.public_promoter_ref(p_event uuid, p_slug text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select lower(p.slug)
  from public.promoters p
  join public.events e on e.id = p.event_id
  where p.event_id = p_event and lower(p.slug) = lower(trim(p_slug)) and p.can_sell
    and not e.is_sandbox and e.status in ('en_venta', 'pausada', 'agotado')
    and (e.settings->>'web_hidden') is distinct from 'true'
    and private.event_end(e.starts_at, e.ends_at) > now()
    and coalesce(private.public_wait_until(e.settings) <= now(), true)
    and exists (select 1 from public.event_roles r where r.event_id = p_event and r.user_id = p.user_id
      and r.role in ('rrpp', 'organizador', 'owner') and r.active)
  limit 1
$$;


--
-- Name: push_keys_get(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_keys_get() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object('public_key', public_key, 'private_key', private_key) from private.push_keys where id = 1
$$;


--
-- Name: push_keys_init(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_keys_init(p_public text, p_private text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into private.push_keys (id, public_key, private_key) values (1, p_public, p_private) on conflict (id) do nothing;
  return public.push_keys_get();
end $$;


--
-- Name: push_public_key(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_public_key() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public_key from private.push_keys where id = 1 and private.is_any_owner()
$$;


--
-- Name: push_sub_result(text, boolean, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_sub_result(p_endpoint text, p_ok boolean, p_gone boolean DEFAULT false) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update push_subscriptions set
    last_ok_at = case when p_ok then now() else last_ok_at end,
    failures = case when p_ok then 0 else failures + 1 end,
    disabled_at = case when p_gone or (not p_ok and failures >= 9) then now() else disabled_at end
  where endpoint = p_endpoint
$$;


--
-- Name: push_subscribe(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_any_owner() then raise exception 'Solo los dueños reciben avisos.' using errcode = '42501'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' or length(p_endpoint) > 1000 or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Datos del celular inválidos.' using errcode = '22023';
  end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, disabled_at = null, failures = 0;
end $$;


--
-- Name: push_test(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_test() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare v_ev events; v_count int;
begin
  if auth.uid() is null or not private.is_any_owner() then raise exception 'Solo los dueños reciben avisos.' using errcode = '42501'; end if;
  if not exists (select 1 from push_subscriptions where user_id = auth.uid() and disabled_at is null) then
    raise exception 'Primero activá los avisos en este celular.' using errcode = '22023';
  end if;
  -- La próxima fecha abierta de la que soy dueño (para la imagen y el total).
  select e.* into v_ev from events e
   where e.id in (select private.open_events()) and private.is_owner(e.id)
   order by e.starts_at limit 1;
  if v_ev.id is not null then
    select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) into v_count
      from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = v_ev.id and t.archived_at is null;
  end if;
  insert into push_outbox (only_user, event_id, title, body, url) values (
    auth.uid(), v_ev.id, '💸 Venta · $20.000 (prueba)',
    '2× ENTRADA GENERAL · Lucía Fernández · pública Tomi' || E'\n' ||
      coalesce(v_ev.venue || ' ' || to_char(v_ev.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ' · llevás ' || v_count || ' entradas',
               'Así te va a llegar cada entrada vendida o QR entregado.'),
    '/panel/ventas');
  perform private.push_kick();
end $_$;


--
-- Name: push_unsubscribe(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_unsubscribe(p_endpoint text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update push_subscriptions set disabled_at = now() where endpoint = p_endpoint and user_id = auth.uid() and disabled_at is null
$$;


--
-- Name: push_worker_batch(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_worker_batch() RETURNS jsonb
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select q.id,
      coalesce(q.title, case
        when o.pay_method = 'beneficio' then '🎁 Regalo entregado'
        when o.total <= 0 then '🎟️ QR gratis entregado'
        else '💸 Venta · $' || replace(to_char(o.total, 'FM999,999,999'), ',', '.') end) as title,
      coalesce(q.body, concat_ws(E'\n',
        concat_ws(' · ',
          (select string_agg(i.quantity || '× ' || btrim(t.name), ', ' order by t.sort_order) from order_items i join ticket_types t on t.id = i.ticket_type_id where i.order_id = o.id),
          nullif(btrim(o.buyer_name), ''),
          (select 'pública ' || split_part(p.name, ' ', 1) from profiles p where p.id = o.promoter_id)),
        e.venue || ' ' || to_char(e.starts_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ' · llevás ' ||
          (select coalesce(sum(b.sold * greatest(1, t.people_per_unit)), 0) from batches b join ticket_types t on t.id = b.ticket_type_id
            where t.event_id = e.id and t.archived_at is null) || ' entradas')) as body,
      coalesce(q.url, '/panel/ventas') as url,
      case when e.settings->>'cover' ~ '^https://' then e.settings->>'cover' end as image,
      'mc-' || coalesce(q.order_id::text, q.id::text) as tag,
      (select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
         from push_subscriptions s
        where s.disabled_at is null
          and (case when q.only_user is not null then s.user_id = q.only_user
                    else exists (select 1 from event_roles r where r.event_id = q.event_id and r.user_id = s.user_id and r.role = 'owner' and r.active) end)
      ) as subs
    from push_outbox q
    left join orders o on o.id = q.order_id
    left join events e on e.id = coalesce(q.event_id, o.event_id)
   where q.sent_at is null and q.attempts < 5 and q.created_at > now() - interval '1 day'
   order by q.id
   limit 50
  ) x
$_$;


--
-- Name: push_worker_done(bigint, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.push_worker_done(p_id bigint, p_ok boolean, p_error text DEFAULT NULL::text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update push_outbox set attempts = attempts + 1, sent_at = case when p_ok then now() end, error = left(p_error, 300) where id = p_id
$$;


--
-- Name: qr_scans_overview(uuid, text, text, text, uuid, timestamp with time zone, timestamp with time zone, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.qr_scans_overview(p_event uuid, p_place text DEFAULT NULL::text, p_result text DEFAULT NULL::text, p_q text DEFAULT NULL::text, p_ticket uuid DEFAULT NULL::uuid, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 200, p_offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_out jsonb; v_q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  p_limit := least(greatest(coalesce(p_limit, 200), 1), 500); p_offset := greatest(coalesce(p_offset, 0), 0);
  with base as (
    select s.*, coalesce(u.name, 'Sin nombre') as who
      from qr_scans s left join profiles u on u.id = s.scanned_by
     where s.event_id = p_event and (p_place is null or s.place = p_place) and (p_ticket is null or s.ticket_id = p_ticket)
       and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
       and (v_q is null or s.holder_name ilike '%' || v_q || '%' or s.holder_dni ilike '%' || v_q || '%' or s.ticket_type ilike '%' || v_q || '%'
            or coalesce(s.gate, '') ilike '%' || v_q || '%' or coalesce(u.name, '') ilike '%' || v_q || '%' or s.ticket_id::text ilike v_q || '%')
  ), tx as (
    select * from base where p_result is null or (p_result = 'validos' and ok) or (p_result = 'invalidos' and not ok)
  )
  select jsonb_build_object(
    'filas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'hora', t.at, 'subido', t.logged_at, 'lugar', t.place, 'accion', t.action, 'ok', t.ok,
        'motivo', t.reason, 'entrada', t.ticket_id, 'nombre', t.holder_name, 'dni', t.holder_dni, 'tipo', t.ticket_type, 'vip', t.vip,
        'saldo', t.balance, 'debe', t.balance_due, 'grupo', t.group_size, 'entraron', t.admitted, 'fijo', t.fixed_qr,
        'puesto', t.gate, 'equipo', t.device, 'quien', t.who, 'qr', t.token_hint) order by t.at desc, t.id desc)
      from (select * from tx order by at desc, id desc limit p_limit offset p_offset) t), '[]'::jsonb),
    'totales', (select jsonb_build_object('total', count(*), 'validos', count(*) filter (where ok), 'invalidos', count(*) filter (where not ok),
        'puerta', count(*) filter (where place = 'puerta'), 'barra', count(*) filter (where place = 'barra'),
        'sin_senal', count(*) filter (where action = 'sin_senal'), 'manual', count(*) filter (where action = 'manual'),
        'filas', (select count(*) from tx),
        'motivos', coalesce((select jsonb_object_agg(reason, n) from (select reason, count(*) n from base where not ok group by reason) m), '{}'::jsonb))
      from base)) into v_out;
  return v_out;
end $$;


--
-- Name: qr_scans_summary(uuid, timestamp with time zone, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.qr_scans_summary(p_event uuid, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_bucket text DEFAULT '15min'::text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_out jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if coalesce(p_bucket, '') not in ('15min', 'hora', 'dia') then p_bucket := 'hora'; end if;
  with sc as (
    select s.*, coalesce(u.name, 'Sin nombre') as who,
      -- Personas que pasaron con esta lectura (un QR de grupo puede hacer entrar a varias).
      case when not s.ok or s.place <> 'puerta' or s.action in ('grupo', 'consulta') then 0
           when s.action = 'grupo_ingreso' then coalesce(s.admitted, 1) else 1 end as people
      from qr_scans s left join profiles u on u.id = s.scanned_by
     where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
  ), door as (select * from sc where place = 'puerta'), bar as (select * from sc where place = 'barra'),
  tk as (
    select t.name, t.vip, count(*) filter (where k.status in ('valida', 'usada')) as sold, count(*) filter (where k.status = 'usada' or (k.status = 'valida' and k.used_at is not null)) as inside
      from tickets k join ticket_types t on t.id = k.ticket_type_id
     where k.event_id = p_event group by t.name, t.vip
  ), qr as (
    -- Un QR por entrada suelta y uno por grupo o mesa (todo el grupo comparte el QR del titular).
    select coalesce(k.pass_id, k.id) as qr, bool_or(k.status = 'usada' or k.used_at is not null) as scanned
      from tickets k where k.event_id = p_event and k.status in ('valida', 'usada') group by 1
  )
  select jsonb_build_object(
    'qr_total', (select count(*) from qr),
    'qr_escaneados', (select count(*) from qr where scanned),
    'vendidas', coalesce((select sum(sold) from tk), 0),
    'adentro', coalesce((select sum(inside) from tk), 0),
    'capacidad', (select capacity from events where id = p_event),
    'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'vendidas', sold, 'adentro', inside) order by sold desc, name) from tk where sold > 0), '[]'::jsonb),
    'ultimos_15', (select coalesce(sum(people), 0) from door where at >= now() - interval '15 minutes'),
    'entraron', (select coalesce(sum(people), 0) from door),
    'rechazos', (select count(*) from door where not ok),
    'lecturas', (select count(*) from door),
    'primera', (select min(at) from door where people > 0),
    'ultima', (select max(at) from door where people > 0),
    'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
        from (select private.bucket_of(at, p_bucket) b, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
    'por_puesto', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'entraron', e, 'rechazos', r) order by e desc, n)
        from (select coalesce(gate, 'Puerta') n, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
    'por_quien', coalesce((select jsonb_agg(jsonb_build_object('nombre', who, 'entraron', e, 'rechazos', r, 'lecturas', c) order by c desc, who)
        from (select who, sum(people) e, count(*) filter (where not ok) r, count(*) c from door group by 1) x), '[]'::jsonb),
    'motivos', coalesce((select jsonb_object_agg(reason, n) from (select coalesce(reason, 'desconocido') reason, count(*) n from door where not ok group by 1) m), '{}'::jsonb),
    'sin_senal', (select count(*) from door where action = 'sin_senal'),
    'sin_senal_demora_max', (select coalesce(max(extract(epoch from logged_at - at))::int, 0) from door where action = 'sin_senal'),
    'a_mano', (select count(*) from door where action = 'manual'),
    'barra', jsonb_build_object(
      'consultas', (select count(*) from bar),
      'validas', (select count(*) from bar where ok),
      'rechazos', (select count(*) from bar where not ok),
      'personas', (select count(distinct ticket_id) from bar where ok),
      'saldo_promedio', (select coalesce(round(avg(balance))::int, 0) from bar where ok and balance is not null),
      'motivos', coalesce((select jsonb_object_agg(reason, n) from (select coalesce(reason, 'desconocido') reason, count(*) n from bar where not ok group by 1) m), '{}'::jsonb),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
          from (select private.bucket_of(at, p_bucket) b, count(*) filter (where ok) e, count(*) filter (where not ok) r from bar group by 1) x), '[]'::jsonb))
  ) into v_out;
  return v_out;
end $$;


--
-- Name: receive_cash(uuid, uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.receive_cash(p_event uuid, p_promoter uuid, p_amount integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_owed int; v_parent uuid;
begin
  select parent_id into v_parent from event_roles where user_id = p_promoter and event_id = p_event and role = 'rrpp';
  if not (private.is_owner(p_event) or (private.has_role(p_event, 'organizador') and v_parent = auth.uid())) then raise exception 'Sin permiso'; end if;
  perform 1 from promoters where user_id = p_promoter and event_id = p_event for update;
  select coalesce(sum(amount) filter (where kind in ('venta', 'ajuste')), 0) - coalesce(sum(amount) filter (where kind = 'rendicion'), 0)
    into v_owed from cash_ledger where event_id = p_event and promoter_id = p_promoter;
  if p_amount <= 0 or p_amount > v_owed then raise exception 'Monto inválido (debe %)', v_owed; end if;
  insert into cash_ledger (event_id, kind, amount, promoter_id, organizer_id, by)
  values (p_event, 'rendicion', p_amount, p_promoter, coalesce(v_parent, auth.uid()), auth.uid());
  perform private.audit(p_event, 'caja.rendicion', 'cash', p_promoter::text, jsonb_build_object('monto', p_amount));
end $$;


--
-- Name: recon_accept(uuid, text, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_accept(p_event uuid, p_kind text, p_ref uuid, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_ok boolean;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Escribí una nota: por qué la das por buena.' using errcode = '22023'; end if;
  if p_kind = 'barra' then select exists (select 1 from bar_sales where id = p_ref and event_id = p_event) into v_ok;
  elsif p_kind = 'orden' then select exists (select 1 from orders where id = p_ref and event_id = p_event) into v_ok;
  else raise exception 'Tipo inválido' using errcode = '22023'; end if;
  if not v_ok then raise exception 'Esa transacción no existe.' using errcode = '22023'; end if;
  insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at, decided_by)
    values (p_kind, p_ref, p_event, 'manual', null, 'manual', btrim(p_note), now(), now(), auth.uid())
    on conflict (kind, ref_id) do update set status = 'manual', payment_id = null, matched_by = 'manual', note = btrim(p_note), checked_at = now(), matched_at = now(), decided_by = auth.uid();
  perform private.audit(p_event, 'conciliacion.aceptada', case when p_kind = 'barra' then 'bar_sales' else 'orders' end, p_ref::text, jsonb_build_object('nota', btrim(p_note)));
end $$;


--
-- Name: recon_finish(uuid, text, boolean, integer, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_finish(p_event uuid, p_source text, p_ok boolean, p_fetched integer, p_since timestamp with time zone, p_message text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v jsonb := '{"conciliadas":0,"errores":0}'::jsonb; v_auto int := 0;
begin
  if p_ok then
    begin v_auto := private.auto_confirm_transfers(p_event);
    exception when others then v_auto := 0; -- Si algo falla, la conciliación sigue igual que antes.
    end;
    v := private.reconcile_event(p_event, p_since);
  end if;
  insert into recon_runs (event_id, source, window_start, ok, fetched, matched, errors, message)
    values (p_event, case when p_source = 'manual' then 'manual' else 'auto' end, p_since, p_ok, coalesce(p_fetched, 0),
      (v->>'conciliadas')::int + v_auto, (v->>'errores')::int, left(p_message, 300));
  return v || jsonb_build_object('transferencias_solas', v_auto);
end $$;


--
-- Name: recon_ignore_payment(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_ignore_payment(p_event uuid, p_payment text, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Escribí una nota: por qué lo descartás.' using errcode = '22023'; end if;
  update mp_payments set ignored_at = now(), ignored_by = auth.uid(), ignored_note = btrim(p_note) where id = p_payment and event_id = p_event;
  if not found then raise exception 'Ese pago no existe.' using errcode = '22023'; end if;
  perform private.audit(p_event, 'conciliacion.descartado', 'mp_payments', p_payment, jsonb_build_object('nota', btrim(p_note)));
end $$;


--
-- Name: recon_ingest(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_ingest(p_event uuid, p_payments jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare v jsonb; n int := 0; v_ev uuid;
begin
  if jsonb_typeof(p_payments) <> 'array' then return 0; end if;
  for v in select value from jsonb_array_elements(p_payments) loop
    v_ev := null;
    if nullif(v->>'external_reference', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select event_id into v_ev from orders where id = (v->>'external_reference')::uuid;
    end if;
    insert into mp_payments (id, event_id, status, status_detail, amount, net, fee, refunded, operation_type, payment_type, payment_method,
      external_reference, description, payer_name, payer_email, date_created, date_approved, detail)
    values (v->>'id', coalesce(v_ev, p_event), coalesce(v->>'status', 'unknown'), v->>'status_detail', coalesce((v->>'amount')::numeric, 0), (v->>'net')::numeric,
      coalesce((v->>'fee')::numeric, 0), coalesce((v->>'refunded')::numeric, 0), v->>'operation_type', v->>'payment_type', v->>'payment_method',
      nullif(v->>'external_reference', ''), left(v->>'description', 200), left(v->>'payer_name', 120), left(v->>'payer_email', 160),
      (v->>'date_created')::timestamptz, (v->>'date_approved')::timestamptz, case when jsonb_typeof(v->'detail') = 'object' then v->'detail' end)
    on conflict (id) do update set status = excluded.status, status_detail = excluded.status_detail, amount = excluded.amount, net = excluded.net,
      fee = excluded.fee, refunded = excluded.refunded, operation_type = excluded.operation_type, payment_type = excluded.payment_type,
      payment_method = excluded.payment_method, external_reference = excluded.external_reference, description = excluded.description,
      payer_name = coalesce(excluded.payer_name, mp_payments.payer_name), payer_email = coalesce(excluded.payer_email, mp_payments.payer_email),
      date_created = excluded.date_created, date_approved = excluded.date_approved, fetched_at = now(),
      detail = coalesce(excluded.detail, mp_payments.detail),
      event_id = coalesce(v_ev, mp_payments.event_id);
    n := n + 1;
  end loop;
  return n;
end $_$;


--
-- Name: recon_link(uuid, text, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_link(p_event uuid, p_kind text, p_ref uuid, p_payment text, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_amount int; v_p mp_payments; v_exists boolean;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_kind = 'barra' then select paid_extra into v_amount from bar_sales where id = p_ref and event_id = p_event and extra_method = 'qr_mp' and voided_at is null;
  elsif p_kind = 'orden' then select total into v_amount from orders where id = p_ref and event_id = p_event;
  else raise exception 'Tipo inválido' using errcode = '22023'; end if;
  if v_amount is null then raise exception 'Esa transacción no existe o no se concilia con Mercado Pago.' using errcode = '22023'; end if;
  select * into v_p from mp_payments where id = p_payment and event_id = p_event for update;
  if not found or v_p.status <> 'approved' then raise exception 'Ese pago no está aprobado en Mercado Pago.' using errcode = '22023'; end if;
  select exists (select 1 from recon_items where payment_id = p_payment and status in ('conciliada', 'manual') and not (kind = p_kind and ref_id = p_ref)) into v_exists;
  if v_exists then raise exception 'Ese pago ya está conciliado con otra transacción.' using errcode = '22023'; end if;
  if round(v_p.amount) <> v_amount and length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'El monto no coincide: escribí una nota para dejar constancia.' using errcode = '22023'; end if;
  insert into recon_items (kind, ref_id, event_id, status, payment_id, matched_by, note, checked_at, matched_at, decided_by)
    values (p_kind, p_ref, p_event, case when round(v_p.amount) = v_amount then 'conciliada' else 'manual' end, p_payment, 'manual', nullif(btrim(coalesce(p_note, '')), ''), now(), now(), auth.uid())
    on conflict (kind, ref_id) do update set status = excluded.status, payment_id = excluded.payment_id, matched_by = 'manual', note = excluded.note, checked_at = now(), matched_at = now(), decided_by = auth.uid();
  perform private.audit(p_event, 'conciliacion.manual', case when p_kind = 'barra' then 'bar_sales' else 'orders' end, p_ref::text, jsonb_build_object('pago', p_payment, 'monto', v_amount, 'monto_mp', round(v_p.amount), 'nota', nullif(btrim(coalesce(p_note, '')), '')));
end $$;


--
-- Name: recon_status(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_status(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'ultima', (select jsonb_build_object('hora', started_at, 'ok', ok, 'fuente', source, 'traidos', fetched, 'conciliadas', matched, 'errores', errors, 'mensaje', message)
                 from recon_runs where event_id = p_event order by started_at desc limit 1),
    'ultima_ok', (select started_at from recon_runs where event_id = p_event and ok order by started_at desc limit 1));
end $$;


--
-- Name: recon_unmatched_payments(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_unmatched_payments(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x->>'hora' desc) from (
    select jsonb_build_object('id', m.id, 'hora', coalesce(m.date_approved, m.date_created), 'monto', round(m.amount), 'comision', m.fee, 'neto', m.net,
      'pagador', coalesce(m.payer_name, m.payer_email), 'medio', coalesce(m.payment_method, m.payment_type), 'tipo', m.operation_type, 'detalle', m.description) x
    from mp_payments m
    where m.event_id = p_event and m.status = 'approved' and m.ignored_at is null
      and not exists (select 1 from orders o where o.id::text = m.external_reference)
      and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
      and coalesce(m.date_approved, m.date_created) > now() - interval '7 days'
    order by coalesce(m.date_approved, m.date_created) desc limit 200) q), '[]'::jsonb);
end $$;


--
-- Name: recon_worker_authorize(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_worker_authorize(p_token text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select coalesce(length(p_token) = 64 and extensions.digest(p_token, 'sha256') = extensions.digest(worker_token, 'sha256'), false) from private.recon_state where id = 1
$$;


--
-- Name: recon_worker_events(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recon_worker_events() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(jsonb_agg(e.id), '[]'::jsonb) from events e
   where not e.is_sandbox
     and (e.status in ('en_venta', 'agotado', 'pausada')
          or exists (select 1 from orders o where o.event_id = e.id and o.created_at > now() - interval '7 days')
          or exists (select 1 from bar_sales s where s.event_id = e.id and s.at > now() - interval '7 days'))
$$;


--
-- Name: reconcile_cash(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reconcile_cash(p_entry uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_e cash_ledger;
begin
  select * into v_e from cash_ledger where id = p_entry and kind = 'rendicion' for update;
  if not found or not private.is_owner(v_e.event_id) then raise exception 'Sin permiso'; end if;
  if v_e.reconciled then return; end if;
  update cash_ledger set reconciled = true, reconciled_by = auth.uid() where id = p_entry;
  perform private.audit(v_e.event_id, 'caja.conciliar', 'cash', p_entry::text, jsonb_build_object('monto', v_e.amount));
end $$;


--
-- Name: record_outside_sale(uuid, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_outside_sale(p_type uuid, p_amount integer, p_method text DEFAULT 'otro'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare t ticket_types; s outside_sales; v_id uuid;
begin
  select * into t from ticket_types where id=p_type for update;
  if not found or auth.uid() is null or not private.is_owner(t.event_id) then raise exception 'Solo un dueño puede registrar el cobro.' using errcode='42501'; end if;
  if t.kind<>'mesa' or not t.sold_outside then raise exception 'Primero marcá la mesa como vendida por fuera.' using errcode='22023'; end if;
  if p_amount is null or p_amount<=0 or p_method is null or p_method not in ('otro','efectivo','transferencia') then raise exception 'Revisá el importe cobrado y el medio de pago.' using errcode='22023'; end if;
  select * into s from outside_sales where ticket_type_id=p_type;
  if found and s.amount=p_amount and s.pay_method=p_method then return s.id; end if;
  insert into outside_sales(event_id,ticket_type_id,amount,pay_method,recorded_by)
    values(t.event_id,t.id,p_amount,p_method,auth.uid())
    on conflict(ticket_type_id) do update set amount=excluded.amount,pay_method=excluded.pay_method,
      recorded_by=excluded.recorded_by,updated_at=now() returning id into v_id;
  insert into audit_log(event_id,actor_id,action,entity,entity_id,detail)
    values(t.event_id,auth.uid(),'venta_fuera.cobro_registrado','outside_sales',v_id::text,
      jsonb_build_object('mesa',t.name,'importe',p_amount,'medio',p_method,'importe_anterior',s.amount));
  return v_id;
end $$;


--
-- Name: redeem_benefit(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.redeem_benefit(p_link uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_l benefit_links; v_b benefits; v_p profiles; v_t ticket_types; v_batch batches; v_order uuid; v_ticket tickets; v_w uuid;
begin
  select * into v_l from benefit_links where id = p_link and claimed_by = auth.uid() for update;
  if not found then raise exception 'Este beneficio no es tuyo.' using errcode = '42501'; end if;
  if v_l.revoked then raise exception 'Este beneficio fue anulado.' using errcode = '22023'; end if;
  if v_l.redeemed_at is not null then return jsonb_build_object('ok', true, 'repetido', true, 'order_id', v_l.order_id); end if;
  select * into v_b from benefits where id = v_l.benefit_id;
  select * into v_p from profiles where id = auth.uid();

  if v_b.kind = 'entrada' then
    if regexp_replace(coalesce(v_p.dni, ''), '[^0-9]', '', 'g') !~ '^[0-9]{7,8}$' then
      raise exception 'Completá tu DNI en tu cuenta para sacar la entrada.' using errcode = '22023'; end if;
    select * into v_t from ticket_types where id = v_b.ticket_type_id;
    if v_b.batch_id is not null then
      -- Tanda elegida al regalar: vale aunque todavía no esté a la venta; solo hace falta lugar.
      select * into v_batch from batches where id = v_b.batch_id and sold + reserved + v_b.quantity <= quota for update;
    else
      select * into v_batch from batches where ticket_type_id = v_t.id and sold + reserved + v_b.quantity <= quota order by sort_order limit 1 for update;
    end if;
    if not found then raise exception 'No quedan lugares de % para canjear. Escribinos.', v_t.name using errcode = '22023'; end if;
    v_order := gen_random_uuid();
    insert into orders (id, event_id, buyer_id, buyer_name, buyer_dni, buyer_email, channel, status, subtotal, fees, total,
                        reserved_until, created_by, short_code, pay_method)
    values (v_order, v_l.event_id, auth.uid(), v_p.name, regexp_replace(v_p.dni, '[^0-9]', '', 'g'), v_p.email, 'online', 'pendiente', 0, 0, 0,
            now() + interval '5 minutes', auth.uid(), private.new_short_code(), 'beneficio');
    update batches set reserved = reserved + v_b.quantity where id = v_batch.id;
    insert into order_items (order_id, batch_id, ticket_type_id, quantity, unit_price, unit_fee) values (v_order, v_batch.id, v_t.id, v_b.quantity, 0, 0);
    perform confirm_payment(v_order, 'BENEFICIO-' || v_l.token, true);
    update benefit_links set redeemed_at = now(), order_id = v_order where id = v_l.id;
  elsif v_b.kind = 'saldo' then
    select * into v_ticket from tickets where owner_id = auth.uid() and event_id = v_l.event_id and status = 'valida'
     order by (wallet_id is not null) desc, (pass_id = id) desc limit 1;
    if not found then raise exception 'Primero necesitás una entrada: el saldo se carga en su QR.' using errcode = '22023'; end if;
    v_w := v_ticket.wallet_id;
    if v_w is null then
      insert into wallets (event_id, label, initial, balance) values (v_l.event_id, v_p.name, 0, 0) returning id into v_w;
      update tickets set wallet_id = v_w where pass_id = coalesce(v_ticket.pass_id, v_ticket.id) and wallet_id is null;
    end if;
    update wallets set balance = balance + v_b.amount, initial = initial + v_b.amount where id = v_w;
    insert into wallet_txns (wallet_id, amount, reason, by) values (v_w, v_b.amount, 'ajuste', auth.uid());
    update benefit_links set redeemed_at = now() where id = v_l.id;
  else
    update benefit_links set redeemed_at = now() where id = v_l.id;
  end if;
  perform private.audit(v_l.event_id, 'beneficio.canjear', 'benefit_link', v_l.id::text, jsonb_build_object('tipo', v_b.kind));
  return jsonb_build_object('ok', true, 'kind', v_b.kind, 'order_id', v_order);
end $_$;


--
-- Name: refund_info(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refund_info(p_order uuid, p_actor uuid, p_payment_id text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_pay text; v_attempt payment_attempts;
begin
  select * into v_o from orders where id = p_order;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not exists (select 1 from event_roles r where r.event_id = v_o.event_id and r.user_id = p_actor and r.active and r.role = 'owner') then
    raise exception 'Solo un dueño puede devolver pagos.' using errcode = '42501';
  end if;
  if v_o.channel <> 'online' or v_o.pay_method <> 'mp' then raise exception 'Esta compra no se devuelve por Mercado Pago.' using errcode = '22023'; end if;

  if p_payment_id is null then v_pay := v_o.mp_payment_id; else v_pay := p_payment_id; end if;
  if v_pay is null then
    select provider_payment_id into v_pay from payment_attempts
     where order_id = p_order and provider = 'mercadopago' and status = 'approved'
     order by approved_at desc nulls last, created_at desc limit 1;
  end if;
  if v_pay is null then raise exception 'Esta compra no tiene un pago para devolver.' using errcode = '22023'; end if;
  if v_o.status = 'pagada' and v_pay = v_o.mp_payment_id
     and private.order_has_consumed_value(p_order) then
    raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
  end if;

  select * into v_attempt from payment_attempts
   where provider = 'mercadopago' and provider_payment_id = v_pay and order_id = p_order;
  if found and v_attempt.status in ('refunded', 'charged_back') then
    raise exception 'Este pago ya fue devuelto.' using errcode = '22023';
  end if;
  if not found and v_pay is distinct from v_o.mp_payment_id and not exists (
    select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
      and a.detail->>'mp_payment_id' = v_pay
  ) then raise exception 'Ese pago no pertenece a esta compra.' using errcode = '22023'; end if;
  if exists (select 1 from audit_log a where a.entity = 'orders' and a.entity_id = p_order::text
       and a.action in ('pago.devuelto', 'pago.refunded', 'pago.charged_back') and a.detail->>'mp_payment_id' = v_pay) then
    raise exception 'Este pago ya fue devuelto.' using errcode = '22023';
  end if;
  if v_pay = v_o.mp_payment_id and exists (select 1 from tickets where order_id = p_order and status = 'usada') then
    raise exception 'Una de las entradas ya ingresó: no se puede devolver.' using errcode = '22023';
  end if;
  return jsonb_build_object('payment_id', v_pay, 'status', v_o.status, 'total', coalesce(v_attempt.amount, v_o.total));
end $$;


--
-- Name: refunds_pending(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refunds_pending(p_event uuid) RETURNS TABLE(order_id uuid, payment_id text, motivo text, total integer, buyer_name text, at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select p.order_id, p.provider_payment_id,
         coalesce(a.action, case when o.mp_payment_id is distinct from p.provider_payment_id then 'pago.duplicado' else 'pago.sin_entrada' end),
         round(p.amount)::int, o.buyer_name, coalesce(p.approved_at, p.created_at)
    from payment_attempts p
    join orders o on o.id = p.order_id
    left join lateral (
      select l.action from audit_log l
       where l.entity = 'orders' and l.entity_id = p.order_id::text
         and l.detail->>'mp_payment_id' = p.provider_payment_id
         and l.action in ('pago.sin_cupo', 'pago.monto_distinto', 'pago.duplicado')
       order by l.id desc limit 1
    ) a on true
   where p.event_id = p_event and p.provider = 'mercadopago' and p.status = 'approved'
     and ((o.mp_payment_id is distinct from p.provider_payment_id or o.status not in ('pagada', 'reembolsada')) and not (o.status = 'expirada' and o.mp_payment_id is not distinct from p.provider_payment_id and exists (select 1 from audit_log sv where sv.entity = 'orders' and sv.entity_id = p.order_id::text and sv.action = 'seña.vencida')))
     and exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role = 'owner')
   order by coalesce(p.approved_at, p.created_at);
$$;


--
-- Name: registered_users(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.registered_users(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_sandbox boolean;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  v_sandbox := private.is_sandbox(p_event);
  return coalesce((
    with people as (
      select p.id, p.name, coalesce(p.email, u.email) email, p.dni, p.phone, p.birth_date, p.marketing_opt_in,
             coalesce(u.created_at, p.created_at) created, u.last_sign_in_at, u.email_confirmed_at
        from profiles p join auth.users u on u.id = p.id
       where case when v_sandbox then exists (select 1 from sandbox_accounts s where s.user_id = p.id and s.event_id = p_event)
                  else not exists (select 1 from sandbox_accounts s where s.user_id = p.id) end
    ), ord as (
      select buyer_id id, count(*) filter (where status = 'pagada') paid, coalesce(sum(total) filter (where status = 'pagada'), 0) spent,
             max(paid_at) filter (where status = 'pagada') last_paid, count(*) filter (where status = 'pendiente') pending,
             count(*) filter (where status in ('reembolsada', 'anulada')) refunded,
             -- Cornudo o infiel: lo que eligió en su última compra pagada (si no pagó, en la última que empezó).
             (array_agg(vibe order by (status = 'pagada') desc, created_at desc) filter (where vibe is not null))[1] vibe
        from orders where event_id = p_event and buyer_id is not null group by 1
    ), tix as (
      select t.owner_id id, count(*) live, count(*) filter (where t.status = 'usada') used,
             jsonb_agg(jsonb_build_object('tipo', coalesce(tt.name, 'Entrada'), 'estado', t.status, 'titular', t.holder_name) order by tt.name, t.holder_name) list
        from tickets t left join ticket_types tt on tt.id = t.ticket_type_id
       where t.event_id = p_event and t.owner_id is not null and t.status <> 'anulada' group by 1
    ), wal as (
      -- Un grupo comparte la billetera: se cuenta una sola vez.
      select owner_id id, sum(balance) balance from (
        select distinct t.owner_id, w.id, w.balance from tickets t join wallets w on w.id = t.wallet_id
         where t.event_id = p_event and t.owner_id is not null and t.status <> 'anulada') x group by 1
    ), gifts as (
      select l.claimed_by id, count(*) n, jsonb_agg(b.title order by l.claimed_at) titles
        from benefit_links l join benefits b on b.id = l.benefit_id
       where l.event_id = p_event and l.claimed_by is not null and not l.revoked group by 1
    ), roles as (
      select user_id id, jsonb_agg(role order by role) list from event_roles
       where event_id = p_event and active and role <> 'cliente' group by 1
    ), visits as (
      select user_id id, max(at) last_seen, count(*) filter (where kind = 'vista') views
        from page_events where event_id = p_event and user_id is not null group by 1
    )
    select jsonb_agg(jsonb_build_object(
      'id', pe.id, 'nombre', pe.name, 'email', pe.email, 'dni', pe.dni, 'telefono', pe.phone, 'nacimiento', pe.birth_date,
      'novedades', coalesce(pe.marketing_opt_in, false), 'alta', pe.created, 'ultimo_ingreso', pe.last_sign_in_at,
      'verificado', pe.email_confirmed_at is not null,
      'compras', coalesce(o.paid, 0), 'gastado', coalesce(o.spent, 0), 'ultima_compra', o.last_paid,
      'pendientes', coalesce(o.pending, 0), 'devueltas', coalesce(o.refunded, 0), 'bando', o.vibe,
      'entradas', coalesce(t.live, 0), 'adentro', coalesce(t.used, 0), 'detalle', coalesce(t.list, '[]'::jsonb),
      'saldo', w.balance, 'regalos', coalesce(g.n, 0), 'regalos_detalle', coalesce(g.titles, '[]'::jsonb),
      'roles', coalesce(r.list, '[]'::jsonb),
      'bloqueado', pe.dni is not null and exists (select 1 from blacklist bl where bl.event_id = p_event and bl.dni = pe.dni),
      'ultima_visita', v.last_seen, 'vistas', coalesce(v.views, 0)
    ) order by pe.created desc)
      from people pe left join ord o on o.id = pe.id left join tix t on t.id = pe.id left join wal w on w.id = pe.id
      left join gifts g on g.id = pe.id left join roles r on r.id = pe.id left join visits v on v.id = pe.id
  ), '[]'::jsonb);
end $$;


--
-- Name: regret_request(uuid, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.regret_request(p_event uuid, p_name text, p_dni text, p_email text, p_order text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_dni text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_ref text := nullif(left(btrim(coalesce(p_order, '')), 80), '');
  v_order orders;
  v_starts timestamptz;
  v_code text;
  v_in_term boolean := true;
begin
  select starts_at into v_starts from events where id = p_event;
  if not found then raise exception 'Evento inexistente.' using errcode = '22023'; end if;
  if length(v_name) < 3 or length(v_name) > 120 then raise exception 'Escribí tu nombre y apellido.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' or length(v_email) > 200 then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  -- Límite anti-abuso: 3 pedidos por mail o DNI por día.
  if (select count(*) from regret_requests where event_id = p_event and (email = v_email or dni = v_dni) and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Ya recibimos tu pedido. Si necesitás otro, probá mañana.' using errcode = '54000';
  end if;
  -- La compra más reciente pagada online con ese mail y DNI (si el número de compra coincide, esa).
  select o.* into v_order from orders o
   where o.event_id = p_event and o.status = 'pagada' and lower(o.buyer_email) = v_email
     and regexp_replace(coalesce(o.buyer_dni, ''), '[^0-9]', '', 'g') = v_dni
   order by (v_ref is not null and o.id::text ilike v_ref || '%') desc, o.created_at desc limit 1;
  -- Plazo legal: 10 días corridos desde la compra y al menos 24 h antes de la fiesta.
  if v_order.id is not null then
    v_in_term := coalesce(v_order.paid_at, v_order.created_at) > now() - interval '10 days' and v_starts - interval '24 hours' > now();
  else
    v_in_term := v_starts - interval '24 hours' > now();
  end if;
  loop
    v_code := 'ARR-' || upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
    exit when not exists (select 1 from regret_requests where code = v_code);
  end loop;
  insert into regret_requests (code, event_id, name, dni, email, order_ref, order_id, in_term)
  values (v_code, p_event, v_name, v_dni, v_email, v_ref, v_order.id, v_in_term);
  perform private.audit(p_event, 'arrepentimiento.pedido', 'regret', v_code, jsonb_build_object('compra', v_order.id));
  return jsonb_build_object('code', v_code, 'at', now());
end $_$;


--
-- Name: regret_resolve(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.regret_resolve(p_id uuid, p_status text, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_ev uuid;
begin
  if p_status not in ('resuelto', 'rechazado', 'pendiente') then raise exception 'Estado inválido.' using errcode = '22023'; end if;
  select event_id into v_ev from regret_requests where id = p_id;
  if v_ev is null or v_ev not in (select private.my_owned_events()) then raise exception 'Solo un dueño puede resolverlo.' using errcode = '42501'; end if;
  update regret_requests set status = p_status, note = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
    resolved_at = case when p_status = 'pendiente' then null else now() end,
    resolved_by = case when p_status = 'pendiente' then null else auth.uid() end
   where id = p_id;
  perform private.audit(v_ev, 'arrepentimiento.' || p_status, 'regret', p_id::text, '{}'::jsonb);
end $$;


--
-- Name: reject_transfer(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reject_transfer(p_order uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders;
begin
  select * into v_o from orders where id = p_order;
  if not found or v_o.pay_method <> 'transferencia' then raise exception 'No es una compra por transferencia.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede rechazar transferencias.' using errcode = '42501'; end if;
  if v_o.status = 'pendiente' then perform confirm_payment(p_order, null, false); end if;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'transferencia.rechazada', 'orders', p_order::text, '{}'::jsonb);
end $$;


--
-- Name: release_order_refund(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.release_order_refund(p_order uuid, p_payment_id text, p_token uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_o orders;
begin
  select * into v_o from orders where id = p_order for update;
  if not found or v_o.status <> 'pagada' then return false; end if;
  if exists (select 1 from payment_attempts where order_id = p_order
       and provider = 'mercadopago' and provider_payment_id = p_payment_id
       and status in ('refunded', 'charged_back')) then return false; end if;
  delete from order_refund_reservations
   where order_id = p_order and payment_id = p_payment_id and token = p_token and state = 'pending';
  return found;
end $$;


--
-- Name: remove_guest(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.remove_guest(p_guest uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_g guest_list;
begin
  select * into v_g from guest_list where id = p_guest for update;
  if not found then raise exception 'Esa persona no está en la lista.' using errcode = '22023'; end if;
  if not (v_g.promoter_id = auth.uid() or private.is_owner(v_g.event_id)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_g.removed_at is not null then return; end if;
  if v_g.checked_in_at is not null then raise exception 'Ya ingresó: no se puede sacar de la lista.' using errcode = '22023'; end if;
  -- Baja lógica (no se borra: queda en el historial y se puede volver a agregar).
  update guest_list set removed_at = now() where id = p_guest;
  perform private.audit(v_g.event_id, 'lista.sacar', 'guest', p_guest::text, jsonb_build_object('nombre', v_g.name));
end $$;


--
-- Name: reorder_ticket_types(uuid, uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reorder_ticket_types(p_event uuid, p_ids uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'No hay entradas para ordenar.' using errcode = '22023'; end if;
  if (select count(distinct x) from unnest(p_ids) x) <> array_length(p_ids, 1) then raise exception 'Hay una entrada repetida.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_ids) x where not exists (select 1 from ticket_types t where t.id = x and t.event_id = p_event)) then
    raise exception 'Una de las entradas no es de este evento.' using errcode = '22023';
  end if;
  update ticket_types t set sort_order = o.n * 10
    from unnest(p_ids) with ordinality as o(id, n)
   where t.id = o.id and t.sort_order is distinct from o.n * 10;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), 'entradas.orden', 'ticket_types', p_event::text,
          jsonb_build_object('orden', (select jsonb_agg(t.name order by o.n) from unnest(p_ids) with ordinality as o(id, n) join ticket_types t on t.id = o.id)));
end $$;


--
-- Name: report_event_device(uuid, text, text, text, integer, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.report_event_device(p_event uuid, p_device text, p_area text, p_station text, p_pending integer, p_confirm boolean DEFAULT false) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if (select auth.uid()) is null or p_area is null or p_area not in ('puerta', 'barra')
      or not (private.is_owner(p_event) or private.has_role(p_event, p_area::public.app_role)) then
    raise exception 'Sin permiso.' using errcode = '42501';
  end if;
  if p_device is null or length(p_device) not between 1 and 80 or p_pending is null or p_pending < 0 or (p_confirm and p_pending <> 0) then
    raise exception 'La cola todavía requiere revisión.' using errcode = '22023';
  end if;
  insert into private.event_devices as d (event_id, user_id, device, area, station, pending, confirmed_at)
    values (p_event, (select auth.uid()), p_device, p_area, left(coalesce(p_station, ''), 80), p_pending,
      case when p_confirm then now() end)
  on conflict (event_id, user_id, device, area) do update set
    station = excluded.station, pending = excluded.pending, seen_at = now(),
    confirmed_at = case when excluded.pending > 0 then null else coalesce(excluded.confirmed_at, d.confirmed_at) end;
end $$;


--
-- Name: report_transfer(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.report_transfer(p_order uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  update orders set transfer_reported_at = coalesce(transfer_reported_at, now())
   where id = p_order and buyer_id = auth.uid() and pay_method = 'transferencia' and status = 'pendiente';
  if not found then raise exception 'No encontramos esa compra pendiente.' using errcode = '22023'; end if;
end $$;


--
-- Name: resend_ticket_mail(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resend_ticket_mail(p_ticket uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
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


--
-- Name: reserve_order_refund(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reserve_order_refund(p_order uuid, p_actor uuid, p_payment_id text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_info jsonb; v_token uuid;
begin
  select * into v_o from orders where id = p_order for update;
  v_info := public.refund_info(p_order, p_actor, p_payment_id);
  if v_o.status = 'pagada' and v_o.mp_payment_id = v_info->>'payment_id' then
    if exists (select 1 from order_refund_reservations where order_id = p_order) then
      raise exception 'Esta compra tiene una devolución en curso o requiere liquidación manual.' using errcode = '22023';
    end if;
    insert into order_refund_reservations(order_id, payment_id)
    values (p_order, v_o.mp_payment_id) returning token into v_token;
  end if;
  return v_info || jsonb_build_object('reservation_token', v_token);
end $$;


--
-- Name: revoke_benefit_link(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.revoke_benefit_link(p_link uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_ev uuid;
begin
  select event_id into v_ev from benefit_links where id = p_link;
  if v_ev is null or not private.is_owner(v_ev) then raise exception 'Solo un dueño puede anular beneficios.' using errcode = '42501'; end if;
  update benefit_links set revoked = true where id = p_link and redeemed_at is null;
  perform private.audit(v_ev, 'beneficio.anular', 'benefit_link', p_link::text, '{}'::jsonb);
end $$;


--
-- Name: sales_link_preview(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sales_link_preview(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_l sales_links; v_code text;
begin
select * into v_l from sales_links where token=p_token;
if not found or v_l.expires_at<=now() or v_l.order_id is not null then raise exception 'Este link vencio o ya fue utilizado. Pedi uno nuevo.'; end if;
select p.slug into v_code from promoters p where p.event_id=v_l.event_id and p.user_id=v_l.promoter_id and p.can_sell;
if not found then raise exception 'Esta publica tiene las ventas deshabilitadas. Pedi otro link.' using errcode='42501'; end if;
return jsonb_build_object('token',v_l.token,'total',v_l.full_total,'payNow',v_l.pay_now,'balance',v_l.full_total-v_l.pay_now,'items',v_l.items,'promoterCode',v_code);
end $$;


--
-- Name: sandbox_current(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sandbox_current() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select id from events where is_sandbox and sandbox_closed_at is null order by created_at desc limit 1
$$;


--
-- Name: sandbox_mark_paid(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sandbox_mark_paid(p_order uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare o orders;
begin
  select * into o from orders where id = p_order;
  if not found or not private.is_sandbox(o.event_id) then raise exception 'Solo en la fiesta de prueba.' using errcode = '42501'; end if;
  if auth.uid() is null or not private.is_owner(o.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if o.status <> 'pendiente' then raise exception 'Esa compra no está pendiente.' using errcode = '22023'; end if;
  perform confirm_payment(p_order, 'PRUEBA-' || left(replace(gen_random_uuid()::text, '-', ''), 10), true);
end $$;


--
-- Name: sandbox_overview(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sandbox_overview(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) or not private.is_sandbox(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'usuarios', coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'email', a.email, 'password', a.password, 'nombre', a.name, 'rol', a.role, 'creado', a.created_at) order by a.created_at desc)
      from sandbox_accounts a where a.event_id = p_event), '[]'::jsonb),
    'mails', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'tipo', m.kind, 'para', m.to_email, 'hora', m.created_at, 'orden', m.order_id) order by m.created_at desc)
      from (select * from mail_outbox where event_id = p_event order by created_at desc limit 100) m), '[]'::jsonb),
    'pendientes', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'codigo', o.short_code, 'comprador', o.buyer_name, 'medio', o.pay_method, 'total', o.total, 'hora', o.created_at,
        'transferencia_avisada', o.transfer_reported_at is not null) order by o.created_at desc)
      from orders o where o.event_id = p_event and o.status = 'pendiente'), '[]'::jsonb),
    'cupones', coalesce((select jsonb_agg(jsonb_build_object('codigo', c.code, 'tipo', c.kind, 'valor', c.value, 'usos', c.uses, 'maximo', c.max_uses, 'activo', c.active) order by c.code)
      from coupons c where c.event_id = p_event), '[]'::jsonb),
    'regalos', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'titulo', b.title, 'tipo', b.kind,
        'libres', coalesce((select jsonb_agg(l.token order by l.created_at) from benefit_links l where l.benefit_id = b.id and not l.revoked and l.claimed_by is null), '[]'::jsonb)) order by b.created_at)
      from benefits b where b.event_id = p_event), '[]'::jsonb),
    'bloqueados', coalesce((select jsonb_agg(jsonb_build_object('dni', x.dni, 'nombre', x.name) order by x.name) from blacklist x where x.event_id = p_event), '[]'::jsonb));
end $$;


--
-- Name: sandbox_qr_list(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sandbox_qr_list(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) or not private.is_sandbox(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', t.id, 'clave', private.qr_key(s.secret), 'nombre', t.holder_name, 'dni', t.holder_dni,
        'tipo', tt.name, 'clase', tt.kind, 'estado', t.status, 'entro', t.used_at,
        'personas', (select count(*) from tickets g where coalesce(g.pass_id, g.id) = t.id),
        'adentro', (select count(*) from tickets g where coalesce(g.pass_id, g.id) = t.id and g.status = 'usada'),
        'saldo', w.balance,
        'bloqueado', exists (select 1 from blacklist b where b.event_id = t.event_id and b.dni = t.holder_dni))
      order by o.created_at, t.id)
      from tickets t
      join ticket_secrets s on s.ticket_id = t.id
      join ticket_types tt on tt.id = t.ticket_type_id
      join orders o on o.id = t.order_id
      left join wallets w on w.id = t.wallet_id
     where t.event_id = p_event and coalesce(t.pass_id, t.id) = t.id), '[]'::jsonb);
end $$;


--
-- Name: sandbox_register_account(uuid, uuid, text, text, text, text, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sandbox_register_account(p_event uuid, p_user uuid, p_email text, p_password text, p_name text, p_role text, p_dni text, p_actor uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not private.is_sandbox(p_event) then raise exception 'Solo en la fiesta de prueba.' using errcode = '42501'; end if;
  if p_role not in ('cliente', 'puerta', 'barra', 'rrpp', 'organizador', 'owner') then raise exception 'Rol inválido.' using errcode = '22023'; end if;
  insert into sandbox_accounts (user_id, event_id, email, password, name, role, created_by) values (p_user, p_event, p_email, p_password, p_name, p_role, p_actor);
  update profiles set name = p_name, dni = p_dni where id = p_user;
  if p_role <> 'cliente' then
    insert into event_roles (user_id, event_id, role, active) values (p_user, p_event, p_role::app_role, true)
      on conflict (user_id, event_id, role) do update set active = true;
  end if;
  if p_role = 'rrpp' then
    insert into promoters (user_id, event_id, code, slug, guest_quota, cash_limit, can_sell)
    values (p_user, p_event, upper(left(replace(p_user::text, '-', ''), 6)), 'prueba-' || left(replace(p_user::text, '-', ''), 6), 0, 0, true)
    on conflict do nothing;
  end if;
end $$;


--
-- Name: sandbox_reset(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sandbox_reset(p_from uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  v_src events; v_ev uuid := gen_random_uuid(); t ticket_types; b batches; p bar_products; v_new uuid;
  m_type jsonb := '{}'; m_batch jsonb := '{}'; m_prod jsonb := '{}';
  v_benefit benefits; v_bid uuid; v_type uuid; v_product uuid; i int;
begin
  if auth.uid() is null or not private.is_owner(p_from) then raise exception 'Solo un dueño puede armar la fiesta de prueba.' using errcode = '42501'; end if;
  select * into v_src from events where id = p_from;
  if v_src.is_sandbox then raise exception 'Reiniciala desde la fiesta real.' using errcode = '22023'; end if;
  update events set sandbox_closed_at = now() where is_sandbox and sandbox_closed_at is null;
  insert into events (id, name, starts_at, venue, address, capacity, doors_open, min_age, status, settings, is_sandbox)
  values (v_ev, 'PRUEBA · ' || v_src.name, v_src.starts_at, v_src.venue, v_src.address, v_src.capacity, v_src.doors_open, v_src.min_age, 'en_venta',
          coalesce(v_src.settings, '{}'::jsonb) - 'site_gate_enabled' - 'site_gate_until' - 'sale_opens_at' - 'archived_types', true);

  -- Catálogo (cupos en cero) y carta, anotando qué id nuevo corresponde a cada viejo.
  for t in select * from ticket_types where event_id = p_from and archived_at is null order by sort_order loop
    v_new := gen_random_uuid(); m_type := m_type || jsonb_build_object(t.id, v_new);
    insert into ticket_types select (jsonb_populate_record(null::ticket_types, to_jsonb(t) || jsonb_build_object('id', v_new, 'event_id', v_ev, 'sold_outside', false))).*;
    for b in select * from batches where ticket_type_id = t.id loop
      m_batch := m_batch || jsonb_build_object(b.id, gen_random_uuid());
      insert into batches select (jsonb_populate_record(null::batches, to_jsonb(b) || jsonb_build_object('id', m_batch->>b.id::text, 'ticket_type_id', v_new, 'sold', 0, 'reserved', 0))).*;
    end loop;
  end loop;
  for p in select * from bar_products where event_id = p_from loop
    m_prod := m_prod || jsonb_build_object(p.id, gen_random_uuid());
    insert into bar_products select (jsonb_populate_record(null::bar_products, to_jsonb(p) || jsonb_build_object('id', m_prod->>p.id::text, 'event_id', v_ev))).*;
  end loop;
  -- Lo que nos sale cada bebida cerrada, para ver la ganancia también en la prueba.
  insert into bar_product_costs (product_id, event_id, unit_cost)
    select (m_prod->>c.product_id::text)::uuid, v_ev, c.unit_cost from bar_product_costs c where c.event_id = p_from and m_prod ? c.product_id::text;
  insert into event_roles (user_id, event_id, role, active)
    select distinct r.user_id, v_ev, 'owner'::app_role, true from event_roles r where r.event_id = p_from and r.role = 'owner' and r.active;

  -- Códigos de descuento reales (sin usos) y comisiones/objetivos generales (no los de cada pública real).
  insert into coupons select (jsonb_populate_record(null::coupons, to_jsonb(c) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev, 'uses', 0, 'promoter_id', null))).*
    from coupons c where c.event_id = p_from;
  insert into commission_rules select (jsonb_populate_record(null::commission_rules, to_jsonb(r) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
      'ticket_type_id', m_type->>r.ticket_type_id::text, 'batch_id', m_batch->>r.batch_id::text))).*
    from commission_rules r where r.event_id = p_from and r.promoter_id is null
      and (r.ticket_type_id is null or m_type ? r.ticket_type_id::text) and (r.batch_id is null or m_batch ? r.batch_id::text);
  insert into promoter_goals select (jsonb_populate_record(null::promoter_goals, to_jsonb(g) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
      'reward_ticket_type_id', m_type->>g.reward_ticket_type_id::text))).*
    from promoter_goals g where g.event_id = p_from and g.promoter_id is null
      and (g.reward_ticket_type_id is null or m_type ? g.reward_ticket_type_id::text);
  insert into blacklist (event_id, dni, name, reason, at, "by")
    select v_ev, dni, name, reason, at, auth.uid() from blacklist where event_id = p_from;

  -- Regalos reales: los mismos, con 3 links nuevos sin usar cada uno.
  for v_benefit in select * from benefits where event_id = p_from
      and (ticket_type_id is null or m_type ? ticket_type_id::text) and (product_id is null or m_prod ? product_id::text) loop
    insert into benefits select (jsonb_populate_record(null::benefits, to_jsonb(v_benefit) || jsonb_build_object('id', gen_random_uuid(), 'event_id', v_ev,
        'ticket_type_id', m_type->>v_benefit.ticket_type_id::text, 'product_id', m_prod->>v_benefit.product_id::text, 'claim_until', null))).*
      returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end loop;

  -- Ejemplos para probar.
  insert into coupons (event_id, code, kind, value, max_uses, uses) values
    (v_ev, 'PRUEBA10', 'porcentaje', 10, 100, 0),
    (v_ev, 'PRUEBA50', 'porcentaje', 50, 5, 0),
    (v_ev, 'MENOS5000', 'monto', 5000, 50, 0),
    (v_ev, 'AGOTADO', 'porcentaje', 20, 1, 1),
    (v_ev, 'MALA' || upper(substr(md5(gen_random_uuid()::text), 1, 4)), 'porcentaje', 15, 20, 0)
  on conflict (event_id, code) do nothing;
  select id into v_type from ticket_types where event_id = v_ev and active and coalesce(sector, 'comun') = 'comun' order by sort_order limit 1;
  select id into v_product from bar_products where event_id = v_ev order by name limit 1;
  if v_type is not null then
    insert into benefits (event_id, title, kind, ticket_type_id, quantity, note) values (v_ev, 'Prueba · entrada de regalo', 'entrada', v_type, 1, 'Ejemplo del entorno de pruebas') returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end if;
  insert into benefits (event_id, title, kind, amount, note) values (v_ev, 'Prueba · $10.000 de saldo en la barra', 'saldo', 10000, 'Ejemplo del entorno de pruebas') returning id into v_bid;
  for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  if v_product is not null then
    insert into benefits (event_id, title, kind, product_id, quantity, note) values (v_ev, 'Prueba · producto de la barra', 'producto', v_product, 1, 'Ejemplo del entorno de pruebas') returning id into v_bid;
    for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  end if;
  insert into benefits (event_id, title, kind, pct, note) values (v_ev, 'Prueba · 20% de descuento en la barra', 'descuento', 20, 'Ejemplo del entorno de pruebas') returning id into v_bid;
  for i in 1 .. 3 loop insert into benefit_links (benefit_id, event_id) values (v_bid, v_ev); end loop;
  insert into blacklist (event_id, dni, name, reason, "by") values (v_ev, '11111111', 'Persona bloqueada (ejemplo)', 'Ejemplo para probar la puerta y la compra', auth.uid())
    on conflict (event_id, dni) do nothing;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_from, auth.uid(), 'prueba.reiniciar', 'events', v_ev::text, jsonb_build_object('fiesta_de_prueba', v_ev));
  return v_ev;
end $_$;


--
-- Name: sandbox_simulate_payment(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sandbox_simulate_payment(p_order uuid, p_approved boolean) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare o orders;
begin
  select * into o from orders where id = p_order;
  if not found or not private.is_sandbox(o.event_id) then raise exception 'Solo se simulan pagos de la fiesta de prueba.' using errcode = '42501'; end if;
  if auth.uid() is null or (o.buyer_id is distinct from auth.uid() and not private.is_owner(o.event_id)) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return confirm_mp_payment(p_order, 'PRUEBA-' || left(replace(gen_random_uuid()::text, '-', ''), 10), case when p_approved then 'approved' else 'rejected' end, o.total, 'ARS');
end $$;


--
-- Name: set_bar_lead(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_bar_lead(p_event uuid, p_user uuid, p_lead boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update event_roles set bar_lead = coalesce(p_lead, false) where user_id = p_user and event_id = p_event and role = 'barra' and active;
  if not found then raise exception 'Esa persona no tiene el acceso de Barra.' using errcode = '22023'; end if;
  perform private.audit(p_event, 'barra.encargado', 'event_roles', p_user::text, jsonb_build_object('encargado', coalesce(p_lead, false)));
end $$;


--
-- Name: set_bar_product_cost(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_bar_product_cost(p_product uuid, p_cost integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_ev uuid; v_name text; v_old int;
begin
  select event_id, name into v_ev, v_name from bar_products where id = p_product;
  if v_ev is null then raise exception 'Ese producto no existe.' using errcode = '22023'; end if;
  if auth.uid() is null or not private.is_owner(v_ev) then raise exception 'Solo un dueño puede cargar costos.' using errcode = '42501'; end if;
  if p_cost is not null and (p_cost < 0 or p_cost > 100000000) then raise exception 'Revisá el costo.' using errcode = '22023'; end if;
  select unit_cost into v_old from bar_product_costs where product_id = p_product;
  insert into bar_product_costs (product_id, event_id, unit_cost) values (p_product, v_ev, p_cost)
    on conflict (product_id) do update set unit_cost = excluded.unit_cost, updated_at = now(), updated_by = auth.uid();
  perform private.audit(v_ev, 'barra.costo', 'bar_product', p_product::text, jsonb_build_object('producto', v_name, 'antes', v_old, 'ahora', p_cost));
end $$;


--
-- Name: set_bar_stock_tracking(uuid, uuid, boolean, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_bar_stock_tracking(p_event uuid, p_product uuid, p_track boolean, p_units integer DEFAULT 1) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_units is null or p_units not between 1 and 24 then raise exception 'Las unidades por venta van de 1 a 24.' using errcode = '22023'; end if;
  update bar_products set track_stock = coalesce(p_track, false), stock_units = p_units where id = p_product and event_id = p_event;
  if not found then raise exception 'Ese producto no existe.' using errcode = '22023'; end if;
  perform private.audit(p_event, 'barra.inventario_producto', 'bar_products', p_product::text, jsonb_build_object('se_cuenta', coalesce(p_track, false), 'unidades', p_units));
end $$;


--
-- Name: set_order_preference(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_order_preference(p_order uuid, p_preference text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  update orders set mp_preference_id = p_preference where id = p_order and status = 'pendiente';
$$;


--
-- Name: set_order_transfer(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_order_transfer(p_order uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_s jsonb;
begin
  select * into v_o from orders where id = p_order and status = 'pendiente' for update;
  if not found then raise exception 'Compra inexistente.' using errcode = '22023'; end if;
  select settings into v_s from events where id = v_o.event_id;
  if coalesce(v_s->>'transfer_alias', '') = '' then raise exception 'El pago por transferencia todavía no está habilitado.' using errcode = '22023'; end if;
  update orders set pay_method = 'transferencia',
         reserved_until = now() + make_interval(mins => coalesce((v_s->>'transfer_reservation_minutes')::int, 120))
   where id = p_order returning * into v_o;
  return jsonb_build_object('code', v_o.short_code, 'total', v_o.total, 'reserved_until', v_o.reserved_until,
    'alias', v_s->>'transfer_alias', 'holder', v_s->>'transfer_holder', 'bank', v_s->>'transfer_bank', 'cbu', v_s->>'transfer_cbu');
end $$;


--
-- Name: set_sale_status(uuid, text, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_sale_status(p_event uuid, p_status text, p_opens_at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not private.is_owner(p_event) then raise exception 'Solo un dueño puede abrir o cerrar la venta.' using errcode = '42501'; end if;
  if (select status::text from events where id = p_event) = 'finalizado' then raise exception 'El evento ya esta finalizado: no se puede reabrir la venta.' using errcode = '22023'; end if;
  if p_status = 'en_venta' then
    update events set status = 'en_venta', settings = settings - 'sale_opens_at' where id = p_event;
  elsif p_status = 'pausada' then
    update events set status = 'pausada', settings = settings - 'sale_opens_at' where id = p_event;
  elsif p_status = 'programada' then
    if p_opens_at is null or p_opens_at <= now() then raise exception 'Elegí un día y hora que no haya pasado.' using errcode = '22023'; end if;
    update events set settings = settings || jsonb_build_object('sale_opens_at', p_opens_at) where id = p_event;
  else
    raise exception 'Estado inválido.' using errcode = '22023';
  end if;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (p_event, auth.uid(), 'venta.' || p_status, 'event', p_event::text, jsonb_build_object('abre', p_opens_at));
end $$;


--
-- Name: set_sold_outside(uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_sold_outside(p_type uuid, p_on boolean, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_t ticket_types;
begin
  select * into v_t from ticket_types where id = p_type for update;
  if not found then raise exception 'No existe esa mesa.' using errcode = '22023'; end if;
  if auth.uid() is null or not private.is_owner(v_t.event_id) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if v_t.kind::text <> 'mesa' then raise exception 'Solo las mesas se pueden marcar como vendidas por fuera.' using errcode = '22023'; end if;
  if p_on and exists (select 1 from order_items i join orders o on o.id = i.order_id
                       where i.ticket_type_id = p_type and o.status in ('pendiente', 'pagada') and coalesce(o.pay_method, '') <> 'beneficio') then
    raise exception 'Esa mesa ya tiene una compra en la web: no hace falta marcarla.' using errcode = '22023';
  end if;
  if v_t.sold_outside = p_on then return; end if;
  update ticket_types set sold_outside = p_on where id = p_type;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_t.event_id, auth.uid(), case when p_on then 'mesa.vendida_por_fuera' else 'mesa.a_la_venta' end, 'ticket_types', p_type::text,
          jsonb_build_object('mesa', v_t.name, 'nota', nullif(btrim(coalesce(p_note, '')), '')));
end $$;


--
-- Name: settle_order_balance(uuid, integer, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.settle_order_balance(p_order uuid, p_amount integer, p_method text, p_reference text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_due int;
begin
  select * into v_o from orders where id=p_order for update;
  if not found or not private.is_owner(v_o.event_id) then raise exception 'Solo un Owner puede registrar el saldo.' using errcode='42501'; end if;
  if v_o.status<>'pagada' or v_o.contract_total is null then raise exception 'Primero hay que confirmar la seña.'; end if;
  v_due := v_o.contract_total-v_o.total-v_o.balance_paid;
  if v_due=0 then return; end if;
  if p_amount is distinct from v_due or p_method not in ('efectivo','transferencia') or nullif(btrim(p_reference),'') is null then raise exception 'Indicá el saldo exacto, medio y comprobante del cobro.'; end if;
  update orders set balance_paid=balance_paid+v_due,balance_pay_method=p_method,balance_paid_at=now() where id=p_order;
  perform private.issue_settled_order(p_order);
  perform private.mail_enqueue(v_o.event_id,'compra',v_o.buyer_email,p_order,null,'compra:'||p_order);
  perform private.audit(v_o.event_id,'seña.saldo_cobrado','orders',p_order::text,jsonb_build_object('monto',v_due,'medio',p_method,'comprobante',btrim(p_reference)));
end $$;


--
-- Name: site_analytics(uuid, timestamp with time zone, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.site_analytics(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_out jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  with team as (
    select distinct pe.visitor from page_events pe
      join event_roles r on r.user_id = pe.user_id and r.event_id = p_event and r.role <> 'cliente'
     where pe.event_id = p_event
  ), ev as (
    select pe.* from page_events pe
     where pe.event_id = p_event and (p_from is null or pe.at >= p_from) and (p_to is null or pe.at < p_to)
       and not exists (select 1 from team t where t.visitor = pe.visitor)
  ), first_view as (
    -- De dónde llegó cada visita: la primera página que vio en esa sesión.
    select distinct on (session) session, visitor, device, source, referrer, path from ev where kind = 'vista' order by session, at
  ), buyers as (
    select count(*) n, count(distinct coalesce(buyer_id::text, buyer_dni)) people from orders
     where event_id = p_event and status = 'pagada' and (p_from is null or paid_at >= p_from) and (p_to is null or paid_at < p_to)
  )
  select jsonb_build_object(
    'visitantes', (select count(distinct visitor) from ev),
    'sesiones', (select count(distinct session) from ev),
    'vistas', (select count(*) from ev where kind = 'vista'),
    'clics', (select count(*) from ev where kind = 'clic'),
    'con_cuenta', (select count(distinct user_id) from ev where user_id is not null),
    'en_vivo', (select count(distinct visitor) from page_events pe where pe.event_id = p_event and pe.at > now() - interval '5 minutes'
                  and not exists (select 1 from team t where t.visitor = pe.visitor)),
    'serie', coalesce((select jsonb_agg(jsonb_build_object('t', t, 'visitantes', v, 'vistas', n) order by t) from (
        select private.bucket_of(at, p_bucket) t, count(distinct visitor) v, count(*) filter (where kind = 'vista') n
          from ev group by 1) x), '[]'::jsonb),
    'paginas', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'vistas', n, 'visitantes', v) order by n desc, path) from (
        select path, count(*) n, count(distinct visitor) v from ev where kind = 'vista' group by 1 order by 2 desc limit 30) x), '[]'::jsonb),
    'clics_top', coalesce((select jsonb_agg(jsonb_build_object('target', target, 'section', section, 'path', path, 'clics', n, 'visitantes', v) order by n desc, target) from (
        select coalesce(target, 'Sin nombre') target, section, path, count(*) n, count(distinct visitor) v from ev where kind = 'clic'
         group by 1, 2, 3 order by 4 desc limit 60) x), '[]'::jsonb),
    'scroll', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'hasta', hasta, 'visitantes', v) order by path, hasta) from (
        select path, target::int hasta, count(distinct visitor) v from ev where kind = 'scroll' and target in ('25', '50', '75', '100')
         group by 1, 2) x), '[]'::jsonb),
    'fuentes', coalesce((select jsonb_agg(jsonb_build_object('fuente', f, 'visitas', n) order by n desc, f) from (
        select coalesce(source, referrer, 'Directo') f, count(*) n from first_view group by 1 order by 2 desc limit 20) x), '[]'::jsonb),
    'entradas', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'visitas', n) order by n desc, path) from (
        select path, count(*) n from first_view group by 1 order by 2 desc limit 10) x), '[]'::jsonb),
    'dispositivos', coalesce((select jsonb_object_agg(coalesce(device, 'otro'), n) from (
        select device, count(distinct visitor) n from first_view group by 1) x), '{}'::jsonb),
    'embudo', jsonb_build_object(
      'entraron', (select count(distinct visitor) from ev),
      'eligieron', (select count(distinct visitor) from ev where kind = 'clic' and (target ilike 'Agregar%' or target ilike 'Reservar%')),
      'checkout', (select count(distinct visitor) from ev where kind = 'vista' and path like '/checkout%'),
      'compras', (select n from buyers),
      'compradores', (select people from buyers))
  ) into v_out;
  return v_out;
end $$;


--
-- Name: split_pass(uuid, integer, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.split_pass(p_pass uuid, p_count integer, p_to_email text, p_to_name text, p_to_dni text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_l tickets; v_left int; v_new uuid; v_ids uuid[]; v_to uuid; v_deadline int; v_starts timestamptz;
  v_name text := btrim(coalesce(p_to_name, ''));
  v_dni text := regexp_replace(coalesce(p_to_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_to_email, '')));
begin
  select * into v_l from tickets where id = p_pass and pass_id = p_pass and owner_id = auth.uid() for update;
  if not found then raise exception 'Este grupo no es tuyo.' using errcode = '42501'; end if;
  select coalesce((settings->>'transfer_deadline_hours')::int, 24), starts_at into v_deadline, v_starts from events where id = v_l.event_id;
  if v_starts - make_interval(hours => v_deadline) < now() then
    raise exception 'Ya pasó el límite para repartir (% horas antes de la fiesta).', v_deadline using errcode = '22023';
  end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido de la otra persona.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if exists (select 1 from blacklist where event_id = v_l.event_id and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No se puede pasar a esa persona.' using errcode = '42501';
  end if;
  select array_agg(id order by id) into v_ids from (
    select id from tickets where pass_id = p_pass and id <> p_pass and status = 'valida' order by id limit greatest(p_count, 0)) x;
  v_left := coalesce(array_length(v_ids, 1), 0);
  if p_count < 1 or v_left < p_count then raise exception 'Quedan % lugares para repartir.', v_left using errcode = '22023'; end if;
  v_new := v_ids[1];
  select id into v_to from profiles where lower(email) = v_email;
  update tickets set pass_id = v_new, owner_id = v_to, holder_email = v_email, wallet_id = null, seat_role = null,
         holder_name = case when id = v_new then v_name else 'Acompañante de ' || split_part(v_name, ' ', 1) end,
         holder_dni = case when id = v_new then v_dni else '—' end
   where id = any(v_ids);
  update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now() where ticket_id = any(v_ids);
  perform private.audit(v_l.event_id, 'grupo.repartir', 'ticket', p_pass::text, jsonb_build_object('a', v_name, 'cantidad', p_count));
  return v_new;
end $_$;


--
-- Name: start_checkout_attempt(uuid, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.start_checkout_attempt(p_user uuid, p_attempt uuid, p_request jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  existing private.checkout_attempts;
  fingerprint text := encode(sha256(convert_to(p_request::text, 'UTF8')), 'hex');
  order_id uuid;
  order_row public.orders;
  init_result jsonb;
begin
  if p_user is null or p_attempt is null or jsonb_typeof(p_request) is distinct from 'object' then
    raise exception 'Intento de compra inválido.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('checkout:' || p_user || ':' || p_attempt, 0));
  select * into existing from private.checkout_attempts
    where buyer_id = p_user and attempt_id = p_attempt;
  if found then
    if existing.request_hash <> fingerprint then
      raise exception 'El carrito cambió. Iniciá un nuevo pedido.' using errcode = '22023';
    end if;
    return existing.result;
  end if;

  if p_request->>'sales_link_token' is not null then
    order_id := public.create_sales_link_order_for(p_user, (p_request->>'sales_link_token')::uuid, p_request->'buyer');
  else
    order_id := public.create_order_for(p_user, (p_request->>'event_id')::uuid, p_request->'items',
      p_request->'buyer', p_request->>'promoter_code', p_request->>'coupon');
  end if;
  select * into strict order_row from public.orders where id = order_id;
  if p_request->>'expected_total' is not null
      and order_row.total <> (p_request->>'expected_total')::numeric then
    raise exception 'Cambió el total. Revisá el carrito y volvé a intentar.' using errcode = '22023';
  end if;
  init_result := jsonb_build_object('orderId', order_id);

  if order_row.total = 0 and order_row.pay_method = 'gratis' then
    perform public.confirm_free_order(order_id);
    init_result := init_result || jsonb_build_object('free', true, 'total', 0);
  elsif p_request->>'method' = 'transferencia' then
    init_result := init_result || jsonb_build_object('transfer', public.set_order_transfer(order_id), 'total', order_row.total);
  end if;

  insert into private.checkout_attempts (buyer_id, attempt_id, request_hash, result)
    values (p_user, p_attempt, fingerprint, init_result);
  return init_result;
end $$;


--
-- Name: sync_auth_profile(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_auth_profile() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  insert into public.profiles (id, name, email, dni, phone, birth_date)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1)),
          new.email, coalesce(new.raw_user_meta_data->>'dni', ''),
          nullif(new.raw_user_meta_data->>'phone', ''),
          nullif(new.raw_user_meta_data->>'birth_date', '')::date)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;


--
-- Name: sync_markers(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_markers(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'extensions'
    AS $$
  select case when exists (select 1 from event_roles r where r.event_id = p_event and r.user_id = (select auth.uid()) and r.active and r.role not in ('cliente', 'invitado'))
  then jsonb_build_object(
    'events',            (select concat(max(updated_at), '|', count(*)) from events where id = p_event),
    'ticket_types',      (select concat(max(updated_at), '|', count(*)) from ticket_types where event_id = p_event),
    'batches',           (select concat(max(b.updated_at), '|', count(*)) from batches b join ticket_types t on t.id = b.ticket_type_id where t.event_id = p_event),
    'promoters',         (select concat(max(updated_at), '|', count(*)) from promoters where event_id = p_event),
    'orders',            (select concat(max(updated_at), '|', count(*)) from orders where event_id = p_event),
    'tickets',           (select concat(max(updated_at), '|', count(*)) from tickets where event_id = p_event),
    'wallets',           (select concat(max(updated_at), '|', count(*)) from wallets where event_id = p_event),
    'wallet_txns',       (select concat(max(x.updated_at), '|', count(*)) from wallet_txns x join wallets w on w.id = x.wallet_id where w.event_id = p_event),
    'guest_list',        (select concat(max(updated_at), '|', count(*) filter (where removed_at is null)) from guest_list where event_id = p_event),
    'checkins',          (select concat(max(updated_at), '|', count(*)) from checkins where event_id = p_event),
    'cash_ledger',       (select concat(max(updated_at), '|', count(*)) from cash_ledger where event_id = p_event),
    'bar_products',      (select concat(max(updated_at), '|', count(*)) from bar_products where event_id = p_event),
    'bar_sales',         (select concat(max(updated_at), '|', count(*)) from bar_sales where event_id = p_event),
    'commission_rules',  (select concat(max(updated_at), '|', count(*)) from commission_rules where event_id = p_event),
    'coupons',           (select concat(max(updated_at), '|', count(*)) from coupons where event_id = p_event),
    'event_roles',       (select concat(max(updated_at), '|', count(*)) from event_roles where event_id = p_event),
    'event_invitations', (select concat(max(updated_at), '|', count(*)) from event_invitations where event_id = p_event),
    'blacklist',         (select concat(max(updated_at), '|', count(*)) from blacklist where event_id = p_event),
    'profiles',          (select concat(max(updated_at), '|', count(*)) from profiles),
    'audit_log',         (select concat(max(id), '|', count(*)) from audit_log where event_id = p_event))
  end;
$$;


--
-- Name: ticket_catalog(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ticket_catalog(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('ticket_types',
    coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('batches',
      coalesce((select jsonb_agg(b) from jsonb_array_elements(public.catalog_batches(p_event)) b
        where b->>'ticket_type_id'=t.id::text),'[]'::jsonb)) order by t.sort_order)
      from public.ticket_types t where t.event_id=e.id),'[]'::jsonb))),'[]'::jsonb)
  from public.events e where e.id=p_event;
$$;


--
-- Name: track_page_events(uuid, text, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.track_page_events(p_event uuid, p_visitor text, p_session text, p_device text, p_events jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare v_n int;
begin
  if p_event is null or jsonb_typeof(p_events) is distinct from 'array' then return 0; end if;
  if not exists (select 1 from events where id = p_event) then return 0; end if;
  if p_visitor !~ '^[A-Za-z0-9-]{8,64}$' or p_session !~ '^[A-Za-z0-9-]{8,64}$' then return 0; end if;
  if (select count(*) from (select 1 from page_events where visitor = p_visitor and at > now() - interval '10 minutes' limit 600) x) >= 600 then return 0; end if;
  insert into page_events (event_id, at, visitor, session, user_id, kind, path, target, section, referrer, source, device)
  select p_event,
         now() - make_interval(secs => least(greatest(coalesce((e->>'ago')::numeric, 0), 0), 600) / 1000.0),
         p_visitor, p_session, auth.uid(), e->>'kind', left(coalesce(nullif(e->>'path', ''), '/'), 200),
         nullif(left(e->>'target', 120), ''), nullif(left(e->>'section', 80), ''), nullif(left(e->>'referrer', 120), ''),
         nullif(left(e->>'source', 80), ''), case when p_device in ('celular', 'tablet', 'compu') then p_device end
    from (select e from jsonb_array_elements(p_events) e limit 40) x
   where jsonb_typeof(e) = 'object' and e->>'kind' in ('vista', 'clic', 'scroll');
  get diagnostics v_n = row_count;
  return v_n;
exception when others then return 0; -- Medir nunca rompe la web.
end $_$;


--
-- Name: transactions_overview(uuid, text, text, text, text, timestamp with time zone, timestamp with time zone, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.transactions_overview(p_event uuid, p_scope text, p_recon text DEFAULT NULL::text, p_method text DEFAULT NULL::text, p_q text DEFAULT NULL::text, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 200, p_offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_out jsonb; v_q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_scope not in ('entradas', 'barra') then raise exception 'Sección inválida' using errcode = '22023'; end if;
  p_limit := least(greatest(coalesce(p_limit, 200), 1), 500); p_offset := greatest(coalesce(p_offset, 0), 0);

  with base as (
    select o.id, coalesce(o.paid_at, o.created_at) as at, o.buyer_name as who, private.order_summary(o.id) as detail,
      coalesce(o.pay_method, case when o.channel = 'efectivo' then 'efectivo' end, 'mp') as method, o.total as amount,
      case o.status when 'pagada' then 'verificada' when 'reembolsada' then 'devuelta' when 'pendiente' then 'pendiente' when 'expirada' then 'vencida' else 'anulada' end as state,
      case when o.status in ('pagada', 'reembolsada') and coalesce(o.pay_method, 'mp') in ('mp', 'transferencia') and o.channel = 'online' then coalesce(ri.status, 'sin_conciliar') else 'no_aplica' end as recon,
      ri.note, coalesce(ri.payment_id, o.mp_payment_id) as payment_id, mp.amount as mp_amount, mp.fee as mp_fee, mp.net as mp_net, mp.payment_method as mp_method,
      coalesce(mp.payer_name, mp.payer_email) as mp_payer, coalesce(mp.date_approved, mp.date_created) as mp_at,
      jsonb_build_object('email', o.buyer_email, 'dni', o.buyer_dni, 'codigo', o.short_code, 'estado_compra', o.status) as extra
    from orders o
    left join recon_items ri on ri.kind = 'orden' and ri.ref_id = o.id
    left join mp_payments mp on mp.id = coalesce(ri.payment_id, o.mp_payment_id)
    where p_scope = 'entradas' and o.event_id = p_event and (p_from is null or coalesce(o.paid_at, o.created_at) >= p_from) and (p_to is null or coalesce(o.paid_at, o.created_at) < p_to)
    union all
    select s.id, s.at, coalesce(u.name, 'Sin nombre'),
      (select coalesce(string_agg((i->>'quantity') || '× ' || coalesce(bp.name, 'Producto'), ', '), '') from jsonb_array_elements(s.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid),
      case when s.paid_extra = 0 then 'saldo' else case s.extra_method when 'qr_mp' then 'transferencia' else 'efectivo' end end, s.total,
      case when s.voided_at is not null then 'anulada' else 'verificada' end,
      case when s.voided_at is null and s.extra_method = 'qr_mp' and s.paid_extra > 0 then coalesce(ri.status, 'sin_conciliar') else 'no_aplica' end,
      ri.note, ri.payment_id, mp.amount, mp.fee, mp.net, mp.payment_method, coalesce(mp.payer_name, mp.payer_email), coalesce(mp.date_approved, mp.date_created),
      jsonb_build_object('barra', coalesce(sh.station, s.station), 'efectivo', case when s.extra_method = 'efectivo' then s.paid_extra else 0 end,
        'transferencia', case when s.extra_method = 'qr_mp' then s.paid_extra else 0 end, 'saldo', s.from_wallet, 'beneficio', s.discount, 'motivo_anulacion', s.void_reason)
    from bar_sales s
    left join profiles u on u.id = s.by
    left join bar_shifts sh on sh.id = s.shift_id
    left join recon_items ri on ri.kind = 'barra' and ri.ref_id = s.id
    left join mp_payments mp on mp.id = ri.payment_id
    where p_scope = 'barra' and s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
  ), tx as (
    select * from base
    where (p_recon is null or recon = p_recon) and (p_method is null or method = p_method)
      and (v_q is null or who ilike '%' || v_q || '%' or detail ilike '%' || v_q || '%' or coalesce(payment_id, '') ilike '%' || v_q || '%' or coalesce(mp_payer, '') ilike '%' || v_q || '%' or coalesce(extra->>'email', '') ilike '%' || v_q || '%' or coalesce(extra->>'dni', '') ilike '%' || v_q || '%' or coalesce(extra->>'codigo', '') ilike '%' || v_q || '%')
  )
  select jsonb_build_object(
    'filas', coalesce((select jsonb_agg(to_jsonb(t) order by t.at desc) from (select * from tx order by at desc limit p_limit offset p_offset) t), '[]'::jsonb),
    'totales', (select jsonb_build_object('total', coalesce(sum(amount) filter (where state = 'verificada'), 0), 'cantidad', count(*) filter (where state = 'verificada'),
      'conciliado', coalesce(sum(amount) filter (where recon = 'conciliada'), 0), 'cantidad_conciliada', count(*) filter (where recon = 'conciliada'),
      'sin_conciliar', coalesce(sum(amount) filter (where recon = 'sin_conciliar'), 0), 'cantidad_sin_conciliar', count(*) filter (where recon = 'sin_conciliar'),
      'error', coalesce(sum(amount) filter (where recon = 'error'), 0), 'cantidad_error', count(*) filter (where recon = 'error'),
      'manual', coalesce(sum(amount) filter (where recon = 'manual'), 0), 'cantidad_manual', count(*) filter (where recon = 'manual'),
      'no_aplica', coalesce(sum(amount) filter (where recon = 'no_aplica' and state = 'verificada'), 0), 'cantidad_no_aplica', count(*) filter (where recon = 'no_aplica' and state = 'verificada'),
      'filas', count(*),
      'comision', coalesce(sum(mp_fee) filter (where recon = 'conciliada'), 0)) from tx)) into v_out;
  return v_out;
end $$;


--
-- Name: transactions_summary(uuid, text, timestamp with time zone, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.transactions_summary(p_event uuid, p_scope text, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_bucket text DEFAULT 'hora'::text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_out jsonb; v_recon jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_scope not in ('entradas', 'barra') then raise exception 'Sección inválida' using errcode = '22023'; end if;
  if coalesce(p_bucket, '') not in ('15min', 'hora', 'dia') then p_bucket := 'hora'; end if;
  -- La conciliación sale de la misma cuenta que la lista, para que los números coincidan siempre.
  v_recon := public.transactions_overview(p_event, p_scope, null, null, null, p_from, p_to, 1, 0)->'totales';

  if p_scope = 'entradas' then
    with o as (
      select o.*, coalesce(o.paid_at, o.created_at) as at,
        coalesce(o.pay_method, case when o.channel = 'efectivo' then 'efectivo' end, 'mp') as method,
        mp.fee as mp_fee
      from orders o
      left join recon_items ri on ri.kind = 'orden' and ri.ref_id = o.id
      left join mp_payments mp on mp.id = coalesce(ri.payment_id, o.mp_payment_id)
      where o.event_id = p_event and o.status in ('pagada', 'reembolsada')
        and (p_from is null or coalesce(o.paid_at, o.created_at) >= p_from) and (p_to is null or coalesce(o.paid_at, o.created_at) < p_to)
    ), paid as (select * from o where status = 'pagada'),
    items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(i.quantity * t.people_per_unit) as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    )
    select jsonb_build_object(
      'bruto', coalesce((select sum(total) from paid), 0),
      'cantidad', (select count(*) from paid),
      'cargos', coalesce((select sum(fees) from paid), 0),
      'comision', coalesce((select sum(mp_fee) from paid), 0),
      'devuelto', coalesce((select sum(total) from o where status = 'reembolsada'), 0),
      'cantidad_devuelta', (select count(*) from o where status = 'reembolsada'),
      'unidades', coalesce((select sum(qty) from items), 0),
      'personas', coalesce((select sum(people) from items), 0),
      'ultima', (select max(at) from paid),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, p_bucket) b, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'medios', coalesce((select jsonb_agg(jsonb_build_object('id', method, 'monto', m, 'cantidad', c) order by m desc)
          from (select method, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'cantidad', qty, 'monto', amount) order by amount desc, name) from items), '[]'::jsonb),
      'por_publica', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'monto', m, 'cantidad', c) order by m desc)
          from (select coalesce(pr.name, case when p.promoter_id is null then 'Directo (sin pública)' else 'Pública' end) n, sum(p.total) m, count(*) c
                  from paid p left join profiles pr on pr.id = p.promoter_id group by 1) s), '[]'::jsonb),
      'conciliacion', v_recon
    ) into v_out;
  else
    with s as (
      select s.*, coalesce(sh.station, s.station) as bar, coalesce(u.name, 'Sin nombre') as who, mp.fee as mp_fee
        from bar_sales s
        left join bar_shifts sh on sh.id = s.shift_id
        left join profiles u on u.id = s.by
        left join recon_items ri on ri.kind = 'barra' and ri.ref_id = s.id
        left join mp_payments mp on mp.id = ri.payment_id
       where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
    ), ok as (select * from s where voided_at is null),
    lines as (
      select coalesce(bp.name, 'Producto') as name, sum((i->>'quantity')::int) as qty,
             sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, bp.price, 0)) as amount
        from ok, jsonb_array_elements(ok.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid
       group by 1
    )
    select jsonb_build_object(
      'bruto', coalesce((select sum(total) from ok), 0),
      'cantidad', (select count(*) from ok),
      'cargos', 0,
      'comision', coalesce((select sum(mp_fee) from ok), 0),
      'devuelto', coalesce((select sum(total) from s where voided_at is not null), 0),
      'cantidad_devuelta', (select count(*) from s where voided_at is not null),
      'unidades', coalesce((select sum(qty) from lines), 0),
      'personas', (select count(distinct wallet_id) from ok where wallet_id is not null),
      'ultima', (select max(at) from ok),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, p_bucket) b, sum(total) m, count(*) c from ok group by 1) x), '[]'::jsonb),
      -- Cómo entró la plata: una venta puede pagarse parte con saldo y parte en efectivo o transferencia.
      'medios', (select coalesce(jsonb_agg(x order by (x->>'monto')::int desc), '[]'::jsonb) from (
          select jsonb_build_object('id', 'efectivo', 'monto', coalesce(sum(paid_extra) filter (where extra_method = 'efectivo'), 0), 'cantidad', count(*) filter (where extra_method = 'efectivo' and paid_extra > 0)) x from ok
          union all select jsonb_build_object('id', 'transferencia', 'monto', coalesce(sum(paid_extra) filter (where extra_method = 'qr_mp'), 0), 'cantidad', count(*) filter (where extra_method = 'qr_mp' and paid_extra > 0)) from ok
          union all select jsonb_build_object('id', 'saldo', 'monto', coalesce(sum(from_wallet), 0), 'cantidad', count(*) filter (where from_wallet > 0)) from ok
        ) m where (x->>'monto')::int > 0),
      'beneficios', coalesce((select sum(discount) from ok), 0),
      'por_producto', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'cantidad', qty, 'monto', amount) order by amount desc, name) from lines), '[]'::jsonb),
      'por_barra', coalesce((select jsonb_agg(jsonb_build_object('nombre', bar, 'monto', m, 'cantidad', c) order by m desc)
          from (select coalesce(bar, 'Barra') bar, sum(total) m, count(*) c from ok group by 1) x), '[]'::jsonb),
      'por_barman', coalesce((select jsonb_agg(jsonb_build_object('nombre', who, 'monto', m, 'cantidad', c, 'anuladas', v) order by m desc)
          from (select who, coalesce(sum(total) filter (where voided_at is null), 0) m, count(*) filter (where voided_at is null) c, count(*) filter (where voided_at is not null) v from s group by 1) x), '[]'::jsonb),
      'conciliacion', v_recon
    ) into v_out;
  end if;
  return v_out;
end $$;


--
-- Name: transfer_suggestions(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.transfer_suggestions(p_event uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('order_id', o.id, 'pago', s.id, 'monto', round(s.amount), 'hora', coalesce(s.date_approved, s.date_created),
             'origen', case when s.operation_type = 'money_transfer' then 'mercado_pago' else 'banco' end,
             'dni', private.dni_of_cuil(s.detail#>>'{payer,identification,number}'),
             'mismo_dni', private.dni_of_cuil(s.detail#>>'{payer,identification,number}') = ltrim(regexp_replace(coalesce(o.buyer_dni, ''), '\D', '', 'g'), '0')))
      from orders o
      cross join lateral (
        select m.* from mp_payments m
         where not private.is_sandbox(m.event_id) and m.status = 'approved' and m.ignored_at is null
           and m.operation_type in ('money_transfer', 'account_fund') and round(m.amount) = o.total
           and coalesce(m.date_approved, m.date_created) >= o.created_at - interval '5 minutes'
           and (m.operation_type = 'account_fund' or private.incoming_transfer_from(m) is not null)
           and not exists (select 1 from recon_items ri where ri.payment_id = m.id and ri.status in ('conciliada', 'manual'))
         order by abs(extract(epoch from coalesce(m.date_approved, m.date_created) - coalesce(o.transfer_reported_at, o.created_at)))
         limit 1) s
     where o.event_id = p_event and o.channel = 'online' and o.pay_method = 'transferencia' and o.status = 'pendiente'
  ), '[]'::jsonb);
end $$;


--
-- Name: transfer_ticket(uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.transfer_ticket(p_ticket uuid, p_to_email text, p_to_name text, p_to_dni text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare v_t tickets; v_to uuid; v_deadline int; v_starts timestamptz;
  v_name text := btrim(coalesce(p_to_name, ''));
  v_dni text := regexp_replace(coalesce(p_to_dni, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_to_email, '')));
begin
  select * into v_t from tickets where id = p_ticket and owner_id = auth.uid() and status = 'valida' for update;
  if not found then raise exception 'Esta entrada no es tuya o ya no es válida.' using errcode = '42501'; end if;
  if length(v_name) < 3 then raise exception 'Escribí nombre y apellido de la otra persona.' using errcode = '22023'; end if;
  if v_dni !~ '^[0-9]{7,8}$' then raise exception 'Revisá el DNI: tiene 7 u 8 números.' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Revisá el mail.' using errcode = '22023'; end if;
  if v_email = lower((select email from profiles where id = auth.uid())) then raise exception 'Esa entrada ya es tuya.' using errcode = '22023'; end if;
  select coalesce((settings->>'transfer_deadline_hours')::int, 24), starts_at into v_deadline, v_starts from events where id = v_t.event_id;
  if v_starts - make_interval(hours => v_deadline) < now() then
    raise exception 'Ya pasó el límite para transferir (% horas antes de la fiesta).', v_deadline using errcode = '22023';
  end if;
  if exists (select 1 from blacklist where event_id = v_t.event_id and regexp_replace(dni, '[^0-9]', '', 'g') = v_dni) then
    raise exception 'No se puede transferir a esa persona.' using errcode = '42501';
  end if;
  select id into v_to from profiles where lower(email) = v_email;
  if v_t.pass_id = v_t.id then
    -- Titular: se pasa el grupo entero (los que todavía no entraron).
    update tickets set owner_id = v_to, holder_email = v_email where pass_id = p_ticket and status = 'valida';
    update tickets set holder_name = v_name, holder_dni = v_dni, transfers = transfers + 1 where id = p_ticket;
    update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now()
     where ticket_id in (select id from tickets where pass_id = p_ticket);
  else
    update tickets set owner_id = v_to, holder_name = v_name, holder_dni = v_dni, holder_email = v_email, transfers = transfers + 1, pass_id = id,
       wallet_id = case when wallet_id is not null and exists (select 1 from tickets o where o.wallet_id = tickets.wallet_id and o.id <> tickets.id) then null else wallet_id end
     where id = p_ticket;
    update ticket_secrets set secret = encode(extensions.gen_random_bytes(16), 'hex'), rotated_at = now() where ticket_id = p_ticket;
  end if;
  perform private.audit(v_t.event_id, 'entrada.transferir', 'ticket', p_ticket::text, jsonb_build_object('a', v_name));
end $_$;


--
-- Name: vibe_counts(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.vibe_counts(p_event uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object(
    'cornudo', count(*) filter (where vibe = 'cornudo'),
    'infiel', count(*) filter (where vibe = 'infiel'))
  from orders where event_id = p_event and status = 'pagada';
$$;


--
-- Name: void_order(uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.void_order(p_order uuid, p_refunded boolean DEFAULT false, p_note text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_o orders; v_i order_items; v_new order_status;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'Esa compra no existe.' using errcode = '22023'; end if;
  if not private.is_owner(v_o.event_id) then raise exception 'Solo un dueño puede anular compras.' using errcode = '42501'; end if;

  if v_o.status = 'pendiente' then
    perform confirm_payment(p_order, null, false);       -- libera la reserva igual que cuando vence
    update orders set status = 'anulada' where id = p_order;
    v_new := 'anulada';
  elsif v_o.status = 'pagada' then
    if exists (select 1 from order_refund_reservations where order_id = p_order and state = 'manual') then
      raise exception 'Esta compra requiere una liquidación ajustada o manual por un consumo de barra.' using errcode = '22023';
    elsif exists (select 1 from order_refund_reservations where order_id = p_order) then
      raise exception 'Esta compra tiene una devolución en curso.' using errcode = '22023';
    end if;
    if exists (select 1 from tickets where order_id = p_order and status = 'usada') then
      raise exception 'Alguien ya entró con esta compra: no se puede anular.' using errcode = '22023';
    end if;
    if private.order_has_consumed_value(p_order) then
      raise exception 'Esta compra ya usó saldo o un beneficio en la barra. No se puede devolver ni anular automáticamente: hacé una liquidación ajustada o manual.' using errcode = '22023';
    end if;
    v_new := case when p_refunded then 'reembolsada'::order_status else 'anulada'::order_status end;
    update orders set status = v_new where id = p_order;
    update wallets set balance = 0 where id in (select wallet_id from tickets where order_id = p_order and wallet_id is not null);
    update tickets set status = 'anulada' where order_id = p_order and status = 'valida';
    for v_i in select * from order_items where order_id = p_order loop
      update batches set sold = greatest(0, sold - v_i.quantity) where id = v_i.batch_id;
    end loop;
  else
    raise exception 'Esta compra ya está %.', v_o.status using errcode = '22023';
  end if;

  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_o.event_id, auth.uid(), 'venta.anulada', 'orders', p_order::text,
          jsonb_build_object('estado', v_new, 'antes', v_o.status, 'devuelta', p_refunded, 'nota', nullif(btrim(coalesce(p_note, '')), ''),
                             'total', v_o.total, 'comprador', v_o.buyer_name));
  return v_new::text;
end $$;


--
-- Name: web_public(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.web_public(p_event uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object(
    'marca', (select published from web_content where scope = 'marca'),
    'fecha', case when p_event is null then null
                  else (select published from web_content where scope = p_event::text) end
  )
$$;


--
-- Name: backups; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.backups (
    slot integer NOT NULL,
    taken_at timestamp with time zone DEFAULT now() NOT NULL,
    event_id uuid NOT NULL,
    bytes integer NOT NULL,
    data jsonb NOT NULL,
    CONSTRAINT backups_slot_check CHECK (((slot >= 0) AND (slot <= 13)))
);


--
-- Name: checkout_attempts; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.checkout_attempts (
    buyer_id uuid NOT NULL,
    attempt_id uuid NOT NULL,
    request_hash text NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: event_devices; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.event_devices (
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    device text NOT NULL,
    area text NOT NULL,
    station text NOT NULL,
    pending integer NOT NULL,
    seen_at timestamp with time zone DEFAULT now() NOT NULL,
    confirmed_at timestamp with time zone,
    CONSTRAINT event_devices_area_check CHECK ((area = ANY (ARRAY['puerta'::text, 'barra'::text]))),
    CONSTRAINT event_devices_pending_check CHECK ((pending >= 0))
);


--
-- Name: health_alerts; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.health_alerts (
    key text NOT NULL,
    event_id uuid,
    last_sent timestamp with time zone NOT NULL,
    detail text
);


--
-- Name: mail_state; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.mail_state (
    id integer DEFAULT 1 NOT NULL,
    configured boolean DEFAULT false NOT NULL,
    checked_at timestamp with time zone,
    last_error text,
    function_url text,
    enabled boolean DEFAULT false NOT NULL,
    sender text,
    site_url text,
    worker_token text DEFAULT encode(extensions.gen_random_bytes(32), 'hex'::text) NOT NULL,
    last_kick_at timestamp with time zone,
    reply_to text,
    CONSTRAINT mail_state_id_check CHECK ((id = 1))
);


--
-- Name: push_keys; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.push_keys (
    id integer DEFAULT 1 NOT NULL,
    public_key text NOT NULL,
    private_key text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT push_keys_id_check CHECK ((id = 1))
);


--
-- Name: recon_state; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.recon_state (
    id integer DEFAULT 1 NOT NULL,
    function_url text,
    worker_token text DEFAULT encode(extensions.gen_random_bytes(32), 'hex'::text) NOT NULL,
    last_kick_at timestamp with time zone,
    CONSTRAINT recon_state_id_check CHECK ((id = 1))
);


--
-- Name: team_removed; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.team_removed (
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL,
    removed_at timestamp with time zone DEFAULT now() NOT NULL,
    removed_by uuid
);


--
-- Name: tick_errors; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.tick_errors (
    id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    part text NOT NULL,
    error text NOT NULL
);


--
-- Name: tick_errors_id_seq; Type: SEQUENCE; Schema: private; Owner: -
--

ALTER TABLE private.tick_errors ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME private.tick_errors_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    event_id uuid,
    at timestamp with time zone DEFAULT now() NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    entity text NOT NULL,
    entity_id text,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: bar_closings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bar_closings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    station text NOT NULL,
    system_cash integer NOT NULL,
    counted_cash integer NOT NULL,
    note text,
    at timestamp with time zone DEFAULT now() NOT NULL,
    by uuid DEFAULT auth.uid() NOT NULL,
    period_start timestamp with time zone NOT NULL,
    period_end timestamp with time zone NOT NULL,
    CONSTRAINT bar_closings_counted_cash_check CHECK ((counted_cash >= 0)),
    CONSTRAINT bar_closings_period_order CHECK ((period_start < period_end))
);


--
-- Name: bar_product_costs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bar_product_costs (
    product_id uuid NOT NULL,
    event_id uuid NOT NULL,
    unit_cost integer,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid DEFAULT auth.uid(),
    CONSTRAINT bar_product_costs_unit_cost_check CHECK ((unit_cost >= 0))
);


--
-- Name: bar_products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bar_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    name text NOT NULL,
    category text NOT NULL,
    price integer NOT NULL,
    active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    track_stock boolean DEFAULT false NOT NULL,
    stock_units integer DEFAULT 1 NOT NULL,
    CONSTRAINT bar_products_price_check CHECK ((price >= 0)),
    CONSTRAINT bar_products_stock_units_check CHECK (((stock_units >= 1) AND (stock_units <= 24)))
);


--
-- Name: bar_sales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bar_sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    station text NOT NULL,
    items jsonb NOT NULL,
    total integer NOT NULL,
    from_wallet integer DEFAULT 0 NOT NULL,
    wallet_id uuid,
    paid_extra integer DEFAULT 0 NOT NULL,
    extra_method text,
    at timestamp with time zone DEFAULT now() NOT NULL,
    by uuid NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    client_ref uuid,
    discount integer DEFAULT 0 NOT NULL,
    perk_link uuid,
    voided_at timestamp with time zone,
    voided_by uuid,
    accepted_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    shift_id uuid,
    void_reason text,
    void_requested_by uuid,
    CONSTRAINT bar_sales_extra_method_check CHECK ((extra_method = ANY (ARRAY['efectivo'::text, 'qr_mp'::text])))
);


--
-- Name: bar_stock_counts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bar_stock_counts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    product_id uuid NOT NULL,
    kind text NOT NULL,
    qty integer NOT NULL,
    note text,
    by uuid DEFAULT auth.uid() NOT NULL,
    at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    client_ref uuid,
    CONSTRAINT bar_stock_counts_kind_check CHECK ((kind = ANY (ARRAY['apertura'::text, 'reposicion'::text, 'merma'::text, 'cierre'::text]))),
    CONSTRAINT bar_stock_counts_qty_check CHECK (((qty >= 0) AND (qty <= 100000)))
);


--
-- Name: bar_void_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bar_void_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    sale_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    reason text NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    decided_by uuid,
    decided_at timestamp with time zone,
    decision_note text,
    CONSTRAINT bar_void_requests_reason_check CHECK ((length(btrim(reason)) >= 3)),
    CONSTRAINT bar_void_requests_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'aprobada'::text, 'rechazada'::text])))
);


--
-- Name: bar_withdrawals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bar_withdrawals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    shift_id uuid NOT NULL,
    amount integer NOT NULL,
    by uuid DEFAULT auth.uid() NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    note text,
    client_ref uuid,
    CONSTRAINT bar_withdrawals_amount_check CHECK ((amount > 0))
);


--
-- Name: batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.batches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ticket_type_id uuid NOT NULL,
    name text NOT NULL,
    sort_order integer NOT NULL,
    price integer NOT NULL,
    service_fee integer DEFAULT 0 NOT NULL,
    quota integer NOT NULL,
    sold integer DEFAULT 0 NOT NULL,
    reserved integer DEFAULT 0 NOT NULL,
    opens_at timestamp with time zone,
    closes_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    free boolean DEFAULT false NOT NULL,
    bar_credit integer,
    entry_until text,
    max_per_dni integer,
    description text DEFAULT ''::text NOT NULL,
    CONSTRAINT batches_bar_credit_check CHECK ((bar_credit >= 0)),
    CONSTRAINT batches_check CHECK (((sold >= 0) AND (reserved >= 0) AND ((sold + reserved) <= quota))),
    CONSTRAINT batches_entry_until_check CHECK ((entry_until ~ '^[0-2][0-9]:[0-5][0-9]$'::text)),
    CONSTRAINT batches_max_per_dni_check CHECK ((max_per_dni > 0)),
    CONSTRAINT batches_price_check CHECK ((price > 0)),
    CONSTRAINT batches_quota_check CHECK ((quota >= 0)),
    CONSTRAINT batches_service_fee_check CHECK ((service_fee >= 0))
);


--
-- Name: COLUMN batches.free; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.batches.free IS 'Tanda gratis: se emite sin pago (el precio guardado no se cobra).';


--
-- Name: COLUMN batches.bar_credit; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.batches.bar_credit IS 'Consumición por unidad de esta tanda (si es null, vale la del tipo de entrada).';


--
-- Name: COLUMN batches.entry_until; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.batches.entry_until IS 'Hora límite de ingreso de la noche (HH:MM, hora de Argentina). Null = sin límite.';


--
-- Name: COLUMN batches.description; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.batches.description IS 'Texto visible debajo del nombre de la tanda en la web; vacío = no se muestra.';


--
-- Name: benefit_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.benefit_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    benefit_id uuid NOT NULL,
    event_id uuid NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(9), 'hex'::text) NOT NULL,
    claimed_by uuid,
    claimed_at timestamp with time zone,
    redeemed_at timestamp with time zone,
    order_id uuid,
    revoked boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    used_at timestamp with time zone,
    used_sale uuid
);


--
-- Name: benefits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.benefits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    title text NOT NULL,
    kind text NOT NULL,
    ticket_type_id uuid,
    quantity integer DEFAULT 1 NOT NULL,
    amount integer,
    product_id uuid,
    pct integer,
    category text,
    note text,
    claim_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    batch_id uuid,
    CONSTRAINT benefits_amount_check CHECK ((amount >= 0)),
    CONSTRAINT benefits_kind_check CHECK ((kind = ANY (ARRAY['entrada'::text, 'saldo'::text, 'producto'::text, 'descuento'::text]))),
    CONSTRAINT benefits_pct_check CHECK (((pct >= 1) AND (pct <= 100))),
    CONSTRAINT benefits_quantity_check CHECK ((quantity > 0))
);


--
-- Name: blacklist; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blacklist (
    event_id uuid NOT NULL,
    dni text NOT NULL,
    name text NOT NULL,
    reason text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    by uuid DEFAULT auth.uid() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cash_ledger; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cash_ledger (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    kind public.cash_kind NOT NULL,
    amount integer NOT NULL,
    promoter_id uuid,
    organizer_id uuid,
    order_id uuid,
    reconciled boolean DEFAULT false NOT NULL,
    reconciled_by uuid,
    at timestamp with time zone DEFAULT now() NOT NULL,
    by uuid NOT NULL,
    note text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: checkins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    ticket_id uuid,
    guest_id uuid,
    direction text NOT NULL,
    gate text NOT NULL,
    device_id text NOT NULL,
    scanned_by uuid NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    offline boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT checkins_check CHECK (((ticket_id IS NULL) <> (guest_id IS NULL))),
    CONSTRAINT checkins_direction_check CHECK ((direction = ANY (ARRAY['in'::text, 'out'::text])))
);


--
-- Name: commission_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.commission_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    name text NOT NULL,
    beneficiary public.commission_beneficiary NOT NULL,
    ticket_type_id uuid,
    batch_id uuid,
    promoter_id uuid,
    calc public.commission_calc NOT NULL,
    tiers jsonb NOT NULL,
    applies_to public.commission_channel DEFAULT 'ambas'::public.commission_channel NOT NULL,
    requires_check_in boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: coupons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coupons (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    code text NOT NULL,
    kind text NOT NULL,
    value integer NOT NULL,
    max_uses integer NOT NULL,
    uses integer DEFAULT 0 NOT NULL,
    promoter_id uuid,
    active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT coupons_check CHECK ((uses <= max_uses)),
    CONSTRAINT coupons_kind_check CHECK ((kind = ANY (ARRAY['porcentaje'::text, 'monto'::text]))),
    CONSTRAINT coupons_value_check CHECK ((value > 0))
);


--
-- Name: event_incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_incidents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    title text NOT NULL,
    detail text DEFAULT ''::text NOT NULL,
    severity text DEFAULT 'media'::text NOT NULL,
    created_by uuid NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT event_incidents_severity_check CHECK ((severity = ANY (ARRAY['baja'::text, 'media'::text, 'alta'::text])))
);


--
-- Name: event_invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    email text NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    role public.app_role NOT NULL,
    parent_id uuid,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    accepted_at timestamp with time zone,
    accepted_user uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT event_invitations_email_check CHECK (((email = lower(btrim(email))) AND (email ~~ '%_@_%'::text))),
    CONSTRAINT event_invitations_role_check CHECK ((role <> 'cliente'::public.app_role))
);


--
-- Name: event_reminders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_reminders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    title text NOT NULL,
    detail text DEFAULT ''::text NOT NULL,
    recipient_email text NOT NULL,
    remind_at timestamp with time zone NOT NULL,
    created_by uuid NOT NULL,
    completed_at timestamp with time zone,
    completed_by uuid,
    cancelled_at timestamp with time zone,
    queued_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: event_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_roles (
    user_id uuid NOT NULL,
    event_id uuid NOT NULL,
    role public.app_role NOT NULL,
    parent_id uuid,
    active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    bar_lead boolean DEFAULT false NOT NULL
);


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    venue text NOT NULL,
    address text DEFAULT ''::text NOT NULL,
    capacity integer NOT NULL,
    doors_open text DEFAULT ''::text NOT NULL,
    min_age integer DEFAULT 18 NOT NULL,
    status public.event_status DEFAULT 'borrador'::public.event_status NOT NULL,
    settings jsonb DEFAULT '{"mp_fee_pct": 6, "qr_rotation_seconds": 30, "reservation_minutes": 15, "transfer_deadline_hours": 24}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_sandbox boolean DEFAULT false NOT NULL,
    sandbox_closed_at timestamp with time zone,
    ends_at timestamp with time zone,
    CONSTRAINT events_capacity_check CHECK ((capacity > 0)),
    CONSTRAINT events_check CHECK (((ends_at IS NULL) OR (ends_at > starts_at)))
);


--
-- Name: goal_awards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goal_awards (
    goal_id uuid NOT NULL,
    promoter_id uuid NOT NULL,
    order_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: guest_access; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_access (
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    scopes text[] DEFAULT '{}'::text[] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    details text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT guest_access_details_check CHECK ((details <@ ARRAY['ventas_plata'::text, 'ingreso_hora'::text, 'ingreso_puertas'::text, 'barra_plata'::text, 'barra_pagos'::text, 'barra_productos'::text, 'barra_detalle'::text, 'comp_nombre'::text, 'comp_dni'::text, 'comp_mail'::text, 'comp_tel'::text])),
    CONSTRAINT guest_access_scopes_check CHECK ((scopes <@ ARRAY['ventas'::text, 'ingreso'::text, 'barra'::text, 'compradores'::text]))
);


--
-- Name: guest_list; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_list (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    promoter_id uuid NOT NULL,
    name text NOT NULL,
    dni text NOT NULL,
    kind public.guest_kind NOT NULL,
    valid_until text,
    discount_pct integer,
    checked_in_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    removed_at timestamp with time zone
);


--
-- Name: inbound_emails; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inbound_emails (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    provider_id text NOT NULL,
    message_id text,
    sender text DEFAULT ''::text NOT NULL,
    recipients text[] DEFAULT '{}'::text[] NOT NULL,
    cc text[] DEFAULT '{}'::text[] NOT NULL,
    subject text DEFAULT ''::text NOT NULL,
    text_body text DEFAULT ''::text NOT NULL,
    html_body text,
    received_at timestamp with time zone NOT NULL,
    attachment_count integer DEFAULT 0 NOT NULL,
    attachments jsonb DEFAULT '[]'::jsonb NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inbound_emails_attachment_count_check CHECK ((attachment_count >= 0))
);


--
-- Name: mail_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mail_outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    kind text NOT NULL,
    to_email text NOT NULL,
    order_id uuid,
    pass_id uuid,
    dedupe text NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_try_at timestamp with time zone DEFAULT now() NOT NULL,
    lease uuid,
    first_try_at timestamp with time zone,
    last_error text,
    provider_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    ref_id uuid,
    CONSTRAINT mail_outbox_kind_check CHECK ((kind = ANY (ARRAY['compra'::text, 'recibida'::text, 'reenvio'::text, 'prueba'::text, 'transferencia'::text, 'vencida'::text, 'devolucion'::text, 'arrepentimiento'::text, 'arrepentimiento_resuelto'::text, 'equipo'::text]))),
    CONSTRAINT mail_outbox_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'enviando'::text, 'enviado'::text, 'omitido'::text, 'error'::text])))
);


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    order_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    ticket_type_id uuid NOT NULL,
    quantity integer NOT NULL,
    unit_price integer NOT NULL,
    unit_fee integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_items_quantity_check CHECK ((quantity > 0))
);


--
-- Name: order_refund_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_refund_reservations (
    order_id uuid NOT NULL,
    payment_id text NOT NULL,
    token uuid DEFAULT gen_random_uuid() NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_refund_reservations_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'manual'::text])))
);


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    buyer_id uuid NOT NULL,
    buyer_name text NOT NULL,
    buyer_dni text NOT NULL,
    buyer_email text NOT NULL,
    promoter_id uuid,
    coupon_code text,
    channel public.sale_channel NOT NULL,
    status public.order_status DEFAULT 'pendiente'::public.order_status NOT NULL,
    subtotal integer NOT NULL,
    fees integer DEFAULT 0 NOT NULL,
    total integer NOT NULL,
    reserved_until timestamp with time zone,
    mp_preference_id text,
    mp_payment_id text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    paid_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    pay_method text DEFAULT 'mp'::text NOT NULL,
    short_code text,
    transfer_reported_at timestamp with time zone,
    vibe text,
    contract_total integer,
    balance_paid integer DEFAULT 0 NOT NULL,
    balance_pay_method text,
    balance_paid_at timestamp with time zone,
    balance_due_at timestamp with time zone,
    CONSTRAINT orders_balance_check CHECK (((contract_total IS NULL) OR ((contract_total >= total) AND (balance_paid <= (contract_total - total))))),
    CONSTRAINT orders_balance_paid_check CHECK ((balance_paid >= 0)),
    CONSTRAINT orders_balance_pay_method_check CHECK ((balance_pay_method = ANY (ARRAY['efectivo'::text, 'transferencia'::text]))),
    CONSTRAINT orders_pay_method_check CHECK ((pay_method = ANY (ARRAY['mp'::text, 'transferencia'::text, 'gratis'::text, 'beneficio'::text, 'efectivo'::text]))),
    CONSTRAINT orders_vibe_check CHECK ((vibe = ANY (ARRAY['cornudo'::text, 'infiel'::text])))
);


--
-- Name: outside_sales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outside_sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    ticket_type_id uuid NOT NULL,
    amount integer NOT NULL,
    pay_method text DEFAULT 'otro'::text NOT NULL,
    recorded_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT outside_sales_amount_check CHECK ((amount > 0)),
    CONSTRAINT outside_sales_pay_method_check CHECK ((pay_method = ANY (ARRAY['otro'::text, 'efectivo'::text, 'transferencia'::text])))
);


--
-- Name: page_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.page_events (
    id bigint NOT NULL,
    event_id uuid NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    visitor text NOT NULL,
    session text NOT NULL,
    user_id uuid,
    kind text NOT NULL,
    path text NOT NULL,
    target text,
    section text,
    referrer text,
    source text,
    device text,
    CONSTRAINT page_events_device_check CHECK ((device = ANY (ARRAY['celular'::text, 'tablet'::text, 'compu'::text]))),
    CONSTRAINT page_events_kind_check CHECK ((kind = ANY (ARRAY['vista'::text, 'clic'::text, 'scroll'::text]))),
    CONSTRAINT page_events_path_check CHECK (((length(path) >= 1) AND (length(path) <= 200))),
    CONSTRAINT page_events_referrer_check CHECK ((length(referrer) <= 120)),
    CONSTRAINT page_events_section_check CHECK ((length(section) <= 80)),
    CONSTRAINT page_events_session_check CHECK ((session ~ '^[A-Za-z0-9-]{8,64}$'::text)),
    CONSTRAINT page_events_source_check CHECK ((length(source) <= 80)),
    CONSTRAINT page_events_target_check CHECK ((length(target) <= 120)),
    CONSTRAINT page_events_visitor_check CHECK ((visitor ~ '^[A-Za-z0-9-]{8,64}$'::text))
);


--
-- Name: page_events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.page_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.page_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: page_stats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.page_stats (
    event_id uuid NOT NULL,
    day date NOT NULL,
    visitantes integer NOT NULL,
    sesiones integer NOT NULL,
    vistas integer NOT NULL,
    clics integer NOT NULL,
    con_cuenta integer NOT NULL,
    paginas jsonb DEFAULT '[]'::jsonb NOT NULL,
    fuentes jsonb DEFAULT '[]'::jsonb NOT NULL,
    dispositivos jsonb DEFAULT '{}'::jsonb NOT NULL,
    clics_top jsonb DEFAULT '[]'::jsonb NOT NULL,
    scroll jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_attempts (
    provider text DEFAULT 'mercadopago'::text NOT NULL,
    provider_payment_id text NOT NULL,
    order_id uuid NOT NULL,
    event_id uuid NOT NULL,
    status text NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    currency text,
    approved_at timestamp with time zone,
    refunded_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    dni text DEFAULT ''::text NOT NULL,
    phone text,
    birth_date date,
    marketing_opt_in boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: promoter_goals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promoter_goals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    min_count integer NOT NULL,
    reward integer NOT NULL,
    promoter_id uuid,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    reward_ticket_type_id uuid,
    reward_quantity integer DEFAULT 1 NOT NULL,
    CONSTRAINT promoter_goals_min_count_check CHECK ((min_count > 0)),
    CONSTRAINT promoter_goals_reward_check CHECK ((reward >= 0)),
    CONSTRAINT promoter_goals_reward_quantity_check CHECK (((reward_quantity >= 1) AND (reward_quantity <= 100)))
);


--
-- Name: promoter_payouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promoter_payouts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    promoter_id uuid NOT NULL,
    amount integer NOT NULL,
    note text,
    at timestamp with time zone DEFAULT now() NOT NULL,
    by uuid DEFAULT auth.uid() NOT NULL,
    method text DEFAULT 'plata'::text NOT NULL,
    benefit_id uuid,
    CONSTRAINT promoter_payouts_amount_check CHECK ((amount > 0)),
    CONSTRAINT promoter_payouts_method_check CHECK ((method = ANY (ARRAY['plata'::text, 'consumo'::text])))
);


--
-- Name: COLUMN promoter_payouts.method; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promoter_payouts.method IS 'plata = transferencia o efectivo; consumo = saldo de barra (benefit_id).';


--
-- Name: promoter_stats; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.promoter_stats WITH (security_invoker='true') AS
 SELECT event_id,
    promoter_id,
    count(*) FILTER (WHERE (status = 'pagada'::public.order_status)) AS orders,
    COALESCE(sum(subtotal) FILTER (WHERE (status = 'pagada'::public.order_status)), (0)::bigint) AS revenue,
    COALESCE(sum(subtotal) FILTER (WHERE ((status = 'pagada'::public.order_status) AND (channel = 'online'::public.sale_channel))), (0)::bigint) AS online,
    COALESCE(sum(subtotal) FILTER (WHERE ((status = 'pagada'::public.order_status) AND (channel = 'efectivo'::public.sale_channel))), (0)::bigint) AS cash
   FROM public.orders o
  WHERE (promoter_id IS NOT NULL)
  GROUP BY event_id, promoter_id;


--
-- Name: promoters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promoters (
    user_id uuid NOT NULL,
    event_id uuid NOT NULL,
    code text NOT NULL,
    slug text NOT NULL,
    guest_quota integer DEFAULT 10 NOT NULL,
    cash_limit integer DEFAULT 100000 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    can_sell boolean DEFAULT false NOT NULL
);


--
-- Name: push_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_outbox (
    id bigint NOT NULL,
    event_id uuid,
    order_id uuid,
    only_user uuid,
    title text,
    body text,
    url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    error text
);


--
-- Name: push_outbox_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.push_outbox ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.push_outbox_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_ok_at timestamp with time zone,
    disabled_at timestamp with time zone,
    failures integer DEFAULT 0 NOT NULL
);


--
-- Name: qr_scans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qr_scans (
    id bigint NOT NULL,
    event_id uuid NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    logged_at timestamp with time zone DEFAULT now() NOT NULL,
    place text NOT NULL,
    action text NOT NULL,
    ok boolean NOT NULL,
    reason text,
    ticket_id uuid,
    holder_name text,
    holder_dni text,
    ticket_type text,
    vip boolean,
    balance integer,
    balance_due integer,
    group_size integer,
    admitted integer,
    fixed_qr boolean,
    gate text,
    device text,
    scanned_by uuid,
    token_hint text,
    CONSTRAINT qr_scans_action_check CHECK ((action = ANY (ARRAY['ingreso'::text, 'grupo'::text, 'grupo_ingreso'::text, 'manual'::text, 'sin_senal'::text, 'consulta'::text]))),
    CONSTRAINT qr_scans_place_check CHECK ((place = ANY (ARRAY['puerta'::text, 'barra'::text])))
);


--
-- Name: qr_scans_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.qr_scans ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.qr_scans_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: recon_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recon_items (
    kind text NOT NULL,
    ref_id uuid NOT NULL,
    event_id uuid NOT NULL,
    status text NOT NULL,
    payment_id text,
    matched_by text DEFAULT 'auto'::text NOT NULL,
    note text,
    checked_at timestamp with time zone DEFAULT now() NOT NULL,
    matched_at timestamp with time zone,
    decided_by uuid,
    CONSTRAINT recon_items_kind_check CHECK ((kind = ANY (ARRAY['orden'::text, 'barra'::text]))),
    CONSTRAINT recon_items_matched_by_check CHECK ((matched_by = ANY (ARRAY['auto'::text, 'manual'::text]))),
    CONSTRAINT recon_items_status_check CHECK ((status = ANY (ARRAY['conciliada'::text, 'error'::text, 'manual'::text])))
);


--
-- Name: recon_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recon_runs (
    id bigint NOT NULL,
    event_id uuid NOT NULL,
    source text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    window_start timestamp with time zone,
    ok boolean NOT NULL,
    fetched integer DEFAULT 0 NOT NULL,
    matched integer DEFAULT 0 NOT NULL,
    errors integer DEFAULT 0 NOT NULL,
    message text,
    CONSTRAINT recon_runs_source_check CHECK ((source = ANY (ARRAY['auto'::text, 'manual'::text])))
);


--
-- Name: recon_runs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.recon_runs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.recon_runs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: regret_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.regret_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    event_id uuid NOT NULL,
    name text NOT NULL,
    dni text NOT NULL,
    email text NOT NULL,
    order_ref text,
    order_id uuid,
    in_term boolean DEFAULT true NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    CONSTRAINT regret_requests_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'resuelto'::text, 'rechazado'::text])))
);


--
-- Name: ticket_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    name text NOT NULL,
    kind public.ticket_kind NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    people_per_unit integer DEFAULT 1 NOT NULL,
    bar_credit integer DEFAULT 0 NOT NULL,
    max_per_order integer DEFAULT 10 NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    sector text DEFAULT 'comun'::text NOT NULL,
    vip boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    sellable boolean DEFAULT true NOT NULL,
    group_pass boolean DEFAULT true NOT NULL,
    detail text DEFAULT ''::text NOT NULL,
    commission_pct numeric(5,2),
    archived_at timestamp with time zone,
    card_icon text,
    sold_outside boolean DEFAULT false NOT NULL,
    allow_deposit boolean DEFAULT false NOT NULL,
    CONSTRAINT ticket_types_bar_credit_check CHECK ((bar_credit >= 0)),
    CONSTRAINT ticket_types_commission_pct_check CHECK (((commission_pct >= (0)::numeric) AND (commission_pct <= (100)::numeric))),
    CONSTRAINT ticket_types_max_per_order_check CHECK ((max_per_order > 0)),
    CONSTRAINT ticket_types_people_per_unit_check CHECK ((people_per_unit > 0)),
    CONSTRAINT ticket_types_sector_check CHECK ((sector = ANY (ARRAY['comun'::text, 'vip'::text])))
);


--
-- Name: COLUMN ticket_types.sellable; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ticket_types.sellable IS 'false = no se vende en la web (solo se regala desde Beneficios).';


--
-- Name: COLUMN ticket_types.group_pass; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ticket_types.group_pass IS 'true = un QR por compra que hace entrar a todo el grupo.';


--
-- Name: COLUMN ticket_types.commission_pct; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ticket_types.commission_pct IS 'Comisión % del pública por cada venta de este producto. Si es null, el producto cuenta para los objetivos por cantidad.';


--
-- Name: COLUMN ticket_types.card_icon; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ticket_types.card_icon IS 'Identificador del ícono decorativo de la card VIP. NULL = sin ícono.';


--
-- Name: COLUMN ticket_types.allow_deposit; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ticket_types.allow_deposit IS 'true = mesas y vouchers VIP admiten seña en links de venta; false = se paga completo.';


--
-- Name: sales_by_day; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.sales_by_day WITH (security_invoker='true') AS
 SELECT o.event_id,
    ((o.paid_at AT TIME ZONE 'America/Argentina/Buenos_Aires'::text))::date AS day,
    o.channel,
    sum((oi.quantity * tt.people_per_unit)) AS people,
    sum((oi.quantity * oi.unit_price)) AS amount
   FROM ((public.orders o
     JOIN public.order_items oi ON ((oi.order_id = o.id)))
     JOIN public.ticket_types tt ON ((tt.id = oi.ticket_type_id)))
  WHERE (o.status = 'pagada'::public.order_status)
  GROUP BY o.event_id, (((o.paid_at AT TIME ZONE 'America/Argentina/Buenos_Aires'::text))::date), o.channel;


--
-- Name: sales_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_links (
    token uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    promoter_id uuid NOT NULL,
    created_by uuid NOT NULL,
    items jsonb NOT NULL,
    full_total integer NOT NULL,
    pay_now integer NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    order_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sales_links_check CHECK (((pay_now > 0) AND (pay_now <= full_total))),
    CONSTRAINT sales_links_full_total_check CHECK ((full_total > 0))
);


--
-- Name: sandbox_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sandbox_accounts (
    user_id uuid NOT NULL,
    event_id uuid NOT NULL,
    email text NOT NULL,
    password text NOT NULL,
    name text NOT NULL,
    role text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ticket_secrets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_secrets (
    ticket_id uuid NOT NULL,
    secret text DEFAULT encode(extensions.gen_random_bytes(16), 'hex'::text) NOT NULL,
    rotated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tickets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    event_id uuid NOT NULL,
    ticket_type_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    owner_id uuid,
    holder_name text NOT NULL,
    holder_dni text NOT NULL,
    holder_email text,
    status public.ticket_status DEFAULT 'valida'::public.ticket_status NOT NULL,
    wallet_id uuid,
    seat_role text,
    promoter_id uuid,
    used_at timestamp with time zone,
    transfers integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    pass_id uuid,
    CONSTRAINT tickets_seat_role_check CHECK ((seat_role = ANY (ARRAY['titular'::text, 'invitado'::text])))
);


--
-- Name: COLUMN tickets.pass_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tickets.pass_id IS 'Grupo: id de la entrada del titular. El QR del titular hace entrar a todo el grupo.';


--
-- Name: wallet_txns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallet_txns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    wallet_id uuid NOT NULL,
    amount integer NOT NULL,
    reason text NOT NULL,
    bar_sale_id uuid,
    at timestamp with time zone DEFAULT now() NOT NULL,
    by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wallet_txns_reason_check CHECK ((reason = ANY (ARRAY['credito_inicial'::text, 'consumo'::text, 'ajuste'::text])))
);


--
-- Name: wallets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    label text NOT NULL,
    initial integer NOT NULL,
    balance integer NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wallets_balance_check CHECK ((balance >= 0)),
    CONSTRAINT wallets_initial_check CHECK ((initial >= 0))
);


--
-- Name: web_content; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.web_content (
    scope text NOT NULL,
    draft jsonb,
    published jsonb,
    draft_at timestamp with time zone,
    draft_by uuid,
    published_at timestamp with time zone,
    published_by uuid,
    CONSTRAINT web_content_scope_check CHECK (((scope = 'marca'::text) OR (scope ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)))
);


--
-- Name: web_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.web_versions (
    id bigint NOT NULL,
    scope text NOT NULL,
    content jsonb NOT NULL,
    published_at timestamp with time zone DEFAULT now() NOT NULL,
    published_by uuid
);


--
-- Name: web_versions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.web_versions ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.web_versions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: backups backups_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.backups
    ADD CONSTRAINT backups_pkey PRIMARY KEY (slot);


--
-- Name: checkout_attempts checkout_attempts_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.checkout_attempts
    ADD CONSTRAINT checkout_attempts_pkey PRIMARY KEY (buyer_id, attempt_id);


--
-- Name: event_devices event_devices_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.event_devices
    ADD CONSTRAINT event_devices_pkey PRIMARY KEY (event_id, user_id, device, area);


--
-- Name: health_alerts health_alerts_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.health_alerts
    ADD CONSTRAINT health_alerts_pkey PRIMARY KEY (key);


--
-- Name: mail_state mail_state_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.mail_state
    ADD CONSTRAINT mail_state_pkey PRIMARY KEY (id);


--
-- Name: push_keys push_keys_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.push_keys
    ADD CONSTRAINT push_keys_pkey PRIMARY KEY (id);


--
-- Name: recon_state recon_state_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.recon_state
    ADD CONSTRAINT recon_state_pkey PRIMARY KEY (id);


--
-- Name: team_removed team_removed_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.team_removed
    ADD CONSTRAINT team_removed_pkey PRIMARY KEY (event_id, user_id, role);


--
-- Name: tick_errors tick_errors_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.tick_errors
    ADD CONSTRAINT tick_errors_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: bar_closings bar_closings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_closings
    ADD CONSTRAINT bar_closings_pkey PRIMARY KEY (id);


--
-- Name: bar_product_costs bar_product_costs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_product_costs
    ADD CONSTRAINT bar_product_costs_pkey PRIMARY KEY (product_id);


--
-- Name: bar_products bar_products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_products
    ADD CONSTRAINT bar_products_pkey PRIMARY KEY (id);


--
-- Name: bar_sales bar_sales_client_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_sales
    ADD CONSTRAINT bar_sales_client_ref_key UNIQUE (client_ref);


--
-- Name: bar_sales bar_sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_sales
    ADD CONSTRAINT bar_sales_pkey PRIMARY KEY (id);


--
-- Name: bar_shifts bar_shifts_open_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_shifts
    ADD CONSTRAINT bar_shifts_open_ref_key UNIQUE (open_ref);


--
-- Name: bar_shifts bar_shifts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_shifts
    ADD CONSTRAINT bar_shifts_pkey PRIMARY KEY (id);


--
-- Name: bar_stock_counts bar_stock_counts_client_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_stock_counts
    ADD CONSTRAINT bar_stock_counts_client_ref_key UNIQUE (client_ref);


--
-- Name: bar_stock_counts bar_stock_counts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_stock_counts
    ADD CONSTRAINT bar_stock_counts_pkey PRIMARY KEY (id);


--
-- Name: bar_void_requests bar_void_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_void_requests
    ADD CONSTRAINT bar_void_requests_pkey PRIMARY KEY (id);


--
-- Name: bar_withdrawals bar_withdrawals_client_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_withdrawals
    ADD CONSTRAINT bar_withdrawals_client_ref_key UNIQUE (client_ref);


--
-- Name: bar_withdrawals bar_withdrawals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_withdrawals
    ADD CONSTRAINT bar_withdrawals_pkey PRIMARY KEY (id);


--
-- Name: batches batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batches
    ADD CONSTRAINT batches_pkey PRIMARY KEY (id);


--
-- Name: benefit_links benefit_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefit_links
    ADD CONSTRAINT benefit_links_pkey PRIMARY KEY (id);


--
-- Name: benefit_links benefit_links_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefit_links
    ADD CONSTRAINT benefit_links_token_key UNIQUE (token);


--
-- Name: benefits benefits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefits
    ADD CONSTRAINT benefits_pkey PRIMARY KEY (id);


--
-- Name: blacklist blacklist_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blacklist
    ADD CONSTRAINT blacklist_pkey PRIMARY KEY (event_id, dni);


--
-- Name: cash_ledger cash_ledger_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_ledger
    ADD CONSTRAINT cash_ledger_pkey PRIMARY KEY (id);


--
-- Name: checkins checkins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_pkey PRIMARY KEY (id);


--
-- Name: commission_rules commission_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.commission_rules
    ADD CONSTRAINT commission_rules_pkey PRIMARY KEY (id);


--
-- Name: coupons coupons_event_id_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_event_id_code_key UNIQUE (event_id, code);


--
-- Name: coupons coupons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_pkey PRIMARY KEY (id);


--
-- Name: event_incidents event_incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_incidents
    ADD CONSTRAINT event_incidents_pkey PRIMARY KEY (id);


--
-- Name: event_invitations event_invitations_event_id_email_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_invitations
    ADD CONSTRAINT event_invitations_event_id_email_role_key UNIQUE (event_id, email, role);


--
-- Name: event_invitations event_invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_invitations
    ADD CONSTRAINT event_invitations_pkey PRIMARY KEY (id);


--
-- Name: event_reminders event_reminders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_reminders
    ADD CONSTRAINT event_reminders_pkey PRIMARY KEY (id);


--
-- Name: event_roles event_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_roles
    ADD CONSTRAINT event_roles_pkey PRIMARY KEY (user_id, event_id, role);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: goal_awards goal_awards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goal_awards
    ADD CONSTRAINT goal_awards_pkey PRIMARY KEY (goal_id, promoter_id);


--
-- Name: guest_access guest_access_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_access
    ADD CONSTRAINT guest_access_pkey PRIMARY KEY (event_id, user_id);


--
-- Name: guest_list guest_list_event_id_dni_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_list
    ADD CONSTRAINT guest_list_event_id_dni_key UNIQUE (event_id, dni);


--
-- Name: guest_list guest_list_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_list
    ADD CONSTRAINT guest_list_pkey PRIMARY KEY (id);


--
-- Name: inbound_emails inbound_emails_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_emails
    ADD CONSTRAINT inbound_emails_pkey PRIMARY KEY (id);


--
-- Name: inbound_emails inbound_emails_provider_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_emails
    ADD CONSTRAINT inbound_emails_provider_id_key UNIQUE (provider_id);


--
-- Name: mail_outbox mail_outbox_dedupe_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mail_outbox
    ADD CONSTRAINT mail_outbox_dedupe_key UNIQUE (dedupe);


--
-- Name: mail_outbox mail_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mail_outbox
    ADD CONSTRAINT mail_outbox_pkey PRIMARY KEY (id);


--
-- Name: mp_payments mp_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mp_payments
    ADD CONSTRAINT mp_payments_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (order_id, batch_id);


--
-- Name: order_refund_reservations order_refund_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refund_reservations
    ADD CONSTRAINT order_refund_reservations_pkey PRIMARY KEY (order_id);


--
-- Name: orders orders_mp_payment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_mp_payment_id_key UNIQUE (mp_payment_id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: orders orders_short_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_short_code_key UNIQUE (short_code);


--
-- Name: outside_sales outside_sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outside_sales
    ADD CONSTRAINT outside_sales_pkey PRIMARY KEY (id);


--
-- Name: outside_sales outside_sales_ticket_type_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outside_sales
    ADD CONSTRAINT outside_sales_ticket_type_id_key UNIQUE (ticket_type_id);


--
-- Name: page_events page_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.page_events
    ADD CONSTRAINT page_events_pkey PRIMARY KEY (id);


--
-- Name: page_stats page_stats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.page_stats
    ADD CONSTRAINT page_stats_pkey PRIMARY KEY (event_id, day);


--
-- Name: payment_attempts payment_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_attempts
    ADD CONSTRAINT payment_attempts_pkey PRIMARY KEY (provider, provider_payment_id);


--
-- Name: profiles profiles_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_email_key UNIQUE (email);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: promoter_goals promoter_goals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoter_goals
    ADD CONSTRAINT promoter_goals_pkey PRIMARY KEY (id);


--
-- Name: promoter_payouts promoter_payouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoter_payouts
    ADD CONSTRAINT promoter_payouts_pkey PRIMARY KEY (id);


--
-- Name: promoters promoters_event_id_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoters
    ADD CONSTRAINT promoters_event_id_code_key UNIQUE (event_id, code);


--
-- Name: promoters promoters_event_id_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoters
    ADD CONSTRAINT promoters_event_id_slug_key UNIQUE (event_id, slug);


--
-- Name: promoters promoters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoters
    ADD CONSTRAINT promoters_pkey PRIMARY KEY (user_id, event_id);


--
-- Name: push_outbox push_outbox_order_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_outbox
    ADD CONSTRAINT push_outbox_order_id_key UNIQUE (order_id);


--
-- Name: push_outbox push_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_outbox
    ADD CONSTRAINT push_outbox_pkey PRIMARY KEY (id);


--
-- Name: push_subscriptions push_subscriptions_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint);


--
-- Name: push_subscriptions push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: qr_scans qr_scans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qr_scans
    ADD CONSTRAINT qr_scans_pkey PRIMARY KEY (id);


--
-- Name: recon_items recon_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recon_items
    ADD CONSTRAINT recon_items_pkey PRIMARY KEY (kind, ref_id);


--
-- Name: recon_runs recon_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recon_runs
    ADD CONSTRAINT recon_runs_pkey PRIMARY KEY (id);


--
-- Name: regret_requests regret_requests_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regret_requests
    ADD CONSTRAINT regret_requests_code_key UNIQUE (code);


--
-- Name: regret_requests regret_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regret_requests
    ADD CONSTRAINT regret_requests_pkey PRIMARY KEY (id);


--
-- Name: sales_links sales_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_links
    ADD CONSTRAINT sales_links_pkey PRIMARY KEY (token);


--
-- Name: sandbox_accounts sandbox_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sandbox_accounts
    ADD CONSTRAINT sandbox_accounts_pkey PRIMARY KEY (user_id);


--
-- Name: ticket_secrets ticket_secrets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_secrets
    ADD CONSTRAINT ticket_secrets_pkey PRIMARY KEY (ticket_id);


--
-- Name: ticket_types ticket_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_types
    ADD CONSTRAINT ticket_types_pkey PRIMARY KEY (id);


--
-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id);


--
-- Name: wallet_txns wallet_txns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_txns
    ADD CONSTRAINT wallet_txns_pkey PRIMARY KEY (id);


--
-- Name: wallets wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_pkey PRIMARY KEY (id);


--
-- Name: web_content web_content_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_content
    ADD CONSTRAINT web_content_pkey PRIMARY KEY (scope);


--
-- Name: web_versions web_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_versions
    ADD CONSTRAINT web_versions_pkey PRIMARY KEY (id);


--
-- Name: audit_log_event_id_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_event_id_at_idx ON public.audit_log USING btree (event_id, at DESC);


--
-- Name: audit_log_event_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_event_id_idx ON public.audit_log USING btree (event_id, id);


--
-- Name: bar_closings_latest_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_closings_latest_idx ON public.bar_closings USING btree (event_id, station, period_end DESC);


--
-- Name: bar_product_costs_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_product_costs_event_idx ON public.bar_product_costs USING btree (event_id);


--
-- Name: bar_products_event_name_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX bar_products_event_name_uq ON public.bar_products USING btree (event_id, lower(btrim(name)));


--
-- Name: bar_sales_cash_period_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_sales_cash_period_idx ON public.bar_sales USING btree (event_id, station, accepted_at) WHERE ((extra_method = 'efectivo'::text) AND (voided_at IS NULL));


--
-- Name: bar_sales_event_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_sales_event_updated_idx ON public.bar_sales USING btree (event_id, updated_at);


--
-- Name: bar_sales_shift_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_sales_shift_idx ON public.bar_sales USING btree (shift_id);


--
-- Name: bar_shifts_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_shifts_event_idx ON public.bar_shifts USING btree (event_id, opened_at);


--
-- Name: bar_shifts_one_open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX bar_shifts_one_open ON public.bar_shifts USING btree (event_id, user_id) WHERE (closed_at IS NULL);


--
-- Name: bar_shifts_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_shifts_user_idx ON public.bar_shifts USING btree (user_id);


--
-- Name: bar_stock_counts_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_stock_counts_event_idx ON public.bar_stock_counts USING btree (event_id);


--
-- Name: bar_stock_counts_product_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_stock_counts_product_idx ON public.bar_stock_counts USING btree (product_id, kind, at DESC);


--
-- Name: bar_void_requests_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_void_requests_event_idx ON public.bar_void_requests USING btree (event_id, status);


--
-- Name: bar_void_requests_one_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX bar_void_requests_one_pending ON public.bar_void_requests USING btree (sale_id) WHERE (status = 'pendiente'::text);


--
-- Name: bar_withdrawals_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_withdrawals_event_idx ON public.bar_withdrawals USING btree (event_id);


--
-- Name: bar_withdrawals_shift_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bar_withdrawals_shift_idx ON public.bar_withdrawals USING btree (shift_id);


--
-- Name: batches_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX batches_type_idx ON public.batches USING btree (ticket_type_id);


--
-- Name: batches_type_name_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX batches_type_name_uq ON public.batches USING btree (ticket_type_id, lower(btrim(name)));


--
-- Name: benefit_links_benefit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX benefit_links_benefit ON public.benefit_links USING btree (benefit_id);


--
-- Name: benefit_links_claimed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX benefit_links_claimed ON public.benefit_links USING btree (claimed_by);


--
-- Name: benefit_links_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX benefit_links_event_idx ON public.benefit_links USING btree (event_id);


--
-- Name: benefit_links_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX benefit_links_order_idx ON public.benefit_links USING btree (order_id);


--
-- Name: benefits_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX benefits_event_idx ON public.benefits USING btree (event_id);


--
-- Name: cash_ledger_event_id_promoter_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cash_ledger_event_id_promoter_id_idx ON public.cash_ledger USING btree (event_id, promoter_id);


--
-- Name: cash_ledger_event_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cash_ledger_event_updated_idx ON public.cash_ledger USING btree (event_id, updated_at);


--
-- Name: checkins_event_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkins_event_updated_idx ON public.checkins USING btree (event_id, updated_at);


--
-- Name: event_incidents_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_incidents_open_idx ON public.event_incidents USING btree (event_id, severity, created_at DESC) WHERE (resolved_at IS NULL);


--
-- Name: event_invitations_accepted_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_invitations_accepted_user_idx ON public.event_invitations USING btree (accepted_user);


--
-- Name: event_invitations_created_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_invitations_created_by_idx ON public.event_invitations USING btree (created_by);


--
-- Name: event_invitations_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_invitations_email_idx ON public.event_invitations USING btree (email) WHERE (accepted_at IS NULL);


--
-- Name: event_invitations_parent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_invitations_parent_idx ON public.event_invitations USING btree (parent_id);


--
-- Name: event_reminders_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_reminders_due_idx ON public.event_reminders USING btree (remind_at) WHERE ((completed_at IS NULL) AND (cancelled_at IS NULL) AND (queued_at IS NULL));


--
-- Name: event_reminders_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_reminders_event_idx ON public.event_reminders USING btree (event_id);


--
-- Name: event_roles_event_id_role_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_roles_event_id_role_idx ON public.event_roles USING btree (event_id, role);


--
-- Name: event_roles_parent_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_roles_parent_id_idx ON public.event_roles USING btree (parent_id);


--
-- Name: fk_bar_products_event_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_bar_products_event_id_fkey ON public.bar_products USING btree (event_id);


--
-- Name: fk_bar_sales_by_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_bar_sales_by_fkey ON public.bar_sales USING btree (by);


--
-- Name: fk_bar_sales_event_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_bar_sales_event_id_fkey ON public.bar_sales USING btree (event_id);


--
-- Name: fk_bar_sales_wallet_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_bar_sales_wallet_id_fkey ON public.bar_sales USING btree (wallet_id);


--
-- Name: fk_blacklist_by_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_blacklist_by_fkey ON public.blacklist USING btree (by);


--
-- Name: fk_cash_ledger_by_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_cash_ledger_by_fkey ON public.cash_ledger USING btree (by);


--
-- Name: fk_cash_ledger_order_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_cash_ledger_order_id_fkey ON public.cash_ledger USING btree (order_id);


--
-- Name: fk_cash_ledger_organizer_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_cash_ledger_organizer_id_fkey ON public.cash_ledger USING btree (organizer_id);


--
-- Name: fk_cash_ledger_promoter_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_cash_ledger_promoter_id_fkey ON public.cash_ledger USING btree (promoter_id);


--
-- Name: fk_cash_ledger_reconciled_by_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_cash_ledger_reconciled_by_fkey ON public.cash_ledger USING btree (reconciled_by);


--
-- Name: fk_checkins_event_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_checkins_event_id_fkey ON public.checkins USING btree (event_id);


--
-- Name: fk_checkins_guest_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_checkins_guest_id_fkey ON public.checkins USING btree (guest_id);


--
-- Name: fk_checkins_scanned_by_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_checkins_scanned_by_fkey ON public.checkins USING btree (scanned_by);


--
-- Name: fk_checkins_ticket_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_checkins_ticket_id_fkey ON public.checkins USING btree (ticket_id);


--
-- Name: fk_commission_rules_batch_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_commission_rules_batch_id_fkey ON public.commission_rules USING btree (batch_id);


--
-- Name: fk_commission_rules_event_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_commission_rules_event_id_fkey ON public.commission_rules USING btree (event_id);


--
-- Name: fk_commission_rules_promoter_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_commission_rules_promoter_id_fkey ON public.commission_rules USING btree (promoter_id);


--
-- Name: fk_commission_rules_ticket_type_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_commission_rules_ticket_type_id_fkey ON public.commission_rules USING btree (ticket_type_id);


--
-- Name: fk_coupons_promoter_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_coupons_promoter_id_fkey ON public.coupons USING btree (promoter_id);


--
-- Name: fk_guest_list_promoter_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_guest_list_promoter_id_fkey ON public.guest_list USING btree (promoter_id);


--
-- Name: fk_order_items_batch_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_order_items_batch_id_fkey ON public.order_items USING btree (batch_id);


--
-- Name: fk_order_items_ticket_type_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_order_items_ticket_type_id_fkey ON public.order_items USING btree (ticket_type_id);


--
-- Name: fk_orders_created_by_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_orders_created_by_fkey ON public.orders USING btree (created_by);


--
-- Name: fk_tickets_batch_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_tickets_batch_id_fkey ON public.tickets USING btree (batch_id);


--
-- Name: fk_tickets_order_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_tickets_order_id_fkey ON public.tickets USING btree (order_id);


--
-- Name: fk_tickets_ticket_type_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_tickets_ticket_type_id_fkey ON public.tickets USING btree (ticket_type_id);


--
-- Name: fk_tickets_wallet_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_tickets_wallet_id_fkey ON public.tickets USING btree (wallet_id);


--
-- Name: fk_wallet_txns_by_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_wallet_txns_by_fkey ON public.wallet_txns USING btree (by);


--
-- Name: fk_wallet_txns_wallet_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_wallet_txns_wallet_id_fkey ON public.wallet_txns USING btree (wallet_id);


--
-- Name: fk_wallets_event_id_fkey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fk_wallets_event_id_fkey ON public.wallets USING btree (event_id);


--
-- Name: goal_awards_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX goal_awards_order_idx ON public.goal_awards USING btree (order_id);


--
-- Name: goal_awards_promoter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX goal_awards_promoter_idx ON public.goal_awards USING btree (promoter_id);


--
-- Name: guest_access_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_access_user_idx ON public.guest_access USING btree (user_id);


--
-- Name: guest_list_event_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_list_event_updated_idx ON public.guest_list USING btree (event_id, updated_at);


--
-- Name: inbound_emails_event_received_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbound_emails_event_received_idx ON public.inbound_emails USING btree (event_id, received_at DESC);


--
-- Name: mail_outbox_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mail_outbox_due ON public.mail_outbox USING btree (next_try_at, created_at) WHERE (status = ANY (ARRAY['pendiente'::text, 'enviando'::text]));


--
-- Name: mail_outbox_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mail_outbox_event ON public.mail_outbox USING btree (event_id, created_at DESC);


--
-- Name: mail_outbox_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mail_outbox_order ON public.mail_outbox USING btree (order_id) WHERE (order_id IS NOT NULL);


--
-- Name: mail_outbox_pass; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mail_outbox_pass ON public.mail_outbox USING btree (pass_id) WHERE (pass_id IS NOT NULL);


--
-- Name: mp_payments_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mp_payments_event_idx ON public.mp_payments USING btree (event_id, date_approved DESC);


--
-- Name: orders_buyer_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_buyer_id_idx ON public.orders USING btree (buyer_id);


--
-- Name: orders_event_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_event_id_status_idx ON public.orders USING btree (event_id, status);


--
-- Name: orders_event_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_event_updated_idx ON public.orders USING btree (event_id, updated_at);


--
-- Name: orders_promoter_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_promoter_id_idx ON public.orders USING btree (promoter_id);


--
-- Name: outside_sales_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outside_sales_event_idx ON public.outside_sales USING btree (event_id);


--
-- Name: page_events_event_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX page_events_event_at_idx ON public.page_events USING btree (event_id, at);


--
-- Name: page_events_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX page_events_user_idx ON public.page_events USING btree (user_id) WHERE (user_id IS NOT NULL);


--
-- Name: page_events_visitor_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX page_events_visitor_idx ON public.page_events USING btree (visitor, at);


--
-- Name: payment_attempts_event_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_attempts_event_status ON public.payment_attempts USING btree (event_id, status, created_at DESC);


--
-- Name: payment_attempts_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_attempts_order ON public.payment_attempts USING btree (order_id, created_at DESC);


--
-- Name: profiles_dni_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX profiles_dni_idx ON public.profiles USING btree (dni);


--
-- Name: promoter_goals_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX promoter_goals_event ON public.promoter_goals USING btree (event_id);


--
-- Name: promoter_goals_reward_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX promoter_goals_reward_type_idx ON public.promoter_goals USING btree (reward_ticket_type_id);


--
-- Name: promoter_payouts_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX promoter_payouts_event ON public.promoter_payouts USING btree (event_id, promoter_id);


--
-- Name: promoter_payouts_promoter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX promoter_payouts_promoter_idx ON public.promoter_payouts USING btree (promoter_id);


--
-- Name: push_outbox_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_outbox_event_idx ON public.push_outbox USING btree (event_id);


--
-- Name: push_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_outbox_pending ON public.push_outbox USING btree (created_at) WHERE (sent_at IS NULL);


--
-- Name: push_subscriptions_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);


--
-- Name: qr_scans_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX qr_scans_event_idx ON public.qr_scans USING btree (event_id, at DESC);


--
-- Name: qr_scans_ticket_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX qr_scans_ticket_idx ON public.qr_scans USING btree (ticket_id, at DESC);


--
-- Name: recon_items_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recon_items_event_idx ON public.recon_items USING btree (event_id, status);


--
-- Name: recon_items_one_payment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX recon_items_one_payment ON public.recon_items USING btree (payment_id) WHERE ((status = ANY (ARRAY['conciliada'::text, 'manual'::text])) AND (payment_id IS NOT NULL));


--
-- Name: recon_runs_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recon_runs_event_idx ON public.recon_runs USING btree (event_id, started_at DESC);


--
-- Name: regret_requests_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX regret_requests_event ON public.regret_requests USING btree (event_id, created_at DESC);


--
-- Name: regret_requests_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX regret_requests_order_idx ON public.regret_requests USING btree (order_id);


--
-- Name: roles_user_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX roles_user_active_idx ON public.event_roles USING btree (user_id, active);


--
-- Name: sales_links_created_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sales_links_created_by_idx ON public.sales_links USING btree (created_by);


--
-- Name: sales_links_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sales_links_event_idx ON public.sales_links USING btree (event_id);


--
-- Name: sales_links_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sales_links_order_idx ON public.sales_links USING btree (order_id);


--
-- Name: sales_links_promoter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sales_links_promoter_idx ON public.sales_links USING btree (promoter_id);


--
-- Name: sandbox_accounts_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sandbox_accounts_event_idx ON public.sandbox_accounts USING btree (event_id);


--
-- Name: ticket_types_event_archived_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ticket_types_event_archived_idx ON public.ticket_types USING btree (event_id, archived_at) WHERE (archived_at IS NOT NULL);


--
-- Name: ticket_types_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ticket_types_event_idx ON public.ticket_types USING btree (event_id);


--
-- Name: ticket_types_event_name_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ticket_types_event_name_uq ON public.ticket_types USING btree (event_id, lower(btrim(name))) WHERE (archived_at IS NULL);


--
-- Name: tickets_event_id_holder_dni_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_event_id_holder_dni_idx ON public.tickets USING btree (event_id, holder_dni);


--
-- Name: tickets_event_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_event_updated_idx ON public.tickets USING btree (event_id, updated_at);


--
-- Name: tickets_owner_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_owner_event_idx ON public.tickets USING btree (owner_id, event_id);


--
-- Name: tickets_owner_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_owner_id_idx ON public.tickets USING btree (owner_id);


--
-- Name: tickets_pass; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_pass ON public.tickets USING btree (pass_id);


--
-- Name: tickets_promoter_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_promoter_id_idx ON public.tickets USING btree (promoter_id);


--
-- Name: wallet_txns_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wallet_txns_updated_idx ON public.wallet_txns USING btree (wallet_id, updated_at);


--
-- Name: wallets_event_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wallets_event_updated_idx ON public.wallets USING btree (event_id, updated_at);


--
-- Name: web_versions_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX web_versions_scope ON public.web_versions USING btree (scope, published_at DESC);


--
-- Name: batches audit_batches; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_batches AFTER UPDATE ON public.batches FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: batches audit_batches_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_batches_ins AFTER INSERT OR DELETE ON public.batches FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: blacklist audit_blacklist; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_blacklist AFTER INSERT OR DELETE ON public.blacklist FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: coupons audit_coupons; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_coupons AFTER INSERT OR DELETE OR UPDATE ON public.coupons FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: events audit_events; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_events AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: event_invitations audit_invitations; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_invitations AFTER INSERT OR DELETE ON public.event_invitations FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: bar_products audit_products; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_products AFTER INSERT OR DELETE OR UPDATE ON public.bar_products FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: promoters audit_promoters; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_promoters AFTER UPDATE ON public.promoters FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: event_roles audit_roles; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_roles AFTER INSERT OR DELETE OR UPDATE ON public.event_roles FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: commission_rules audit_rules; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_rules AFTER INSERT OR DELETE OR UPDATE ON public.commission_rules FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: ticket_types audit_ticket_types; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_ticket_types AFTER INSERT OR DELETE OR UPDATE ON public.ticket_types FOR EACH ROW EXECUTE FUNCTION private.trg_audit();


--
-- Name: bar_closings bar_closing_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER bar_closing_immutable BEFORE DELETE OR UPDATE ON public.bar_closings FOR EACH ROW EXECUTE FUNCTION private.bar_closing_immutable();


--
-- Name: bar_products bar_products_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER bar_products_touch BEFORE UPDATE ON public.bar_products FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: bar_sales bar_sale_accept; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER bar_sale_accept BEFORE INSERT ON public.bar_sales FOR EACH ROW EXECUTE FUNCTION private.bar_sale_accept();


--
-- Name: bar_sales bar_sale_shift; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER bar_sale_shift BEFORE INSERT ON public.bar_sales FOR EACH ROW EXECUTE FUNCTION private.bar_sale_shift();


--
-- Name: bar_sales bar_sales_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER bar_sales_touch BEFORE UPDATE ON public.bar_sales FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: bar_shifts bar_shift_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER bar_shift_guard BEFORE DELETE OR UPDATE ON public.bar_shifts FOR EACH ROW EXECUTE FUNCTION private.bar_shift_guard();


--
-- Name: bar_stock_counts bar_stock_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER bar_stock_guard BEFORE DELETE OR UPDATE ON public.bar_stock_counts FOR EACH ROW EXECUTE FUNCTION private.bar_stock_guard();


--
-- Name: batches batches_capacity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER batches_capacity BEFORE UPDATE OF sold, reserved ON public.batches FOR EACH ROW EXECUTE FUNCTION private.enforce_capacity();


--
-- Name: batches batches_sort_order; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER batches_sort_order BEFORE INSERT ON public.batches FOR EACH ROW EXECUTE FUNCTION private.trg_next_sort_order();


--
-- Name: batches batches_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER batches_touch BEFORE UPDATE ON public.batches FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: blacklist blacklist_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER blacklist_touch BEFORE UPDATE ON public.blacklist FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: cash_ledger cash_ledger_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER cash_ledger_touch BEFORE UPDATE ON public.cash_ledger FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: checkins checkins_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkins_touch BEFORE UPDATE ON public.checkins FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: commission_rules commission_rules_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER commission_rules_touch BEFORE UPDATE ON public.commission_rules FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: coupons coupons_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER coupons_touch BEFORE UPDATE ON public.coupons FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: event_incidents event_incidents_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_incidents_touch BEFORE UPDATE ON public.event_incidents FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: event_invitations event_invitations_apply; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_invitations_apply AFTER INSERT ON public.event_invitations FOR EACH ROW EXECUTE FUNCTION private.trg_invitation_apply();


--
-- Name: event_invitations event_invitations_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_invitations_touch BEFORE UPDATE ON public.event_invitations FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: event_reminders event_reminders_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_reminders_touch BEFORE UPDATE ON public.event_reminders FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: event_roles event_roles_guest_reset; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_roles_guest_reset AFTER INSERT OR UPDATE OF active ON public.event_roles FOR EACH ROW EXECUTE FUNCTION private.guest_reset_scopes();


--
-- Name: event_roles event_roles_keep_one_owner; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_roles_keep_one_owner BEFORE UPDATE ON public.event_roles FOR EACH ROW EXECUTE FUNCTION private.trg_keep_one_owner();


--
-- Name: event_roles event_roles_keep_one_owner_del; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_roles_keep_one_owner_del BEFORE DELETE ON public.event_roles FOR EACH ROW EXECUTE FUNCTION private.trg_keep_one_owner_on_delete();


--
-- Name: event_roles event_roles_share; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_roles_share AFTER INSERT OR UPDATE OF active, parent_id, bar_lead ON public.event_roles FOR EACH ROW EXECUTE FUNCTION private.share_role();


--
-- Name: event_roles event_roles_team_removed; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_roles_team_removed BEFORE INSERT ON public.event_roles FOR EACH ROW EXECUTE FUNCTION private.trg_team_removed_guard();


--
-- Name: event_roles event_roles_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER event_roles_touch BEFORE UPDATE ON public.event_roles FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: events events_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER events_touch BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: guest_list guest_list_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guest_list_touch BEFORE UPDATE ON public.guest_list FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: inbound_emails inbound_emails_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inbound_emails_touch BEFORE UPDATE ON public.inbound_emails FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: event_invitations mail_on_invitation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mail_on_invitation AFTER INSERT ON public.event_invitations FOR EACH ROW EXECUTE FUNCTION private.trg_mail_invitation();


--
-- Name: orders mail_on_paid; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mail_on_paid AFTER INSERT OR UPDATE OF status, pay_method ON public.orders FOR EACH ROW EXECUTE FUNCTION private.trg_mail_order();


--
-- Name: tickets mail_on_received; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER mail_on_received AFTER UPDATE ON public.tickets DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.trg_mail_ticket();


--
-- Name: regret_requests mail_on_regret; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mail_on_regret AFTER INSERT OR UPDATE OF status ON public.regret_requests FOR EACH ROW EXECUTE FUNCTION private.trg_mail_regret();


--
-- Name: mail_outbox mail_outbox_sandbox; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mail_outbox_sandbox BEFORE INSERT ON public.mail_outbox FOR EACH ROW EXECUTE FUNCTION private.sandbox_mail_hold();


--
-- Name: mp_payments mp_payments_sandbox; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER mp_payments_sandbox BEFORE INSERT ON public.mp_payments FOR EACH ROW EXECUTE FUNCTION private.sandbox_no_mp();


--
-- Name: order_items order_items_sold_outside; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER order_items_sold_outside BEFORE INSERT ON public.order_items FOR EACH ROW EXECUTE FUNCTION private.block_sold_outside();


--
-- Name: order_items order_items_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER order_items_touch BEFORE UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: orders orders_push_aviso; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER orders_push_aviso AFTER INSERT OR UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION private.push_on_order();


--
-- Name: orders orders_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER orders_touch BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: profiles profiles_apply_invitations; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_apply_invitations AFTER INSERT OR UPDATE OF email ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.trg_profile_invitations();


--
-- Name: profiles profiles_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_touch BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: promoters promoters_share; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER promoters_share AFTER INSERT OR UPDATE OF code, slug, guest_quota, cash_limit, can_sell ON public.promoters FOR EACH ROW EXECUTE FUNCTION private.share_promoter();


--
-- Name: promoters promoters_team_removed; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER promoters_team_removed BEFORE INSERT ON public.promoters FOR EACH ROW EXECUTE FUNCTION private.trg_team_removed_guard();


--
-- Name: promoters promoters_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER promoters_touch BEFORE UPDATE ON public.promoters FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: qr_scans qr_scans_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER qr_scans_immutable BEFORE UPDATE ON public.qr_scans FOR EACH ROW EXECUTE FUNCTION private.qr_scans_immutable();


--
-- Name: recon_items recon_items_move_payment; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recon_items_move_payment AFTER INSERT OR UPDATE OF payment_id, status, event_id ON public.recon_items FOR EACH ROW EXECUTE FUNCTION private.recon_item_moves_payment();


--
-- Name: bar_sales reject_reserved_bar_sale; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER reject_reserved_bar_sale BEFORE INSERT ON public.bar_sales FOR EACH ROW EXECUTE FUNCTION private.reject_reserved_bar_sale();


--
-- Name: tickets ticket_secret_on_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ticket_secret_on_insert AFTER INSERT ON public.tickets FOR EACH ROW EXECUTE FUNCTION private.trg_ticket_secret();


--
-- Name: ticket_types ticket_types_default_commission; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ticket_types_default_commission BEFORE INSERT ON public.ticket_types FOR EACH ROW EXECUTE FUNCTION private.default_type_commission();


--
-- Name: ticket_types ticket_types_sort_order; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ticket_types_sort_order BEFORE INSERT ON public.ticket_types FOR EACH ROW EXECUTE FUNCTION private.trg_next_sort_order();


--
-- Name: ticket_types ticket_types_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ticket_types_touch BEFORE UPDATE ON public.ticket_types FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: tickets tickets_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tickets_touch BEFORE UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: wallet_txns wallet_txns_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER wallet_txns_touch BEFORE UPDATE ON public.wallet_txns FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: wallets wallets_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER wallets_touch BEFORE UPDATE ON public.wallets FOR EACH ROW EXECUTE FUNCTION private.trg_touch();


--
-- Name: audit_log zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.audit_log FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: bar_closings zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.bar_closings FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: bar_product_costs zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.bar_product_costs FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: bar_products zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.bar_products FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: bar_sales zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.bar_sales FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: bar_shifts zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.bar_shifts FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: bar_stock_counts zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.bar_stock_counts FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: bar_void_requests zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.bar_void_requests FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: bar_withdrawals zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.bar_withdrawals FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: batches zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.batches FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: benefit_links zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.benefit_links FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: benefits zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.benefits FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: blacklist zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.blacklist FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: cash_ledger zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.cash_ledger FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: checkins zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.checkins FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: commission_rules zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.commission_rules FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: coupons zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.coupons FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: event_incidents zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.event_incidents FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: event_invitations zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.event_invitations FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: event_reminders zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.event_reminders FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: event_roles zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.event_roles FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: events zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: guest_list zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.guest_list FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: inbound_emails zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.inbound_emails FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: mail_outbox zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.mail_outbox FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: mp_payments zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.mp_payments FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: orders zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: outside_sales zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR UPDATE ON public.outside_sales FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: promoter_goals zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.promoter_goals FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: promoter_payouts zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.promoter_payouts FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: promoters zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.promoters FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: qr_scans zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.qr_scans FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: recon_items zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.recon_items FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: regret_requests zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.regret_requests FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: sales_links zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.sales_links FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: sandbox_accounts zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.sandbox_accounts FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: ticket_types zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.ticket_types FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: tickets zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: wallet_txns zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.wallet_txns FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: wallets zz_avisar_cambio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_avisar_cambio AFTER INSERT OR DELETE OR UPDATE ON public.wallets FOR EACH ROW EXECUTE FUNCTION private.notify_change();


--
-- Name: event_devices event_devices_event_id_fkey; Type: FK CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.event_devices
    ADD CONSTRAINT event_devices_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: team_removed team_removed_event_id_fkey; Type: FK CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.team_removed
    ADD CONSTRAINT team_removed_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: team_removed team_removed_user_id_fkey; Type: FK CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.team_removed
    ADD CONSTRAINT team_removed_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: bar_closings bar_closings_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_closings
    ADD CONSTRAINT bar_closings_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: bar_product_costs bar_product_costs_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_product_costs
    ADD CONSTRAINT bar_product_costs_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: bar_product_costs bar_product_costs_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_product_costs
    ADD CONSTRAINT bar_product_costs_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.bar_products(id);


--
-- Name: bar_products bar_products_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_products
    ADD CONSTRAINT bar_products_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: bar_sales bar_sales_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_sales
    ADD CONSTRAINT bar_sales_by_fkey FOREIGN KEY (by) REFERENCES public.profiles(id);


--
-- Name: bar_sales bar_sales_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_sales
    ADD CONSTRAINT bar_sales_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: bar_sales bar_sales_perk_link_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_sales
    ADD CONSTRAINT bar_sales_perk_link_fkey FOREIGN KEY (perk_link) REFERENCES public.benefit_links(id);


--
-- Name: bar_sales bar_sales_shift_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_sales
    ADD CONSTRAINT bar_sales_shift_id_fkey FOREIGN KEY (shift_id) REFERENCES public.bar_shifts(id);


--
-- Name: bar_sales bar_sales_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_sales
    ADD CONSTRAINT bar_sales_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id);


--
-- Name: bar_shifts bar_shifts_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_shifts
    ADD CONSTRAINT bar_shifts_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: bar_shifts bar_shifts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_shifts
    ADD CONSTRAINT bar_shifts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id);


--
-- Name: bar_stock_counts bar_stock_counts_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_stock_counts
    ADD CONSTRAINT bar_stock_counts_by_fkey FOREIGN KEY (by) REFERENCES public.profiles(id);


--
-- Name: bar_stock_counts bar_stock_counts_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_stock_counts
    ADD CONSTRAINT bar_stock_counts_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: bar_stock_counts bar_stock_counts_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_stock_counts
    ADD CONSTRAINT bar_stock_counts_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.bar_products(id);


--
-- Name: bar_void_requests bar_void_requests_decided_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_void_requests
    ADD CONSTRAINT bar_void_requests_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES public.profiles(id);


--
-- Name: bar_void_requests bar_void_requests_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_void_requests
    ADD CONSTRAINT bar_void_requests_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: bar_void_requests bar_void_requests_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_void_requests
    ADD CONSTRAINT bar_void_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.profiles(id);


--
-- Name: bar_void_requests bar_void_requests_sale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_void_requests
    ADD CONSTRAINT bar_void_requests_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.bar_sales(id);


--
-- Name: bar_withdrawals bar_withdrawals_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_withdrawals
    ADD CONSTRAINT bar_withdrawals_by_fkey FOREIGN KEY (by) REFERENCES public.profiles(id);


--
-- Name: bar_withdrawals bar_withdrawals_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_withdrawals
    ADD CONSTRAINT bar_withdrawals_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: bar_withdrawals bar_withdrawals_shift_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bar_withdrawals
    ADD CONSTRAINT bar_withdrawals_shift_id_fkey FOREIGN KEY (shift_id) REFERENCES public.bar_shifts(id);


--
-- Name: batches batches_ticket_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batches
    ADD CONSTRAINT batches_ticket_type_id_fkey FOREIGN KEY (ticket_type_id) REFERENCES public.ticket_types(id) ON DELETE CASCADE;


--
-- Name: benefit_links benefit_links_benefit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefit_links
    ADD CONSTRAINT benefit_links_benefit_id_fkey FOREIGN KEY (benefit_id) REFERENCES public.benefits(id);


--
-- Name: benefit_links benefit_links_claimed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefit_links
    ADD CONSTRAINT benefit_links_claimed_by_fkey FOREIGN KEY (claimed_by) REFERENCES public.profiles(id);


--
-- Name: benefit_links benefit_links_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefit_links
    ADD CONSTRAINT benefit_links_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: benefit_links benefit_links_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefit_links
    ADD CONSTRAINT benefit_links_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: benefits benefits_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefits
    ADD CONSTRAINT benefits_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.batches(id);


--
-- Name: benefits benefits_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefits
    ADD CONSTRAINT benefits_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: benefits benefits_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefits
    ADD CONSTRAINT benefits_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.bar_products(id);


--
-- Name: benefits benefits_ticket_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benefits
    ADD CONSTRAINT benefits_ticket_type_id_fkey FOREIGN KEY (ticket_type_id) REFERENCES public.ticket_types(id);


--
-- Name: blacklist blacklist_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blacklist
    ADD CONSTRAINT blacklist_by_fkey FOREIGN KEY (by) REFERENCES public.profiles(id);


--
-- Name: blacklist blacklist_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blacklist
    ADD CONSTRAINT blacklist_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: cash_ledger cash_ledger_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_ledger
    ADD CONSTRAINT cash_ledger_by_fkey FOREIGN KEY (by) REFERENCES public.profiles(id);


--
-- Name: cash_ledger cash_ledger_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_ledger
    ADD CONSTRAINT cash_ledger_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: cash_ledger cash_ledger_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_ledger
    ADD CONSTRAINT cash_ledger_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: cash_ledger cash_ledger_organizer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_ledger
    ADD CONSTRAINT cash_ledger_organizer_id_fkey FOREIGN KEY (organizer_id) REFERENCES public.profiles(id);


--
-- Name: cash_ledger cash_ledger_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_ledger
    ADD CONSTRAINT cash_ledger_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: cash_ledger cash_ledger_reconciled_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_ledger
    ADD CONSTRAINT cash_ledger_reconciled_by_fkey FOREIGN KEY (reconciled_by) REFERENCES public.profiles(id);


--
-- Name: checkins checkins_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: checkins checkins_guest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_guest_id_fkey FOREIGN KEY (guest_id) REFERENCES public.guest_list(id);


--
-- Name: checkins checkins_scanned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_scanned_by_fkey FOREIGN KEY (scanned_by) REFERENCES public.profiles(id);


--
-- Name: checkins checkins_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id);


--
-- Name: commission_rules commission_rules_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.commission_rules
    ADD CONSTRAINT commission_rules_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.batches(id);


--
-- Name: commission_rules commission_rules_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.commission_rules
    ADD CONSTRAINT commission_rules_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: commission_rules commission_rules_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.commission_rules
    ADD CONSTRAINT commission_rules_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: commission_rules commission_rules_ticket_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.commission_rules
    ADD CONSTRAINT commission_rules_ticket_type_id_fkey FOREIGN KEY (ticket_type_id) REFERENCES public.ticket_types(id);


--
-- Name: coupons coupons_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: coupons coupons_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: event_incidents event_incidents_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_incidents
    ADD CONSTRAINT event_incidents_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: event_incidents event_incidents_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_incidents
    ADD CONSTRAINT event_incidents_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: event_incidents event_incidents_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_incidents
    ADD CONSTRAINT event_incidents_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.profiles(id);


--
-- Name: event_invitations event_invitations_accepted_user_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_invitations
    ADD CONSTRAINT event_invitations_accepted_user_fkey FOREIGN KEY (accepted_user) REFERENCES public.profiles(id);


--
-- Name: event_invitations event_invitations_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_invitations
    ADD CONSTRAINT event_invitations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: event_invitations event_invitations_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_invitations
    ADD CONSTRAINT event_invitations_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: event_invitations event_invitations_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_invitations
    ADD CONSTRAINT event_invitations_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.profiles(id);


--
-- Name: event_reminders event_reminders_completed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_reminders
    ADD CONSTRAINT event_reminders_completed_by_fkey FOREIGN KEY (completed_by) REFERENCES public.profiles(id);


--
-- Name: event_reminders event_reminders_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_reminders
    ADD CONSTRAINT event_reminders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: event_reminders event_reminders_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_reminders
    ADD CONSTRAINT event_reminders_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: event_roles event_roles_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_roles
    ADD CONSTRAINT event_roles_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: event_roles event_roles_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_roles
    ADD CONSTRAINT event_roles_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.profiles(id);


--
-- Name: event_roles event_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_roles
    ADD CONSTRAINT event_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: goal_awards goal_awards_goal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goal_awards
    ADD CONSTRAINT goal_awards_goal_id_fkey FOREIGN KEY (goal_id) REFERENCES public.promoter_goals(id);


--
-- Name: goal_awards goal_awards_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goal_awards
    ADD CONSTRAINT goal_awards_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: goal_awards goal_awards_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goal_awards
    ADD CONSTRAINT goal_awards_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: guest_access guest_access_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_access
    ADD CONSTRAINT guest_access_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: guest_access guest_access_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_access
    ADD CONSTRAINT guest_access_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id);


--
-- Name: guest_list guest_list_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_list
    ADD CONSTRAINT guest_list_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: guest_list guest_list_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_list
    ADD CONSTRAINT guest_list_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: inbound_emails inbound_emails_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_emails
    ADD CONSTRAINT inbound_emails_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: mail_outbox mail_outbox_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mail_outbox
    ADD CONSTRAINT mail_outbox_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: mail_outbox mail_outbox_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mail_outbox
    ADD CONSTRAINT mail_outbox_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: mail_outbox mail_outbox_pass_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mail_outbox
    ADD CONSTRAINT mail_outbox_pass_id_fkey FOREIGN KEY (pass_id) REFERENCES public.tickets(id);


--
-- Name: mp_payments mp_payments_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mp_payments
    ADD CONSTRAINT mp_payments_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: order_items order_items_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.batches(id);


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_ticket_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_ticket_type_id_fkey FOREIGN KEY (ticket_type_id) REFERENCES public.ticket_types(id);


--
-- Name: order_refund_reservations order_refund_reservations_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refund_reservations
    ADD CONSTRAINT order_refund_reservations_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: orders orders_buyer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES public.profiles(id);


--
-- Name: orders orders_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: orders orders_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: orders orders_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: outside_sales outside_sales_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outside_sales
    ADD CONSTRAINT outside_sales_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: outside_sales outside_sales_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outside_sales
    ADD CONSTRAINT outside_sales_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES public.profiles(id);


--
-- Name: outside_sales outside_sales_ticket_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outside_sales
    ADD CONSTRAINT outside_sales_ticket_type_id_fkey FOREIGN KEY (ticket_type_id) REFERENCES public.ticket_types(id);


--
-- Name: page_events page_events_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.page_events
    ADD CONSTRAINT page_events_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: page_stats page_stats_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.page_stats
    ADD CONSTRAINT page_stats_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: payment_attempts payment_attempts_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_attempts
    ADD CONSTRAINT payment_attempts_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: payment_attempts payment_attempts_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_attempts
    ADD CONSTRAINT payment_attempts_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: promoter_goals promoter_goals_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoter_goals
    ADD CONSTRAINT promoter_goals_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: promoter_goals promoter_goals_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoter_goals
    ADD CONSTRAINT promoter_goals_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: promoter_goals promoter_goals_reward_ticket_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoter_goals
    ADD CONSTRAINT promoter_goals_reward_ticket_type_id_fkey FOREIGN KEY (reward_ticket_type_id) REFERENCES public.ticket_types(id);


--
-- Name: promoter_payouts promoter_payouts_benefit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoter_payouts
    ADD CONSTRAINT promoter_payouts_benefit_id_fkey FOREIGN KEY (benefit_id) REFERENCES public.benefits(id);


--
-- Name: promoter_payouts promoter_payouts_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoter_payouts
    ADD CONSTRAINT promoter_payouts_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: promoter_payouts promoter_payouts_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoter_payouts
    ADD CONSTRAINT promoter_payouts_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: promoters promoters_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoters
    ADD CONSTRAINT promoters_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: promoters promoters_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promoters
    ADD CONSTRAINT promoters_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: push_outbox push_outbox_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_outbox
    ADD CONSTRAINT push_outbox_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: push_outbox push_outbox_only_user_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_outbox
    ADD CONSTRAINT push_outbox_only_user_fkey FOREIGN KEY (only_user) REFERENCES public.profiles(id);


--
-- Name: push_outbox push_outbox_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_outbox
    ADD CONSTRAINT push_outbox_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: push_subscriptions push_subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: qr_scans qr_scans_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qr_scans
    ADD CONSTRAINT qr_scans_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: recon_items recon_items_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recon_items
    ADD CONSTRAINT recon_items_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: recon_items recon_items_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recon_items
    ADD CONSTRAINT recon_items_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.mp_payments(id);


--
-- Name: recon_runs recon_runs_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recon_runs
    ADD CONSTRAINT recon_runs_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: regret_requests regret_requests_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regret_requests
    ADD CONSTRAINT regret_requests_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: regret_requests regret_requests_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regret_requests
    ADD CONSTRAINT regret_requests_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: sales_links sales_links_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_links
    ADD CONSTRAINT sales_links_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: sales_links sales_links_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_links
    ADD CONSTRAINT sales_links_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: sales_links sales_links_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_links
    ADD CONSTRAINT sales_links_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: sales_links sales_links_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_links
    ADD CONSTRAINT sales_links_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: sandbox_accounts sandbox_accounts_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sandbox_accounts
    ADD CONSTRAINT sandbox_accounts_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: ticket_secrets ticket_secrets_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_secrets
    ADD CONSTRAINT ticket_secrets_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;


--
-- Name: ticket_types ticket_types_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_types
    ADD CONSTRAINT ticket_types_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: tickets tickets_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.batches(id);


--
-- Name: tickets tickets_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: tickets tickets_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: tickets tickets_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id);


--
-- Name: tickets tickets_pass_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_pass_id_fkey FOREIGN KEY (pass_id) REFERENCES public.tickets(id);


--
-- Name: tickets tickets_promoter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_promoter_id_fkey FOREIGN KEY (promoter_id) REFERENCES public.profiles(id);


--
-- Name: tickets tickets_ticket_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_ticket_type_id_fkey FOREIGN KEY (ticket_type_id) REFERENCES public.ticket_types(id);


--
-- Name: tickets tickets_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id);


--
-- Name: wallet_txns wallet_txns_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_txns
    ADD CONSTRAINT wallet_txns_by_fkey FOREIGN KEY (by) REFERENCES public.profiles(id);


--
-- Name: wallet_txns wallet_txns_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_txns
    ADD CONSTRAINT wallet_txns_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id);


--
-- Name: wallets wallets_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: checkout_attempts; Type: ROW SECURITY; Schema: private; Owner: -
--

ALTER TABLE private.checkout_attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: event_devices; Type: ROW SECURITY; Schema: private; Owner: -
--

ALTER TABLE private.event_devices ENABLE ROW LEVEL SECURITY;

--
-- Name: mail_state; Type: ROW SECURITY; Schema: private; Owner: -
--

ALTER TABLE private.mail_state ENABLE ROW LEVEL SECURITY;

--
-- Name: recon_state; Type: ROW SECURITY; Schema: private; Owner: -
--

ALTER TABLE private.recon_state ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_closings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bar_closings ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_closings bar_closings_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY bar_closings_read ON public.bar_closings FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR private.has_role(event_id, 'barra'::public.app_role)));


--
-- Name: bar_product_costs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bar_product_costs ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_product_costs bar_product_costs_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY bar_product_costs_owner_read ON public.bar_product_costs FOR SELECT TO authenticated USING (( SELECT private.is_owner(bar_product_costs.event_id) AS is_owner));


--
-- Name: bar_products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bar_products ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_sales; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bar_sales ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_shifts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bar_shifts ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_shifts bar_shifts_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY bar_shifts_owner_read ON public.bar_shifts FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: bar_stock_counts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bar_stock_counts ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_stock_counts bar_stock_counts_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY bar_stock_counts_owner_read ON public.bar_stock_counts FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: bar_void_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bar_void_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_void_requests bar_void_requests_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY bar_void_requests_owner_read ON public.bar_void_requests FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: bar_withdrawals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bar_withdrawals ENABLE ROW LEVEL SECURITY;

--
-- Name: bar_withdrawals bar_withdrawals_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY bar_withdrawals_owner_read ON public.bar_withdrawals FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: batches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;

--
-- Name: benefit_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.benefit_links ENABLE ROW LEVEL SECURITY;

--
-- Name: benefit_links benefit_links_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY benefit_links_read ON public.benefit_links FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (claimed_by = ( SELECT auth.uid() AS uid))));


--
-- Name: benefits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.benefits ENABLE ROW LEVEL SECURITY;

--
-- Name: benefits benefits_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY benefits_read ON public.benefits FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (id IN ( SELECT bl.benefit_id
   FROM public.benefit_links bl
  WHERE (bl.claimed_by = ( SELECT auth.uid() AS uid))))));


--
-- Name: blacklist; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.blacklist ENABLE ROW LEVEL SECURITY;

--
-- Name: cash_ledger caja visible; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "caja visible" ON public.cash_ledger FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (promoter_id IN ( SELECT private.visible_promoters(cash_ledger.event_id) AS visible_promoters)) OR (organizer_id = ( SELECT auth.uid() AS uid))));


--
-- Name: bar_products carta visible; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "carta visible" ON public.bar_products FOR SELECT TO anon, authenticated USING (( SELECT private.catalog_visible(bar_products.event_id) AS catalog_visible));


--
-- Name: cash_ledger; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cash_ledger ENABLE ROW LEVEL SECURITY;

--
-- Name: checkins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.checkins ENABLE ROW LEVEL SECURITY;

--
-- Name: commission_rules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;

--
-- Name: coupons; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles editar mi perfil; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editar mi perfil" ON public.profiles FOR UPDATE TO authenticated USING ((id = ( SELECT auth.uid() AS uid))) WITH CHECK ((id = ( SELECT auth.uid() AS uid)));


--
-- Name: event_incidents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_incidents ENABLE ROW LEVEL SECURITY;

--
-- Name: event_invitations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_invitations ENABLE ROW LEVEL SECURITY;

--
-- Name: event_reminders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_reminders ENABLE ROW LEVEL SECURITY;

--
-- Name: event_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: events eventos visibles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "eventos visibles" ON public.events FOR SELECT TO anon, authenticated USING (((status <> 'borrador'::public.event_status) OR (id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (id IN ( SELECT private.my_staff_events() AS my_staff_events))));


--
-- Name: events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

--
-- Name: goal_awards; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.goal_awards ENABLE ROW LEVEL SECURITY;

--
-- Name: goal_awards goal_awards_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY goal_awards_read ON public.goal_awards FOR SELECT TO authenticated USING (((promoter_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.promoter_goals g
  WHERE ((g.id = goal_awards.goal_id) AND private.is_owner(g.event_id))))));


--
-- Name: promoter_goals goals_owner_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY goals_owner_insert ON public.promoter_goals FOR INSERT TO authenticated WITH CHECK ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: promoter_goals goals_owner_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY goals_owner_update ON public.promoter_goals FOR UPDATE TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events))) WITH CHECK ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: promoter_goals goals_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY goals_read ON public.promoter_goals FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR ((private.has_role(event_id, 'rrpp'::public.app_role) OR private.has_role(event_id, 'organizador'::public.app_role)) AND ((promoter_id IS NULL) OR (promoter_id = ( SELECT auth.uid() AS uid))))));


--
-- Name: guest_access; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_access ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_list; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_list ENABLE ROW LEVEL SECURITY;

--
-- Name: inbound_emails; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inbound_emails ENABLE ROW LEVEL SECURITY;

--
-- Name: order_items items visibles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "items visibles" ON public.order_items FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.orders o
  WHERE (o.id = order_items.order_id))));


--
-- Name: guest_list listas visibles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "listas visibles" ON public.guest_list FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (promoter_id IN ( SELECT private.visible_promoters(guest_list.event_id) AS visible_promoters))));


--
-- Name: mail_outbox; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mail_outbox ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles mi perfil; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mi perfil" ON public.profiles FOR SELECT TO authenticated USING (((id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM (public.event_roles mine
     JOIN public.event_roles theirs ON ((theirs.event_id = mine.event_id)))
  WHERE ((mine.user_id = ( SELECT auth.uid() AS uid)) AND (mine.role = 'owner'::public.app_role) AND mine.active AND (theirs.user_id = profiles.id))))));


--
-- Name: wallets mis billeteras; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mis billeteras" ON public.wallets FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (EXISTS ( SELECT 1
   FROM public.tickets t
  WHERE ((t.wallet_id = wallets.id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: tickets mis entradas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mis entradas" ON public.tickets FOR SELECT TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) OR (event_id IN ( SELECT private.my_owned_events() AS my_owned_events))));


--
-- Name: event_roles mis roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mis roles" ON public.event_roles FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR (event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (parent_id = ( SELECT auth.uid() AS uid))));


--
-- Name: mp_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mp_payments ENABLE ROW LEVEL SECURITY;

--
-- Name: mp_payments mp_payments_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mp_payments_owner_read ON public.mp_payments FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: orders ordenes visibles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ordenes visibles" ON public.orders FOR SELECT TO authenticated USING (((buyer_id = ( SELECT auth.uid() AS uid)) OR (event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (promoter_id IN ( SELECT private.visible_promoters(orders.event_id) AS visible_promoters))));


--
-- Name: order_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

--
-- Name: order_refund_reservations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_refund_reservations ENABLE ROW LEVEL SECURITY;

--
-- Name: orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

--
-- Name: outside_sales; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.outside_sales ENABLE ROW LEVEL SECURITY;

--
-- Name: outside_sales outside_sales_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY outside_sales_owner_read ON public.outside_sales FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: promoters owner ajusta publicas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner ajusta publicas" ON public.promoters FOR UPDATE TO authenticated USING (( SELECT private.is_owner(promoters.event_id) AS is_owner)) WITH CHECK (( SELECT private.is_owner(promoters.event_id) AS is_owner));


--
-- Name: blacklist owner bloquea; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner bloquea" ON public.blacklist FOR INSERT TO authenticated WITH CHECK ((( SELECT private.is_owner(blacklist.event_id) AS is_owner) AND (by = ( SELECT auth.uid() AS uid))));


--
-- Name: bar_products owner borra carta; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner borra carta" ON public.bar_products FOR DELETE TO authenticated USING (false);


--
-- Name: coupons owner borra cupones; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner borra cupones" ON public.coupons FOR DELETE TO authenticated USING (( SELECT private.is_owner(coupons.event_id) AS is_owner));


--
-- Name: commission_rules owner borra reglas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner borra reglas" ON public.commission_rules FOR DELETE TO authenticated USING (( SELECT private.is_owner(commission_rules.event_id) AS is_owner));


--
-- Name: batches owner borra tandas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner borra tandas" ON public.batches FOR DELETE TO authenticated USING (false);


--
-- Name: ticket_types owner borra tipos; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner borra tipos" ON public.ticket_types FOR DELETE TO authenticated USING (false);


--
-- Name: bar_products owner cambia carta; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner cambia carta" ON public.bar_products FOR UPDATE TO authenticated USING (( SELECT private.is_owner(bar_products.event_id) AS is_owner)) WITH CHECK (( SELECT private.is_owner(bar_products.event_id) AS is_owner));


--
-- Name: coupons owner cambia cupones; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner cambia cupones" ON public.coupons FOR UPDATE TO authenticated USING (( SELECT private.is_owner(coupons.event_id) AS is_owner)) WITH CHECK (( SELECT private.is_owner(coupons.event_id) AS is_owner));


--
-- Name: commission_rules owner cambia reglas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner cambia reglas" ON public.commission_rules FOR UPDATE TO authenticated USING (( SELECT private.is_owner(commission_rules.event_id) AS is_owner)) WITH CHECK (( SELECT private.is_owner(commission_rules.event_id) AS is_owner));


--
-- Name: ticket_types owner cambia tipos; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner cambia tipos" ON public.ticket_types FOR UPDATE TO authenticated USING (( SELECT private.is_owner(ticket_types.event_id) AS is_owner)) WITH CHECK (( SELECT private.is_owner(ticket_types.event_id) AS is_owner));


--
-- Name: event_invitations owner cancela pendientes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner cancela pendientes" ON public.event_invitations FOR DELETE TO authenticated USING ((( SELECT private.is_owner(event_invitations.event_id) AS is_owner) AND (accepted_at IS NULL)));


--
-- Name: bar_products owner crea carta; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner crea carta" ON public.bar_products FOR INSERT TO authenticated WITH CHECK (( SELECT private.is_owner(bar_products.event_id) AS is_owner));


--
-- Name: coupons owner crea cupones; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner crea cupones" ON public.coupons FOR INSERT TO authenticated WITH CHECK (( SELECT private.is_owner(coupons.event_id) AS is_owner));


--
-- Name: commission_rules owner crea reglas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner crea reglas" ON public.commission_rules FOR INSERT TO authenticated WITH CHECK (( SELECT private.is_owner(commission_rules.event_id) AS is_owner));


--
-- Name: batches owner crea tandas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner crea tandas" ON public.batches FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.ticket_types t
  WHERE ((t.id = batches.ticket_type_id) AND ( SELECT private.is_owner(t.event_id) AS is_owner)))));


--
-- Name: ticket_types owner crea tipos; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner crea tipos" ON public.ticket_types FOR INSERT TO authenticated WITH CHECK (( SELECT private.is_owner(ticket_types.event_id) AS is_owner));


--
-- Name: blacklist owner desbloquea; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner desbloquea" ON public.blacklist FOR DELETE TO authenticated USING (( SELECT private.is_owner(blacklist.event_id) AS is_owner));


--
-- Name: events owner edita evento; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner edita evento" ON public.events FOR UPDATE TO authenticated USING (private.is_owner(id));


--
-- Name: batches owner edita tandas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner edita tandas" ON public.batches FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.ticket_types t
  WHERE ((t.id = batches.ticket_type_id) AND private.is_owner(t.event_id)))));


--
-- Name: event_roles owner gestiona accesos; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner gestiona accesos" ON public.event_roles FOR UPDATE TO authenticated USING (( SELECT private.is_owner(event_roles.event_id) AS is_owner)) WITH CHECK (( SELECT private.is_owner(event_roles.event_id) AS is_owner));


--
-- Name: event_invitations owner invita; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner invita" ON public.event_invitations FOR INSERT TO authenticated WITH CHECK ((( SELECT private.is_owner(event_invitations.event_id) AS is_owner) AND (created_by = ( SELECT auth.uid() AS uid))));


--
-- Name: event_incidents owner ve incidentes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner ve incidentes" ON public.event_incidents FOR SELECT TO authenticated USING (( SELECT private.is_owner(event_incidents.event_id) AS is_owner));


--
-- Name: event_invitations owner ve invitaciones; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner ve invitaciones" ON public.event_invitations FOR SELECT TO authenticated USING (( SELECT private.is_owner(event_invitations.event_id) AS is_owner));


--
-- Name: inbound_emails owner ve mails recibidos; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner ve mails recibidos" ON public.inbound_emails FOR SELECT TO authenticated USING (( SELECT private.is_owner(inbound_emails.event_id) AS is_owner));


--
-- Name: event_reminders owner ve recordatorios; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner ve recordatorios" ON public.event_reminders FOR SELECT TO authenticated USING (( SELECT private.is_owner(event_reminders.event_id) AS is_owner));


--
-- Name: audit_log owner: auditoría; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner: auditoría" ON public.audit_log FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: bar_sales owner: barra; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner: barra" ON public.bar_sales FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (by = ( SELECT auth.uid() AS uid))));


--
-- Name: blacklist owner: blacklist; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner: blacklist" ON public.blacklist FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: checkins owner: checkins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner: checkins" ON public.checkins FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: commission_rules owner: comisiones; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner: comisiones" ON public.commission_rules FOR SELECT TO authenticated USING ((private.is_owner(event_id) OR private.has_role(event_id, 'rrpp'::public.app_role) OR private.has_role(event_id, 'organizador'::public.app_role)));


--
-- Name: coupons owner: cupones; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner: cupones" ON public.coupons FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (promoter_id = ( SELECT auth.uid() AS uid))));


--
-- Name: wallet_txns owner: wallet txns; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "owner: wallet txns" ON public.wallet_txns FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.wallets w
  WHERE ((w.id = wallet_txns.wallet_id) AND (w.event_id IN ( SELECT private.my_owned_events() AS my_owned_events))))));


--
-- Name: page_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.page_events ENABLE ROW LEVEL SECURITY;

--
-- Name: page_events page_events_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY page_events_owner_read ON public.page_events FOR SELECT TO authenticated USING (( SELECT private.is_owner(page_events.event_id) AS is_owner));


--
-- Name: page_stats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.page_stats ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_attempts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: promoter_payouts payouts_owner_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payouts_owner_insert ON public.promoter_payouts FOR INSERT TO authenticated WITH CHECK ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: promoter_payouts payouts_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payouts_read ON public.promoter_payouts FOR SELECT TO authenticated USING (((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)) OR (promoter_id = ( SELECT auth.uid() AS uid))));


--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: promoter_goals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promoter_goals ENABLE ROW LEVEL SECURITY;

--
-- Name: promoter_payouts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promoter_payouts ENABLE ROW LEVEL SECURITY;

--
-- Name: promoters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promoters ENABLE ROW LEVEL SECURITY;

--
-- Name: push_outbox; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;

--
-- Name: push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: qr_scans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.qr_scans ENABLE ROW LEVEL SECURITY;

--
-- Name: qr_scans qr_scans_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY qr_scans_owner_read ON public.qr_scans FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: recon_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recon_items ENABLE ROW LEVEL SECURITY;

--
-- Name: recon_items recon_items_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recon_items_owner_read ON public.recon_items FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: recon_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recon_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: recon_runs recon_runs_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recon_runs_owner_read ON public.recon_runs FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: regret_requests regret_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY regret_owner_read ON public.regret_requests FOR SELECT TO authenticated USING ((event_id IN ( SELECT private.my_owned_events() AS my_owned_events)));


--
-- Name: regret_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.regret_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: page_stats resumen de analitica para duenos; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "resumen de analitica para duenos" ON public.page_stats FOR SELECT TO authenticated USING (( SELECT private.is_owner(page_stats.event_id) AS is_owner));


--
-- Name: sales_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sales_links ENABLE ROW LEVEL SECURITY;

--
-- Name: sandbox_accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sandbox_accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: promoters slugs de públicas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "slugs de públicas" ON public.promoters FOR SELECT TO anon, authenticated USING (true);


--
-- Name: batches tandas visibles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "tandas visibles" ON public.batches FOR SELECT TO anon, authenticated USING ((EXISTS ( SELECT 1
   FROM public.ticket_types t
  WHERE ((t.id = batches.ticket_type_id) AND (t.event_id IN ( SELECT private.my_team_events() AS my_team_events))))));


--
-- Name: ticket_secrets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ticket_secrets ENABLE ROW LEVEL SECURITY;

--
-- Name: ticket_types; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ticket_types ENABLE ROW LEVEL SECURITY;

--
-- Name: tickets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;

--
-- Name: ticket_types tipos visibles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "tipos visibles" ON public.ticket_types FOR SELECT TO anon, authenticated USING (( SELECT private.catalog_visible(ticket_types.event_id) AS catalog_visible));


--
-- Name: wallet_txns; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wallet_txns ENABLE ROW LEVEL SECURITY;

--
-- Name: wallets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;

--
-- Name: web_content; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.web_content ENABLE ROW LEVEL SECURITY;

--
-- Name: web_versions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.web_versions ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA private; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA private TO anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT USAGE ON SCHEMA private TO service_role;


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION account_delete_blockers(p_user uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.account_delete_blockers(p_user uuid) FROM PUBLIC;


--
-- Name: FUNCTION account_login_email(p_user uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.account_login_email(p_user uuid) FROM PUBLIC;


--
-- Name: FUNCTION account_orders(p_user uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.account_orders(p_user uuid) FROM PUBLIC;


--
-- Name: FUNCTION account_reassign_only(p_old jsonb, p_new jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.account_reassign_only(p_old jsonb, p_new jsonb) FROM PUBLIC;


--
-- Name: FUNCTION account_tickets(p_user uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.account_tickets(p_user uuid) FROM PUBLIC;


--
-- Name: FUNCTION anonymize_and_detach_user(p_user uuid, p_actor uuid, p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.anonymize_and_detach_user(p_user uuid, p_actor uuid, p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION apply_invitations(p_user uuid, p_email text, p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.apply_invitations(p_user uuid, p_email text, p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION archive_legacy_hidden_types(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.archive_legacy_hidden_types() FROM PUBLIC;


--
-- Name: FUNCTION arreglar_tildes_en_funciones(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.arreglar_tildes_en_funciones() FROM PUBLIC;


--
-- Name: FUNCTION audit(p_event uuid, p_action text, p_entity text, p_entity_id text, p_detail jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.audit(p_event uuid, p_action text, p_entity text, p_entity_id text, p_detail jsonb) FROM PUBLIC;


--
-- Name: FUNCTION auto_confirm_transfers(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.auto_confirm_transfers(p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION bar_apply_void(p_sale uuid, p_reason text, p_requested_by uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_apply_void(p_sale uuid, p_reason text, p_requested_by uuid) FROM PUBLIC;


--
-- Name: FUNCTION bar_closing_immutable(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_closing_immutable() FROM PUBLIC;


--
-- Name: FUNCTION bar_live_ok(p_topic text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_live_ok(p_topic text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.bar_live_ok(p_topic text) TO authenticated;


--
-- Name: FUNCTION bar_lookup_v2_core(p_token text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_lookup_v2_core(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.bar_lookup_v2_core(p_token text) TO service_role;


--
-- Name: FUNCTION bar_sale_accept(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_sale_accept() FROM PUBLIC;


--
-- Name: FUNCTION bar_sale_shift(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_sale_shift() FROM PUBLIC;


--
-- Name: FUNCTION bar_shift_expected(p_shift uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_shift_expected(p_shift uuid) FROM PUBLIC;


--
-- Name: FUNCTION bar_shift_guard(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_shift_guard() FROM PUBLIC;


--
-- Name: TABLE bar_shifts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_shifts TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_shifts TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_shifts TO service_role;


--
-- Name: FUNCTION bar_shift_json(p_shift public.bar_shifts); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_shift_json(p_shift public.bar_shifts) FROM PUBLIC;


--
-- Name: FUNCTION bar_stock_guard(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_stock_guard() FROM PUBLIC;


--
-- Name: FUNCTION bar_stock_rows(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bar_stock_rows(p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION block_sold_outside(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.block_sold_outside() FROM PUBLIC;


--
-- Name: FUNCTION bucket_of(p_at timestamp with time zone, p_bucket text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.bucket_of(p_at timestamp with time zone, p_bucket text) FROM PUBLIC;


--
-- Name: FUNCTION catalog_visible(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.catalog_visible(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.catalog_visible(p_event uuid) TO anon;
GRANT ALL ON FUNCTION private.catalog_visible(p_event uuid) TO authenticated;


--
-- Name: FUNCTION changes_ok(p_topic text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.changes_ok(p_topic text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.changes_ok(p_topic text) TO authenticated;


--
-- Name: FUNCTION client_event(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.client_event() FROM PUBLIC;


--
-- Name: FUNCTION default_type_commission(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.default_type_commission() FROM PUBLIC;


--
-- Name: FUNCTION deleted_account_id(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.deleted_account_id() FROM PUBLIC;


--
-- Name: FUNCTION deposit_due_at(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.deposit_due_at(p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION dni_of_cuil(p_cuil text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.dni_of_cuil(p_cuil text) FROM PUBLIC;


--
-- Name: FUNCTION door_admit_core(p_ticket uuid, p_gate text, p_device text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.door_admit_core(p_ticket uuid, p_gate text, p_device text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.door_admit_core(p_ticket uuid, p_gate text, p_device text) TO service_role;


--
-- Name: FUNCTION door_sync_core(p_items jsonb, p_gate text, p_device text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.door_sync_core(p_items jsonb, p_gate text, p_device text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.door_sync_core(p_items jsonb, p_gate text, p_device text) TO service_role;


--
-- Name: FUNCTION enqueue_due_event_reminders(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.enqueue_due_event_reminders() FROM PUBLIC;


--
-- Name: FUNCTION ensure_deleted_account(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.ensure_deleted_account() FROM PUBLIC;


--
-- Name: FUNCTION event_delete_block(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.event_delete_block(p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION event_snapshot(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.event_snapshot(p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION failed_jobs_last_hour(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.failed_jobs_last_hour() FROM PUBLIC;


--
-- Name: FUNCTION guest_access_of(p_event uuid, OUT scopes text[], OUT details text[]); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guest_access_of(p_event uuid, OUT scopes text[], OUT details text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION private.guest_access_of(p_event uuid, OUT scopes text[], OUT details text[]) TO authenticated;


--
-- Name: FUNCTION guest_detail_scope(p_detail text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guest_detail_scope(p_detail text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.guest_detail_scope(p_detail text) TO authenticated;


--
-- Name: FUNCTION guest_details_all(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guest_details_all() FROM PUBLIC;
GRANT ALL ON FUNCTION private.guest_details_all() TO authenticated;


--
-- Name: FUNCTION guest_reset_scopes(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guest_reset_scopes() FROM PUBLIC;


--
-- Name: FUNCTION guest_scopes(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guest_scopes(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.guest_scopes(p_event uuid) TO authenticated;


--
-- Name: FUNCTION has_role(p_event uuid, p_role public.app_role); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.has_role(p_event uuid, p_role public.app_role) FROM PUBLIC;
GRANT ALL ON FUNCTION private.has_role(p_event uuid, p_role public.app_role) TO anon;
GRANT ALL ON FUNCTION private.has_role(p_event uuid, p_role public.app_role) TO authenticated;


--
-- Name: FUNCTION health_check(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.health_check() FROM PUBLIC;


--
-- Name: FUNCTION health_problems(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.health_problems() FROM PUBLIC;


--
-- Name: TABLE mp_payments; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.mp_payments TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.mp_payments TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.mp_payments TO service_role;


--
-- Name: FUNCTION incoming_transfer_from(p public.mp_payments); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.incoming_transfer_from(p public.mp_payments) FROM PUBLIC;


--
-- Name: FUNCTION is_any_owner(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.is_any_owner() FROM PUBLIC;
GRANT ALL ON FUNCTION private.is_any_owner() TO authenticated;


--
-- Name: FUNCTION is_bar_lead(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.is_bar_lead(p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION is_owner(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.is_owner(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.is_owner(p_event uuid) TO anon;
GRANT ALL ON FUNCTION private.is_owner(p_event uuid) TO authenticated;


--
-- Name: FUNCTION is_real_owner(p_user uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.is_real_owner(p_user uuid) FROM PUBLIC;


--
-- Name: FUNCTION is_sandbox(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.is_sandbox(p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION issue_settled_order(p_order uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.issue_settled_order(p_order uuid) FROM PUBLIC;


--
-- Name: FUNCTION log_scan(p_place text, p_action text, p_ticket uuid, p_res jsonb, p_gate text, p_device text, p_at timestamp with time zone, p_token text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.log_scan(p_place text, p_action text, p_ticket uuid, p_res jsonb, p_gate text, p_device text, p_at timestamp with time zone, p_token text) FROM PUBLIC;


--
-- Name: FUNCTION mail_enqueue(p_event uuid, p_kind text, p_email text, p_order uuid, p_pass uuid, p_dedupe text, p_ref_id uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.mail_enqueue(p_event uuid, p_kind text, p_email text, p_order uuid, p_pass uuid, p_dedupe text, p_ref_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION mail_kick(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.mail_kick() FROM PUBLIC;


--
-- Name: FUNCTION mail_pass(p_lead uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.mail_pass(p_lead uuid) FROM PUBLIC;


--
-- Name: FUNCTION mail_tick(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.mail_tick() FROM PUBLIC;


--
-- Name: FUNCTION mail_worker_token(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.mail_worker_token() FROM PUBLIC;


--
-- Name: FUNCTION my_owned_events(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.my_owned_events() FROM PUBLIC;
GRANT ALL ON FUNCTION private.my_owned_events() TO authenticated;
GRANT ALL ON FUNCTION private.my_owned_events() TO anon;


--
-- Name: FUNCTION my_staff_events(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.my_staff_events() FROM PUBLIC;
GRANT ALL ON FUNCTION private.my_staff_events() TO authenticated;
GRANT ALL ON FUNCTION private.my_staff_events() TO anon;


--
-- Name: FUNCTION my_team_events(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.my_team_events() FROM PUBLIC;
GRANT ALL ON FUNCTION private.my_team_events() TO authenticated;
GRANT ALL ON FUNCTION private.my_team_events() TO anon;


--
-- Name: FUNCTION notify_change(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.notify_change() FROM PUBLIC;


--
-- Name: FUNCTION open_events(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.open_events() FROM PUBLIC;


--
-- Name: FUNCTION order_has_consumed_value(p_order uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.order_has_consumed_value(p_order uuid) FROM PUBLIC;


--
-- Name: FUNCTION order_summary(p_order uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.order_summary(p_order uuid) FROM PUBLIC;


--
-- Name: FUNCTION other_party(p_ticket uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.other_party(p_ticket uuid) FROM PUBLIC;


--
-- Name: FUNCTION party_of(p_ticket uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.party_of(p_ticket uuid) FROM PUBLIC;


--
-- Name: FUNCTION pass_admit_core(p_pass uuid, p_count integer, p_gate text, p_device text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.pass_admit_core(p_pass uuid, p_count integer, p_gate text, p_device text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.pass_admit_core(p_pass uuid, p_count integer, p_gate text, p_device text) TO service_role;


--
-- Name: FUNCTION pass_check_core(p_token text, p_gate text, p_device text, p_count integer); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.pass_check_core(p_token text, p_gate text, p_device text, p_count integer) FROM PUBLIC;
GRANT ALL ON FUNCTION private.pass_check_core(p_token text, p_gate text, p_device text, p_count integer) TO service_role;


--
-- Name: FUNCTION pass_enter(p_pass uuid, p_count integer, p_gate text, p_device text, p_offline boolean, p_at timestamp with time zone); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.pass_enter(p_pass uuid, p_count integer, p_gate text, p_device text, p_offline boolean, p_at timestamp with time zone) FROM PUBLIC;


--
-- Name: FUNCTION purge_technical_logs(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.purge_technical_logs() FROM PUBLIC;


--
-- Name: FUNCTION push_kick(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.push_kick() FROM PUBLIC;


--
-- Name: FUNCTION push_on_order(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.push_on_order() FROM PUBLIC;


--
-- Name: FUNCTION push_tick(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.push_tick() FROM PUBLIC;


--
-- Name: FUNCTION qr_static(p_ticket uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.qr_static(p_ticket uuid) FROM PUBLIC;


--
-- Name: FUNCTION recon_item_moves_payment(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.recon_item_moves_payment() FROM PUBLIC;


--
-- Name: FUNCTION recon_kick(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.recon_kick() FROM PUBLIC;


--
-- Name: FUNCTION recon_tick(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.recon_tick() FROM PUBLIC;


--
-- Name: FUNCTION reconcile_event(p_event uuid, p_since timestamp with time zone); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.reconcile_event(p_event uuid, p_since timestamp with time zone) FROM PUBLIC;


--
-- Name: FUNCTION reject_reserved_bar_sale(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.reject_reserved_bar_sale() FROM PUBLIC;


--
-- Name: FUNCTION rollup_page_events(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.rollup_page_events() FROM PUBLIC;


--
-- Name: FUNCTION sandbox_mail_hold(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.sandbox_mail_hold() FROM PUBLIC;


--
-- Name: FUNCTION sandbox_no_mp(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.sandbox_no_mp() FROM PUBLIC;


--
-- Name: FUNCTION scrub_json(p jsonb, p_needles text[], p_repl text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.scrub_json(p jsonb, p_needles text[], p_repl text) FROM PUBLIC;


--
-- Name: FUNCTION share_promoter(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.share_promoter() FROM PUBLIC;


--
-- Name: FUNCTION share_role(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.share_role() FROM PUBLIC;


--
-- Name: FUNCTION summarize_page_day(p_event uuid, p_day date); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.summarize_page_day(p_event uuid, p_day date) FROM PUBLIC;


--
-- Name: FUNCTION take_backup(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.take_backup(p_event uuid) FROM PUBLIC;


--
-- Name: FUNCTION team_member_history(p_event uuid, p_user uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.team_member_history(p_event uuid, p_user uuid) FROM PUBLIC;


--
-- Name: FUNCTION tick(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.tick() FROM PUBLIC;


--
-- Name: FUNCTION tonight_event(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.tonight_event() FROM PUBLIC;


--
-- Name: FUNCTION trg_audit(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_audit() FROM PUBLIC;


--
-- Name: FUNCTION trg_invitation_apply(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_invitation_apply() FROM PUBLIC;


--
-- Name: FUNCTION trg_keep_one_owner(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_keep_one_owner() FROM PUBLIC;


--
-- Name: FUNCTION trg_keep_one_owner_on_delete(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_keep_one_owner_on_delete() FROM PUBLIC;


--
-- Name: FUNCTION trg_mail_invitation(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_mail_invitation() FROM PUBLIC;


--
-- Name: FUNCTION trg_mail_order(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_mail_order() FROM PUBLIC;


--
-- Name: FUNCTION trg_mail_regret(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_mail_regret() FROM PUBLIC;


--
-- Name: FUNCTION trg_mail_ticket(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_mail_ticket() FROM PUBLIC;


--
-- Name: FUNCTION trg_next_sort_order(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_next_sort_order() FROM PUBLIC;


--
-- Name: FUNCTION trg_profile_invitations(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_profile_invitations() FROM PUBLIC;


--
-- Name: FUNCTION trg_team_removed_guard(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_team_removed_guard() FROM PUBLIC;


--
-- Name: FUNCTION trg_ticket_secret(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_ticket_secret() FROM PUBLIC;


--
-- Name: FUNCTION trg_touch(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.trg_touch() FROM PUBLIC;


--
-- Name: FUNCTION unique_promoter_code(p_event uuid, p_name text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.unique_promoter_code(p_event uuid, p_name text) FROM PUBLIC;


--
-- Name: FUNCTION verify_qr(p_token text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.verify_qr(p_token text) FROM PUBLIC;


--
-- Name: FUNCTION visible_promoters(p_event uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.visible_promoters(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.visible_promoters(p_event uuid) TO anon;
GRANT ALL ON FUNCTION private.visible_promoters(p_event uuid) TO authenticated;


--
-- Name: FUNCTION web_guard(p_scope text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.web_guard(p_scope text) FROM PUBLIC;


--
-- Name: FUNCTION web_scope_ok(p_scope text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.web_scope_ok(p_scope text) FROM PUBLIC;


--
-- Name: FUNCTION add_guest(p_event uuid, p_name text, p_dni text, p_kind public.guest_kind); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.add_guest(p_event uuid, p_name text, p_dni text, p_kind public.guest_kind) FROM PUBLIC;
GRANT ALL ON FUNCTION public.add_guest(p_event uuid, p_name text, p_dni text, p_kind public.guest_kind) TO service_role;
GRANT ALL ON FUNCTION public.add_guest(p_event uuid, p_name text, p_dni text, p_kind public.guest_kind) TO authenticated;


--
-- Name: FUNCTION anonymize_and_detach_user(p_user uuid, p_actor uuid, p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.anonymize_and_detach_user(p_user uuid, p_actor uuid, p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.anonymize_and_detach_user(p_user uuid, p_actor uuid, p_event uuid) TO service_role;


--
-- Name: FUNCTION backup_export(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.backup_export(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.backup_export(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.backup_export(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_board(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_board(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_board(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_board(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text) TO service_role;


--
-- Name: FUNCTION bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_charge(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid) TO service_role;


--
-- Name: FUNCTION bar_charge_v2(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid, p_perk uuid, p_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_charge_v2(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid, p_perk uuid, p_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_charge_v2(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid, p_perk uuid, p_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.bar_charge_v2(p_event uuid, p_wallet uuid, p_items jsonb, p_method text, p_station text, p_ref uuid, p_perk uuid, p_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION bar_close(p_event uuid, p_station text, p_counted integer, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_close(p_event uuid, p_station text, p_counted integer, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_close(p_event uuid, p_station text, p_counted integer, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.bar_close(p_event uuid, p_station text, p_counted integer, p_note text) TO service_role;


--
-- Name: FUNCTION bar_control(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_control(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_control(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_control(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_lookup(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_lookup(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_lookup(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.bar_lookup(p_token text) TO service_role;


--
-- Name: FUNCTION bar_lookup_v2(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_lookup_v2(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_lookup_v2(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.bar_lookup_v2(p_token text) TO service_role;


--
-- Name: FUNCTION bar_margin(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_margin(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_margin(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_margin(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_me(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_me(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_me(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_me(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_my_sales(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_my_sales(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_my_sales(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_my_sales(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_shift_close(p_event uuid, p_counted integer, p_note text, p_shift uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_shift_close(p_event uuid, p_counted integer, p_note text, p_shift uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_shift_close(p_event uuid, p_counted integer, p_note text, p_shift uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_shift_close(p_event uuid, p_counted integer, p_note text, p_shift uuid) TO service_role;


--
-- Name: FUNCTION bar_shift_open(p_event uuid, p_station text, p_float integer, p_ref uuid, p_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_shift_open(p_event uuid, p_station text, p_float integer, p_ref uuid, p_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_shift_open(p_event uuid, p_station text, p_float integer, p_ref uuid, p_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.bar_shift_open(p_event uuid, p_station text, p_float integer, p_ref uuid, p_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION bar_shift_review(p_shift uuid, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_shift_review(p_shift uuid, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_shift_review(p_shift uuid, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.bar_shift_review(p_shift uuid, p_note text) TO service_role;


--
-- Name: FUNCTION bar_stock_count(p_event uuid, p_kind text, p_items jsonb, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_stock_count(p_event uuid, p_kind text, p_items jsonb, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_stock_count(p_event uuid, p_kind text, p_items jsonb, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.bar_stock_count(p_event uuid, p_kind text, p_items jsonb, p_note text) TO service_role;


--
-- Name: FUNCTION bar_stock_left(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_stock_left(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_stock_left(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_stock_left(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_stock_status(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_stock_status(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_stock_status(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_stock_status(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_summary(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_summary(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_summary(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_summary(p_event uuid) TO service_role;


--
-- Name: FUNCTION bar_void(p_ref uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_void(p_ref uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_void(p_ref uuid) TO authenticated;
GRANT ALL ON FUNCTION public.bar_void(p_ref uuid) TO service_role;


--
-- Name: FUNCTION bar_void_decide(p_request uuid, p_approve boolean, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_void_decide(p_request uuid, p_approve boolean, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_void_decide(p_request uuid, p_approve boolean, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.bar_void_decide(p_request uuid, p_approve boolean, p_note text) TO service_role;


--
-- Name: FUNCTION bar_void_v2(p_ref uuid, p_reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_void_v2(p_ref uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_void_v2(p_ref uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.bar_void_v2(p_ref uuid, p_reason text) TO service_role;


--
-- Name: FUNCTION bar_withdraw(p_event uuid, p_shift uuid, p_amount integer, p_ref uuid, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bar_withdraw(p_event uuid, p_shift uuid, p_amount integer, p_ref uuid, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bar_withdraw(p_event uuid, p_shift uuid, p_amount integer, p_ref uuid, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.bar_withdraw(p_event uuid, p_shift uuid, p_amount integer, p_ref uuid, p_note text) TO service_role;


--
-- Name: FUNCTION benefit_preview(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.benefit_preview(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.benefit_preview(p_token text) TO anon;
GRANT ALL ON FUNCTION public.benefit_preview(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.benefit_preview(p_token text) TO service_role;


--
-- Name: FUNCTION cancel_pending_order(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cancel_pending_order(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cancel_pending_order(p_order uuid) TO authenticated;
GRANT ALL ON FUNCTION public.cancel_pending_order(p_order uuid) TO service_role;


--
-- Name: FUNCTION cash_sale(p_event uuid, p_ticket_type uuid, p_quantity integer, p_buyer jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cash_sale(p_event uuid, p_ticket_type uuid, p_quantity integer, p_buyer jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cash_sale(p_event uuid, p_ticket_type uuid, p_quantity integer, p_buyer jsonb) TO service_role;


--
-- Name: FUNCTION cash_void(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cash_void(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cash_void(p_order uuid) TO authenticated;
GRANT ALL ON FUNCTION public.cash_void(p_order uuid) TO service_role;


--
-- Name: FUNCTION catalog_batches(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.catalog_batches(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.catalog_batches(p_event uuid) TO anon;
GRANT ALL ON FUNCTION public.catalog_batches(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.catalog_batches(p_event uuid) TO service_role;


--
-- Name: FUNCTION check_in(p_ticket uuid, p_gate text, p_device text, p_offline boolean, p_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_in(p_ticket uuid, p_gate text, p_device text, p_offline boolean, p_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_in(p_ticket uuid, p_gate text, p_device text, p_offline boolean, p_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION check_in_token(p_token text, p_gate text, p_device text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_in_token(p_token text, p_gate text, p_device text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_in_token(p_token text, p_gate text, p_device text) TO authenticated;
GRANT ALL ON FUNCTION public.check_in_token(p_token text, p_gate text, p_device text) TO service_role;


--
-- Name: FUNCTION claim_benefit(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.claim_benefit(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_benefit(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.claim_benefit(p_token text) TO service_role;


--
-- Name: FUNCTION claim_goal_reward(p_goal uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.claim_goal_reward(p_goal uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_goal_reward(p_goal uuid) TO authenticated;
GRANT ALL ON FUNCTION public.claim_goal_reward(p_goal uuid) TO service_role;


--
-- Name: FUNCTION confirm_free_order(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.confirm_free_order(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.confirm_free_order(p_order uuid) TO service_role;


--
-- Name: FUNCTION confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.confirm_mp_payment(p_order uuid, p_payment_id text, p_status text, p_amount numeric, p_currency text) TO service_role;


--
-- Name: FUNCTION confirm_payment(p_order uuid, p_mp_payment_id text, p_approved boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.confirm_payment(p_order uuid, p_mp_payment_id text, p_approved boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.confirm_payment(p_order uuid, p_mp_payment_id text, p_approved boolean) TO service_role;


--
-- Name: FUNCTION confirm_transfer(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.confirm_transfer(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.confirm_transfer(p_order uuid) TO authenticated;
GRANT ALL ON FUNCTION public.confirm_transfer(p_order uuid) TO service_role;


--
-- Name: FUNCTION coupon_preview(p_event uuid, p_code text, p_subtotal integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.coupon_preview(p_event uuid, p_code text, p_subtotal integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.coupon_preview(p_event uuid, p_code text, p_subtotal integer) TO authenticated;
GRANT ALL ON FUNCTION public.coupon_preview(p_event uuid, p_code text, p_subtotal integer) TO service_role;


--
-- Name: FUNCTION create_benefit(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid, p_quantity integer, p_amount integer, p_product uuid, p_pct integer, p_category text, p_note text, p_claim_until timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_benefit(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid, p_quantity integer, p_amount integer, p_product uuid, p_pct integer, p_category text, p_note text, p_claim_until timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_benefit(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid, p_quantity integer, p_amount integer, p_product uuid, p_pct integer, p_category text, p_note text, p_claim_until timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.create_benefit(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid, p_quantity integer, p_amount integer, p_product uuid, p_pct integer, p_category text, p_note text, p_claim_until timestamp with time zone) TO service_role;


--
-- Name: FUNCTION create_benefit_v2(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid, p_quantity integer, p_amount integer, p_product uuid, p_pct integer, p_category text, p_note text, p_claim_until timestamp with time zone, p_batch uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_benefit_v2(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid, p_quantity integer, p_amount integer, p_product uuid, p_pct integer, p_category text, p_note text, p_claim_until timestamp with time zone, p_batch uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_benefit_v2(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid, p_quantity integer, p_amount integer, p_product uuid, p_pct integer, p_category text, p_note text, p_claim_until timestamp with time zone, p_batch uuid) TO authenticated;
GRANT ALL ON FUNCTION public.create_benefit_v2(p_event uuid, p_title text, p_kind text, p_links integer, p_ticket_type uuid, p_quantity integer, p_amount integer, p_product uuid, p_pct integer, p_category text, p_note text, p_claim_until timestamp with time zone, p_batch uuid) TO service_role;


--
-- Name: FUNCTION create_order(p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text, p_coupon text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_order(p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text, p_coupon text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_order(p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text, p_coupon text) TO service_role;


--
-- Name: FUNCTION create_order_for(p_user uuid, p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text, p_coupon text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_order_for(p_user uuid, p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text, p_coupon text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_order_for(p_user uuid, p_event uuid, p_items jsonb, p_buyer jsonb, p_promoter_code text, p_coupon text) TO service_role;


--
-- Name: FUNCTION create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.create_sales_link(p_event uuid, p_promoter uuid, p_items jsonb) TO service_role;


--
-- Name: FUNCTION create_sales_link_order_for(p_user uuid, p_token uuid, p_buyer jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_sales_link_order_for(p_user uuid, p_token uuid, p_buyer jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_sales_link_order_for(p_user uuid, p_token uuid, p_buyer jsonb) TO service_role;


--
-- Name: FUNCTION create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer) TO authenticated;
GRANT ALL ON FUNCTION public.create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer) TO service_role;


--
-- Name: FUNCTION create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer, p_batch_description text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer, p_batch_description text) TO anon;
GRANT ALL ON FUNCTION public.create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer, p_batch_description text) TO authenticated;
GRANT ALL ON FUNCTION public.create_ticket_type_with_batch(p_event uuid, p_name text, p_kind public.ticket_kind, p_description text, p_people_per_unit integer, p_bar_credit integer, p_max_per_order integer, p_batch_name text, p_price integer, p_quota integer, p_service_fee integer, p_free boolean, p_max_per_dni integer, p_batch_description text) TO service_role;


--
-- Name: FUNCTION data_version(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.data_version(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.data_version(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.data_version(p_event uuid) TO service_role;


--
-- Name: FUNCTION door_admit(p_ticket uuid, p_gate text, p_device text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.door_admit(p_ticket uuid, p_gate text, p_device text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.door_admit(p_ticket uuid, p_gate text, p_device text) TO authenticated;
GRANT ALL ON FUNCTION public.door_admit(p_ticket uuid, p_gate text, p_device text) TO service_role;


--
-- Name: FUNCTION door_guests(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.door_guests(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.door_guests(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.door_guests(p_event uuid) TO service_role;


--
-- Name: FUNCTION door_list(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.door_list(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.door_list(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.door_list(p_event uuid) TO service_role;


--
-- Name: FUNCTION door_list_v2(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.door_list_v2(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.door_list_v2(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.door_list_v2(p_event uuid) TO service_role;


--
-- Name: FUNCTION door_offline_list(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.door_offline_list(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.door_offline_list(p_event uuid) TO service_role;


--
-- Name: FUNCTION door_sync(p_items jsonb, p_gate text, p_device text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.door_sync(p_items jsonb, p_gate text, p_device text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.door_sync(p_items jsonb, p_gate text, p_device text) TO authenticated;
GRANT ALL ON FUNCTION public.door_sync(p_items jsonb, p_gate text, p_device text) TO service_role;


--
-- Name: FUNCTION event_sale_offer(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.event_sale_offer(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.event_sale_offer(p_event uuid) TO anon;
GRANT ALL ON FUNCTION public.event_sale_offer(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.event_sale_offer(p_event uuid) TO service_role;


--
-- Name: FUNCTION expire_reservations(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.expire_reservations() FROM PUBLIC;
GRANT ALL ON FUNCTION public.expire_reservations() TO service_role;


--
-- Name: FUNCTION guest_admit(p_guest uuid, p_gate text, p_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_admit(p_guest uuid, p_gate text, p_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_admit(p_guest uuid, p_gate text, p_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.guest_admit(p_guest uuid, p_gate text, p_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION guest_buyers(p_event uuid, p_q text, p_limit integer, p_offset integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_buyers(p_event uuid, p_q text, p_limit integer, p_offset integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_buyers(p_event uuid, p_q text, p_limit integer, p_offset integer) TO authenticated;
GRANT ALL ON FUNCTION public.guest_buyers(p_event uuid, p_q text, p_limit integer, p_offset integer) TO service_role;


--
-- Name: FUNCTION guest_view(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_view(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_view(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.guest_view(p_event uuid) TO service_role;


--
-- Name: FUNCTION mail_claim(p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_claim(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_claim(p_limit integer) TO service_role;


--
-- Name: FUNCTION mail_done(p_id uuid, p_lease uuid, p_ok boolean, p_error text, p_provider_id text, p_retry_minutes integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_done(p_id uuid, p_lease uuid, p_ok boolean, p_error text, p_provider_id text, p_retry_minutes integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_done(p_id uuid, p_lease uuid, p_ok boolean, p_error text, p_provider_id text, p_retry_minutes integer) TO service_role;


--
-- Name: FUNCTION mail_prepare(p_id uuid, p_lease uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_prepare(p_id uuid, p_lease uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_prepare(p_id uuid, p_lease uuid) TO service_role;


--
-- Name: FUNCTION mail_report(p_configured boolean, p_error text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_report(p_configured boolean, p_error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_report(p_configured boolean, p_error text) TO service_role;


--
-- Name: FUNCTION mail_set_reply_to(p_event uuid, p_email text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_set_reply_to(p_event uuid, p_email text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_set_reply_to(p_event uuid, p_email text) TO authenticated;
GRANT ALL ON FUNCTION public.mail_set_reply_to(p_event uuid, p_email text) TO service_role;


--
-- Name: FUNCTION mail_status(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_status(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_status(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.mail_status(p_event uuid) TO service_role;


--
-- Name: FUNCTION mail_test(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_test(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_test(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.mail_test(p_event uuid) TO service_role;


--
-- Name: FUNCTION mail_worker_authorize(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_worker_authorize(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_worker_authorize(p_token text) TO service_role;


--
-- Name: FUNCTION mail_worker_config(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mail_worker_config() FROM PUBLIC;
GRANT ALL ON FUNCTION public.mail_worker_config() TO service_role;


--
-- Name: FUNCTION mark_order_refunded(p_order uuid, p_actor uuid, p_payment_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mark_order_refunded(p_order uuid, p_actor uuid, p_payment_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mark_order_refunded(p_order uuid, p_actor uuid, p_payment_id text) TO service_role;


--
-- Name: FUNCTION my_bootstrap(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.my_bootstrap(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_bootstrap(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.my_bootstrap(p_event uuid) TO service_role;


--
-- Name: FUNCTION my_events(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.my_events() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_events() TO authenticated;
GRANT ALL ON FUNCTION public.my_events() TO service_role;


--
-- Name: FUNCTION my_purchase_events(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.my_purchase_events() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_purchase_events() TO authenticated;
GRANT ALL ON FUNCTION public.my_purchase_events() TO service_role;


--
-- Name: FUNCTION my_ticket_secrets(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.my_ticket_secrets() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_ticket_secrets() TO authenticated;
GRANT ALL ON FUNCTION public.my_ticket_secrets() TO service_role;


--
-- Name: FUNCTION order_mail_history(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.order_mail_history(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.order_mail_history(p_order uuid) TO authenticated;
GRANT ALL ON FUNCTION public.order_mail_history(p_order uuid) TO service_role;


--
-- Name: FUNCTION outside_sales_list(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.outside_sales_list(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.outside_sales_list(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.outside_sales_list(p_event uuid) TO service_role;


--
-- Name: FUNCTION owner_account_deletable(p_user uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_account_deletable(p_user uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_account_deletable(p_user uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_account_deletable(p_user uuid) TO service_role;


--
-- Name: FUNCTION owner_cancel_invitation(p_invitation uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_cancel_invitation(p_invitation uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_cancel_invitation(p_invitation uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_cancel_invitation(p_invitation uuid) TO service_role;


--
-- Name: FUNCTION owner_close_event(p_event uuid, p_confirmation text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_close_event(p_event uuid, p_confirmation text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_close_event(p_event uuid, p_confirmation text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_close_event(p_event uuid, p_confirmation text) TO service_role;


--
-- Name: FUNCTION owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb) TO service_role;


--
-- Name: FUNCTION owner_delete_bar_product(p_product uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_delete_bar_product(p_product uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_delete_bar_product(p_product uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_delete_bar_product(p_product uuid) TO service_role;


--
-- Name: FUNCTION owner_delete_batch(p_batch uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_delete_batch(p_batch uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_delete_batch(p_batch uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_delete_batch(p_batch uuid) TO service_role;


--
-- Name: FUNCTION owner_delete_benefit(p_benefit uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_delete_benefit(p_benefit uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_delete_benefit(p_benefit uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_delete_benefit(p_benefit uuid) TO service_role;


--
-- Name: FUNCTION owner_delete_event(p_event uuid, p_confirm_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_delete_event(p_event uuid, p_confirm_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_delete_event(p_event uuid, p_confirm_name text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_delete_event(p_event uuid, p_confirm_name text) TO service_role;


--
-- Name: FUNCTION owner_delete_goal(p_goal uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_delete_goal(p_goal uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_delete_goal(p_goal uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_delete_goal(p_goal uuid) TO service_role;


--
-- Name: FUNCTION owner_delete_ticket_type(p_type uuid, p_confirm_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_delete_ticket_type(p_type uuid, p_confirm_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_delete_ticket_type(p_type uuid, p_confirm_name text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_delete_ticket_type(p_type uuid, p_confirm_name text) TO service_role;


--
-- Name: FUNCTION owner_event_devices(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_event_devices(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_event_devices(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_event_devices(p_event uuid) TO service_role;


--
-- Name: FUNCTION owner_event_options(p_event uuid, p_web boolean, p_show_remaining boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_event_options(p_event uuid, p_web boolean, p_show_remaining boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_event_options(p_event uuid, p_web boolean, p_show_remaining boolean) TO authenticated;
GRANT ALL ON FUNCTION public.owner_event_options(p_event uuid, p_web boolean, p_show_remaining boolean) TO service_role;


--
-- Name: FUNCTION owner_guest_list(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_guest_list(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_guest_list(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_guest_list(p_event uuid) TO service_role;


--
-- Name: FUNCTION owner_guest_set_access(p_event uuid, p_user uuid, p_scopes text[], p_details text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_guest_set_access(p_event uuid, p_user uuid, p_scopes text[], p_details text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_guest_set_access(p_event uuid, p_user uuid, p_scopes text[], p_details text[]) TO authenticated;
GRANT ALL ON FUNCTION public.owner_guest_set_access(p_event uuid, p_user uuid, p_scopes text[], p_details text[]) TO service_role;


--
-- Name: FUNCTION owner_guest_set_scopes(p_event uuid, p_user uuid, p_scopes text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_guest_set_scopes(p_event uuid, p_user uuid, p_scopes text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_guest_set_scopes(p_event uuid, p_user uuid, p_scopes text[]) TO authenticated;
GRANT ALL ON FUNCTION public.owner_guest_set_scopes(p_event uuid, p_user uuid, p_scopes text[]) TO service_role;


--
-- Name: FUNCTION owner_health(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_health(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_health(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_health(p_event uuid) TO service_role;


--
-- Name: FUNCTION owner_inbound_mail_mark_read(p_event uuid, p_mail uuid, p_read boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_inbound_mail_mark_read(p_event uuid, p_mail uuid, p_read boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_inbound_mail_mark_read(p_event uuid, p_mail uuid, p_read boolean) TO authenticated;
GRANT ALL ON FUNCTION public.owner_inbound_mail_mark_read(p_event uuid, p_mail uuid, p_read boolean) TO service_role;


--
-- Name: FUNCTION owner_incident_create(p_event uuid, p_title text, p_detail text, p_severity text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_incident_create(p_event uuid, p_title text, p_detail text, p_severity text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_incident_create(p_event uuid, p_title text, p_detail text, p_severity text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_incident_create(p_event uuid, p_title text, p_detail text, p_severity text) TO service_role;


--
-- Name: FUNCTION owner_incident_resolve(p_incident uuid, p_resolved boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_incident_resolve(p_incident uuid, p_resolved boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_incident_resolve(p_incident uuid, p_resolved boolean) TO authenticated;
GRANT ALL ON FUNCTION public.owner_incident_resolve(p_incident uuid, p_resolved boolean) TO service_role;


--
-- Name: FUNCTION owner_operations(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_operations(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_operations(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_operations(p_event uuid) TO service_role;


--
-- Name: FUNCTION owner_pay_promoter(p_event uuid, p_promoter uuid, p_amount integer, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_pay_promoter(p_event uuid, p_promoter uuid, p_amount integer, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_pay_promoter(p_event uuid, p_promoter uuid, p_amount integer, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_pay_promoter(p_event uuid, p_promoter uuid, p_amount integer, p_note text) TO service_role;


--
-- Name: FUNCTION owner_pay_promoter_credit(p_event uuid, p_promoter uuid, p_amount integer, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_pay_promoter_credit(p_event uuid, p_promoter uuid, p_amount integer, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_pay_promoter_credit(p_event uuid, p_promoter uuid, p_amount integer, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_pay_promoter_credit(p_event uuid, p_promoter uuid, p_amount integer, p_note text) TO service_role;


--
-- Name: FUNCTION owner_reinvite_team_member(p_event uuid, p_email text, p_role public.app_role, p_name text, p_parent uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_reinvite_team_member(p_event uuid, p_email text, p_role public.app_role, p_name text, p_parent uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_reinvite_team_member(p_event uuid, p_email text, p_role public.app_role, p_name text, p_parent uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_reinvite_team_member(p_event uuid, p_email text, p_role public.app_role, p_name text, p_parent uuid) TO service_role;


--
-- Name: FUNCTION owner_reminder_complete(p_reminder uuid, p_completed boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_reminder_complete(p_reminder uuid, p_completed boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_reminder_complete(p_reminder uuid, p_completed boolean) TO authenticated;
GRANT ALL ON FUNCTION public.owner_reminder_complete(p_reminder uuid, p_completed boolean) TO service_role;


--
-- Name: FUNCTION owner_reminder_create(p_event uuid, p_title text, p_detail text, p_remind_at timestamp with time zone, p_recipient_email text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_reminder_create(p_event uuid, p_title text, p_detail text, p_remind_at timestamp with time zone, p_recipient_email text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_reminder_create(p_event uuid, p_title text, p_detail text, p_remind_at timestamp with time zone, p_recipient_email text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_reminder_create(p_event uuid, p_title text, p_detail text, p_remind_at timestamp with time zone, p_recipient_email text) TO service_role;


--
-- Name: FUNCTION owner_remove_team_member(p_event uuid, p_user uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_remove_team_member(p_event uuid, p_user uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_remove_team_member(p_event uuid, p_user uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_remove_team_member(p_event uuid, p_user uuid) TO service_role;


--
-- Name: FUNCTION owner_resend_team_invitation(p_invitation uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_resend_team_invitation(p_invitation uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_resend_team_invitation(p_invitation uuid) TO authenticated;
GRANT ALL ON FUNCTION public.owner_resend_team_invitation(p_invitation uuid) TO service_role;


--
-- Name: FUNCTION owner_set_promoter_sales(p_event uuid, p_promoter uuid, p_enabled boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_set_promoter_sales(p_event uuid, p_promoter uuid, p_enabled boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_set_promoter_sales(p_event uuid, p_promoter uuid, p_enabled boolean) TO service_role;
GRANT ALL ON FUNCTION public.owner_set_promoter_sales(p_event uuid, p_promoter uuid, p_enabled boolean) TO authenticated;


--
-- Name: FUNCTION owner_set_web_visible(p_event uuid, p_visible boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_set_web_visible(p_event uuid, p_visible boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_set_web_visible(p_event uuid, p_visible boolean) TO authenticated;
GRANT ALL ON FUNCTION public.owner_set_web_visible(p_event uuid, p_visible boolean) TO service_role;


--
-- Name: FUNCTION owner_web_discard(p_scope text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_web_discard(p_scope text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_web_discard(p_scope text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_web_discard(p_scope text) TO service_role;


--
-- Name: FUNCTION owner_web_get(p_scope text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_web_get(p_scope text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_web_get(p_scope text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_web_get(p_scope text) TO service_role;


--
-- Name: FUNCTION owner_web_publish(p_scope text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_web_publish(p_scope text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_web_publish(p_scope text) TO authenticated;
GRANT ALL ON FUNCTION public.owner_web_publish(p_scope text) TO service_role;


--
-- Name: FUNCTION owner_web_restore(p_version bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_web_restore(p_version bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_web_restore(p_version bigint) TO authenticated;
GRANT ALL ON FUNCTION public.owner_web_restore(p_version bigint) TO service_role;


--
-- Name: FUNCTION owner_web_save(p_scope text, p_content jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_web_save(p_scope text, p_content jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_web_save(p_scope text, p_content jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.owner_web_save(p_scope text, p_content jsonb) TO service_role;


--
-- Name: FUNCTION pass_admit(p_pass uuid, p_count integer, p_gate text, p_device text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pass_admit(p_pass uuid, p_count integer, p_gate text, p_device text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pass_admit(p_pass uuid, p_count integer, p_gate text, p_device text) TO authenticated;
GRANT ALL ON FUNCTION public.pass_admit(p_pass uuid, p_count integer, p_gate text, p_device text) TO service_role;


--
-- Name: FUNCTION pass_check(p_token text, p_gate text, p_device text, p_count integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pass_check(p_token text, p_gate text, p_device text, p_count integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pass_check(p_token text, p_gate text, p_device text, p_count integer) TO authenticated;
GRANT ALL ON FUNCTION public.pass_check(p_token text, p_gate text, p_device text, p_count integer) TO service_role;


--
-- Name: FUNCTION patch_event_settings(p_event uuid, p_patch jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.patch_event_settings(p_event uuid, p_patch jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.patch_event_settings(p_event uuid, p_patch jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.patch_event_settings(p_event uuid, p_patch jsonb) TO service_role;


--
-- Name: FUNCTION promoter_board(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.promoter_board(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.promoter_board(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.promoter_board(p_event uuid) TO service_role;


--
-- Name: FUNCTION promoter_public(p_event uuid, p_code text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.promoter_public(p_event uuid, p_code text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.promoter_public(p_event uuid, p_code text) TO anon;
GRANT ALL ON FUNCTION public.promoter_public(p_event uuid, p_code text) TO authenticated;
GRANT ALL ON FUNCTION public.promoter_public(p_event uuid, p_code text) TO service_role;


--
-- Name: FUNCTION public_home(p_fecha text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.public_home(p_fecha text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.public_home(p_fecha text) TO anon;
GRANT ALL ON FUNCTION public.public_home(p_fecha text) TO authenticated;
GRANT ALL ON FUNCTION public.public_home(p_fecha text) TO service_role;


--
-- Name: FUNCTION public_promoter_ref(p_event uuid, p_slug text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.public_promoter_ref(p_event uuid, p_slug text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.public_promoter_ref(p_event uuid, p_slug text) TO anon;
GRANT ALL ON FUNCTION public.public_promoter_ref(p_event uuid, p_slug text) TO authenticated;
GRANT ALL ON FUNCTION public.public_promoter_ref(p_event uuid, p_slug text) TO service_role;


--
-- Name: FUNCTION push_keys_get(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_keys_get() FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_keys_get() TO service_role;


--
-- Name: FUNCTION push_keys_init(p_public text, p_private text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_keys_init(p_public text, p_private text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_keys_init(p_public text, p_private text) TO service_role;


--
-- Name: FUNCTION push_public_key(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_public_key() FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_public_key() TO authenticated;
GRANT ALL ON FUNCTION public.push_public_key() TO service_role;


--
-- Name: FUNCTION push_sub_result(p_endpoint text, p_ok boolean, p_gone boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_sub_result(p_endpoint text, p_ok boolean, p_gone boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_sub_result(p_endpoint text, p_ok boolean, p_gone boolean) TO service_role;


--
-- Name: FUNCTION push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text) TO authenticated;
GRANT ALL ON FUNCTION public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text) TO service_role;


--
-- Name: FUNCTION push_test(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_test() FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_test() TO authenticated;
GRANT ALL ON FUNCTION public.push_test() TO service_role;


--
-- Name: FUNCTION push_unsubscribe(p_endpoint text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_unsubscribe(p_endpoint text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_unsubscribe(p_endpoint text) TO authenticated;
GRANT ALL ON FUNCTION public.push_unsubscribe(p_endpoint text) TO service_role;


--
-- Name: FUNCTION push_worker_batch(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_worker_batch() FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_worker_batch() TO service_role;


--
-- Name: FUNCTION push_worker_done(p_id bigint, p_ok boolean, p_error text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.push_worker_done(p_id bigint, p_ok boolean, p_error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_worker_done(p_id bigint, p_ok boolean, p_error text) TO service_role;


--
-- Name: FUNCTION qr_scans_overview(p_event uuid, p_place text, p_result text, p_q text, p_ticket uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.qr_scans_overview(p_event uuid, p_place text, p_result text, p_q text, p_ticket uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.qr_scans_overview(p_event uuid, p_place text, p_result text, p_q text, p_ticket uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) TO authenticated;
GRANT ALL ON FUNCTION public.qr_scans_overview(p_event uuid, p_place text, p_result text, p_q text, p_ticket uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) TO service_role;


--
-- Name: FUNCTION qr_scans_summary(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.qr_scans_summary(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.qr_scans_summary(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) TO authenticated;
GRANT ALL ON FUNCTION public.qr_scans_summary(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) TO service_role;


--
-- Name: FUNCTION receive_cash(p_event uuid, p_promoter uuid, p_amount integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.receive_cash(p_event uuid, p_promoter uuid, p_amount integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.receive_cash(p_event uuid, p_promoter uuid, p_amount integer) TO service_role;
GRANT ALL ON FUNCTION public.receive_cash(p_event uuid, p_promoter uuid, p_amount integer) TO authenticated;


--
-- Name: FUNCTION recon_accept(p_event uuid, p_kind text, p_ref uuid, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_accept(p_event uuid, p_kind text, p_ref uuid, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_accept(p_event uuid, p_kind text, p_ref uuid, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.recon_accept(p_event uuid, p_kind text, p_ref uuid, p_note text) TO service_role;


--
-- Name: FUNCTION recon_finish(p_event uuid, p_source text, p_ok boolean, p_fetched integer, p_since timestamp with time zone, p_message text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_finish(p_event uuid, p_source text, p_ok boolean, p_fetched integer, p_since timestamp with time zone, p_message text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_finish(p_event uuid, p_source text, p_ok boolean, p_fetched integer, p_since timestamp with time zone, p_message text) TO service_role;


--
-- Name: FUNCTION recon_ignore_payment(p_event uuid, p_payment text, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_ignore_payment(p_event uuid, p_payment text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_ignore_payment(p_event uuid, p_payment text, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.recon_ignore_payment(p_event uuid, p_payment text, p_note text) TO service_role;


--
-- Name: FUNCTION recon_ingest(p_event uuid, p_payments jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_ingest(p_event uuid, p_payments jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_ingest(p_event uuid, p_payments jsonb) TO service_role;


--
-- Name: FUNCTION recon_link(p_event uuid, p_kind text, p_ref uuid, p_payment text, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_link(p_event uuid, p_kind text, p_ref uuid, p_payment text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_link(p_event uuid, p_kind text, p_ref uuid, p_payment text, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.recon_link(p_event uuid, p_kind text, p_ref uuid, p_payment text, p_note text) TO service_role;


--
-- Name: FUNCTION recon_status(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_status(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_status(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.recon_status(p_event uuid) TO service_role;


--
-- Name: FUNCTION recon_unmatched_payments(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_unmatched_payments(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_unmatched_payments(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.recon_unmatched_payments(p_event uuid) TO service_role;


--
-- Name: FUNCTION recon_worker_authorize(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_worker_authorize(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_worker_authorize(p_token text) TO service_role;


--
-- Name: FUNCTION recon_worker_events(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recon_worker_events() FROM PUBLIC;
GRANT ALL ON FUNCTION public.recon_worker_events() TO service_role;


--
-- Name: FUNCTION reconcile_cash(p_entry uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reconcile_cash(p_entry uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reconcile_cash(p_entry uuid) TO service_role;
GRANT ALL ON FUNCTION public.reconcile_cash(p_entry uuid) TO authenticated;


--
-- Name: FUNCTION record_outside_sale(p_type uuid, p_amount integer, p_method text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.record_outside_sale(p_type uuid, p_amount integer, p_method text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_outside_sale(p_type uuid, p_amount integer, p_method text) TO authenticated;
GRANT ALL ON FUNCTION public.record_outside_sale(p_type uuid, p_amount integer, p_method text) TO service_role;


--
-- Name: FUNCTION redeem_benefit(p_link uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.redeem_benefit(p_link uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.redeem_benefit(p_link uuid) TO authenticated;
GRANT ALL ON FUNCTION public.redeem_benefit(p_link uuid) TO service_role;


--
-- Name: FUNCTION refund_info(p_order uuid, p_actor uuid, p_payment_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refund_info(p_order uuid, p_actor uuid, p_payment_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refund_info(p_order uuid, p_actor uuid, p_payment_id text) TO service_role;


--
-- Name: FUNCTION refunds_pending(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refunds_pending(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refunds_pending(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.refunds_pending(p_event uuid) TO service_role;


--
-- Name: FUNCTION registered_users(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.registered_users(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.registered_users(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.registered_users(p_event uuid) TO service_role;


--
-- Name: FUNCTION regret_request(p_event uuid, p_name text, p_dni text, p_email text, p_order text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.regret_request(p_event uuid, p_name text, p_dni text, p_email text, p_order text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.regret_request(p_event uuid, p_name text, p_dni text, p_email text, p_order text) TO anon;
GRANT ALL ON FUNCTION public.regret_request(p_event uuid, p_name text, p_dni text, p_email text, p_order text) TO authenticated;
GRANT ALL ON FUNCTION public.regret_request(p_event uuid, p_name text, p_dni text, p_email text, p_order text) TO service_role;


--
-- Name: FUNCTION regret_resolve(p_id uuid, p_status text, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.regret_resolve(p_id uuid, p_status text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.regret_resolve(p_id uuid, p_status text, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.regret_resolve(p_id uuid, p_status text, p_note text) TO service_role;


--
-- Name: FUNCTION reject_transfer(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reject_transfer(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reject_transfer(p_order uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reject_transfer(p_order uuid) TO service_role;


--
-- Name: FUNCTION release_order_refund(p_order uuid, p_payment_id text, p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.release_order_refund(p_order uuid, p_payment_id text, p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.release_order_refund(p_order uuid, p_payment_id text, p_token uuid) TO service_role;


--
-- Name: FUNCTION remove_guest(p_guest uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.remove_guest(p_guest uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.remove_guest(p_guest uuid) TO authenticated;
GRANT ALL ON FUNCTION public.remove_guest(p_guest uuid) TO service_role;


--
-- Name: FUNCTION reorder_ticket_types(p_event uuid, p_ids uuid[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reorder_ticket_types(p_event uuid, p_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reorder_ticket_types(p_event uuid, p_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.reorder_ticket_types(p_event uuid, p_ids uuid[]) TO service_role;


--
-- Name: FUNCTION report_event_device(p_event uuid, p_device text, p_area text, p_station text, p_pending integer, p_confirm boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.report_event_device(p_event uuid, p_device text, p_area text, p_station text, p_pending integer, p_confirm boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.report_event_device(p_event uuid, p_device text, p_area text, p_station text, p_pending integer, p_confirm boolean) TO authenticated;
GRANT ALL ON FUNCTION public.report_event_device(p_event uuid, p_device text, p_area text, p_station text, p_pending integer, p_confirm boolean) TO service_role;


--
-- Name: FUNCTION report_transfer(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.report_transfer(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.report_transfer(p_order uuid) TO authenticated;
GRANT ALL ON FUNCTION public.report_transfer(p_order uuid) TO service_role;


--
-- Name: FUNCTION resend_ticket_mail(p_ticket uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.resend_ticket_mail(p_ticket uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.resend_ticket_mail(p_ticket uuid) TO authenticated;
GRANT ALL ON FUNCTION public.resend_ticket_mail(p_ticket uuid) TO service_role;


--
-- Name: FUNCTION reserve_order_refund(p_order uuid, p_actor uuid, p_payment_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reserve_order_refund(p_order uuid, p_actor uuid, p_payment_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reserve_order_refund(p_order uuid, p_actor uuid, p_payment_id text) TO service_role;


--
-- Name: FUNCTION revoke_benefit_link(p_link uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.revoke_benefit_link(p_link uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.revoke_benefit_link(p_link uuid) TO authenticated;
GRANT ALL ON FUNCTION public.revoke_benefit_link(p_link uuid) TO service_role;


--
-- Name: FUNCTION sales_link_preview(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sales_link_preview(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sales_link_preview(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.sales_link_preview(p_token uuid) TO authenticated;
GRANT ALL ON FUNCTION public.sales_link_preview(p_token uuid) TO service_role;


--
-- Name: FUNCTION sandbox_current(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sandbox_current() TO anon;
GRANT ALL ON FUNCTION public.sandbox_current() TO authenticated;
GRANT ALL ON FUNCTION public.sandbox_current() TO service_role;


--
-- Name: FUNCTION sandbox_mark_paid(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sandbox_mark_paid(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sandbox_mark_paid(p_order uuid) TO authenticated;
GRANT ALL ON FUNCTION public.sandbox_mark_paid(p_order uuid) TO service_role;


--
-- Name: FUNCTION sandbox_overview(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sandbox_overview(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sandbox_overview(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.sandbox_overview(p_event uuid) TO service_role;


--
-- Name: FUNCTION sandbox_qr_list(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sandbox_qr_list(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sandbox_qr_list(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.sandbox_qr_list(p_event uuid) TO service_role;


--
-- Name: FUNCTION sandbox_register_account(p_event uuid, p_user uuid, p_email text, p_password text, p_name text, p_role text, p_dni text, p_actor uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sandbox_register_account(p_event uuid, p_user uuid, p_email text, p_password text, p_name text, p_role text, p_dni text, p_actor uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sandbox_register_account(p_event uuid, p_user uuid, p_email text, p_password text, p_name text, p_role text, p_dni text, p_actor uuid) TO service_role;


--
-- Name: FUNCTION sandbox_reset(p_from uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sandbox_reset(p_from uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sandbox_reset(p_from uuid) TO authenticated;
GRANT ALL ON FUNCTION public.sandbox_reset(p_from uuid) TO service_role;


--
-- Name: FUNCTION sandbox_simulate_payment(p_order uuid, p_approved boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sandbox_simulate_payment(p_order uuid, p_approved boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sandbox_simulate_payment(p_order uuid, p_approved boolean) TO authenticated;
GRANT ALL ON FUNCTION public.sandbox_simulate_payment(p_order uuid, p_approved boolean) TO service_role;


--
-- Name: FUNCTION set_bar_lead(p_event uuid, p_user uuid, p_lead boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_bar_lead(p_event uuid, p_user uuid, p_lead boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_bar_lead(p_event uuid, p_user uuid, p_lead boolean) TO authenticated;
GRANT ALL ON FUNCTION public.set_bar_lead(p_event uuid, p_user uuid, p_lead boolean) TO service_role;


--
-- Name: FUNCTION set_bar_product_cost(p_product uuid, p_cost integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_bar_product_cost(p_product uuid, p_cost integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_bar_product_cost(p_product uuid, p_cost integer) TO authenticated;
GRANT ALL ON FUNCTION public.set_bar_product_cost(p_product uuid, p_cost integer) TO service_role;


--
-- Name: FUNCTION set_bar_stock_tracking(p_event uuid, p_product uuid, p_track boolean, p_units integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_bar_stock_tracking(p_event uuid, p_product uuid, p_track boolean, p_units integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_bar_stock_tracking(p_event uuid, p_product uuid, p_track boolean, p_units integer) TO authenticated;
GRANT ALL ON FUNCTION public.set_bar_stock_tracking(p_event uuid, p_product uuid, p_track boolean, p_units integer) TO service_role;


--
-- Name: FUNCTION set_order_preference(p_order uuid, p_preference text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_order_preference(p_order uuid, p_preference text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_order_preference(p_order uuid, p_preference text) TO service_role;


--
-- Name: FUNCTION set_order_transfer(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_order_transfer(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_order_transfer(p_order uuid) TO service_role;


--
-- Name: FUNCTION set_sale_status(p_event uuid, p_status text, p_opens_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_sale_status(p_event uuid, p_status text, p_opens_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_sale_status(p_event uuid, p_status text, p_opens_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.set_sale_status(p_event uuid, p_status text, p_opens_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION set_sold_outside(p_type uuid, p_on boolean, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_sold_outside(p_type uuid, p_on boolean, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_sold_outside(p_type uuid, p_on boolean, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.set_sold_outside(p_type uuid, p_on boolean, p_note text) TO service_role;


--
-- Name: FUNCTION settle_order_balance(p_order uuid, p_amount integer, p_method text, p_reference text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.settle_order_balance(p_order uuid, p_amount integer, p_method text, p_reference text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.settle_order_balance(p_order uuid, p_amount integer, p_method text, p_reference text) TO authenticated;
GRANT ALL ON FUNCTION public.settle_order_balance(p_order uuid, p_amount integer, p_method text, p_reference text) TO service_role;


--
-- Name: FUNCTION site_analytics(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.site_analytics(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.site_analytics(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) TO authenticated;
GRANT ALL ON FUNCTION public.site_analytics(p_event uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) TO service_role;


--
-- Name: FUNCTION split_pass(p_pass uuid, p_count integer, p_to_email text, p_to_name text, p_to_dni text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.split_pass(p_pass uuid, p_count integer, p_to_email text, p_to_name text, p_to_dni text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.split_pass(p_pass uuid, p_count integer, p_to_email text, p_to_name text, p_to_dni text) TO authenticated;
GRANT ALL ON FUNCTION public.split_pass(p_pass uuid, p_count integer, p_to_email text, p_to_name text, p_to_dni text) TO service_role;


--
-- Name: FUNCTION start_checkout_attempt(p_user uuid, p_attempt uuid, p_request jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.start_checkout_attempt(p_user uuid, p_attempt uuid, p_request jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.start_checkout_attempt(p_user uuid, p_attempt uuid, p_request jsonb) TO service_role;


--
-- Name: FUNCTION sync_auth_profile(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sync_auth_profile() FROM PUBLIC;
GRANT ALL ON FUNCTION public.sync_auth_profile() TO service_role;


--
-- Name: FUNCTION sync_markers(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sync_markers(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sync_markers(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.sync_markers(p_event uuid) TO service_role;


--
-- Name: FUNCTION ticket_catalog(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ticket_catalog(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_catalog(p_event uuid) TO anon;
GRANT ALL ON FUNCTION public.ticket_catalog(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.ticket_catalog(p_event uuid) TO service_role;


--
-- Name: FUNCTION track_page_events(p_event uuid, p_visitor text, p_session text, p_device text, p_events jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.track_page_events(p_event uuid, p_visitor text, p_session text, p_device text, p_events jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.track_page_events(p_event uuid, p_visitor text, p_session text, p_device text, p_events jsonb) TO anon;
GRANT ALL ON FUNCTION public.track_page_events(p_event uuid, p_visitor text, p_session text, p_device text, p_events jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.track_page_events(p_event uuid, p_visitor text, p_session text, p_device text, p_events jsonb) TO service_role;


--
-- Name: FUNCTION transactions_overview(p_event uuid, p_scope text, p_recon text, p_method text, p_q text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.transactions_overview(p_event uuid, p_scope text, p_recon text, p_method text, p_q text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.transactions_overview(p_event uuid, p_scope text, p_recon text, p_method text, p_q text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) TO authenticated;
GRANT ALL ON FUNCTION public.transactions_overview(p_event uuid, p_scope text, p_recon text, p_method text, p_q text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) TO service_role;


--
-- Name: FUNCTION transactions_summary(p_event uuid, p_scope text, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.transactions_summary(p_event uuid, p_scope text, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.transactions_summary(p_event uuid, p_scope text, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) TO authenticated;
GRANT ALL ON FUNCTION public.transactions_summary(p_event uuid, p_scope text, p_from timestamp with time zone, p_to timestamp with time zone, p_bucket text) TO service_role;


--
-- Name: FUNCTION transfer_suggestions(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.transfer_suggestions(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.transfer_suggestions(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.transfer_suggestions(p_event uuid) TO service_role;


--
-- Name: FUNCTION transfer_ticket(p_ticket uuid, p_to_email text, p_to_name text, p_to_dni text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.transfer_ticket(p_ticket uuid, p_to_email text, p_to_name text, p_to_dni text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.transfer_ticket(p_ticket uuid, p_to_email text, p_to_name text, p_to_dni text) TO service_role;
GRANT ALL ON FUNCTION public.transfer_ticket(p_ticket uuid, p_to_email text, p_to_name text, p_to_dni text) TO authenticated;


--
-- Name: FUNCTION vibe_counts(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.vibe_counts(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.vibe_counts(p_event uuid) TO anon;
GRANT ALL ON FUNCTION public.vibe_counts(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.vibe_counts(p_event uuid) TO service_role;


--
-- Name: FUNCTION void_order(p_order uuid, p_refunded boolean, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.void_order(p_order uuid, p_refunded boolean, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.void_order(p_order uuid, p_refunded boolean, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.void_order(p_order uuid, p_refunded boolean, p_note text) TO service_role;


--
-- Name: FUNCTION web_public(p_event uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.web_public(p_event uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.web_public(p_event uuid) TO anon;
GRANT ALL ON FUNCTION public.web_public(p_event uuid) TO authenticated;
GRANT ALL ON FUNCTION public.web_public(p_event uuid) TO service_role;


--
-- Name: TABLE checkout_attempts; Type: ACL; Schema: private; Owner: -
--

GRANT SELECT,INSERT ON TABLE private.checkout_attempts TO service_role;


--
-- Name: TABLE audit_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.audit_log TO service_role;
GRANT SELECT ON TABLE public.audit_log TO authenticated;


--
-- Name: SEQUENCE audit_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,USAGE ON SEQUENCE public.audit_log_id_seq TO service_role;


--
-- Name: TABLE bar_closings; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_closings TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_closings TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_closings TO service_role;


--
-- Name: TABLE bar_product_costs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,DELETE ON TABLE public.bar_product_costs TO anon;
GRANT SELECT,DELETE ON TABLE public.bar_product_costs TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_product_costs TO service_role;


--
-- Name: TABLE bar_products; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.bar_products TO service_role;
GRANT SELECT ON TABLE public.bar_products TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_products TO authenticated;


--
-- Name: TABLE bar_sales; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.bar_sales TO service_role;
GRANT SELECT ON TABLE public.bar_sales TO authenticated;


--
-- Name: TABLE bar_stock_counts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_stock_counts TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_stock_counts TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_stock_counts TO service_role;


--
-- Name: TABLE bar_void_requests; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_void_requests TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_void_requests TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_void_requests TO service_role;


--
-- Name: TABLE bar_withdrawals; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_withdrawals TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_withdrawals TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.bar_withdrawals TO service_role;


--
-- Name: TABLE batches; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.batches TO service_role;
GRANT SELECT ON TABLE public.batches TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.batches TO authenticated;


--
-- Name: TABLE benefit_links; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.benefit_links TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.benefit_links TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.benefit_links TO service_role;


--
-- Name: TABLE benefits; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.benefits TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.benefits TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.benefits TO service_role;


--
-- Name: TABLE blacklist; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.blacklist TO service_role;
GRANT SELECT,INSERT,DELETE ON TABLE public.blacklist TO authenticated;


--
-- Name: TABLE cash_ledger; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cash_ledger TO service_role;
GRANT SELECT ON TABLE public.cash_ledger TO authenticated;


--
-- Name: TABLE checkins; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.checkins TO service_role;
GRANT SELECT ON TABLE public.checkins TO authenticated;


--
-- Name: TABLE commission_rules; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.commission_rules TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.commission_rules TO authenticated;


--
-- Name: TABLE coupons; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.coupons TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.coupons TO authenticated;


--
-- Name: TABLE event_incidents; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.event_incidents TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.event_incidents TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.event_incidents TO service_role;


--
-- Name: TABLE event_invitations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.event_invitations TO anon;
GRANT SELECT,INSERT,UPDATE ON TABLE public.event_invitations TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.event_invitations TO service_role;


--
-- Name: TABLE event_reminders; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.event_reminders TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.event_reminders TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.event_reminders TO service_role;


--
-- Name: TABLE event_roles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.event_roles TO service_role;
GRANT SELECT ON TABLE public.event_roles TO authenticated;


--
-- Name: COLUMN event_roles.parent_id; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(parent_id) ON TABLE public.event_roles TO authenticated;


--
-- Name: COLUMN event_roles.active; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(active) ON TABLE public.event_roles TO authenticated;


--
-- Name: TABLE events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.events TO service_role;
GRANT SELECT ON TABLE public.events TO anon;
GRANT SELECT ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.name; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(name) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.starts_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(starts_at) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.venue; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(venue) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.address; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(address) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.capacity; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(capacity) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.doors_open; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(doors_open) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.min_age; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(min_age) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.status; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(status) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.settings; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(settings) ON TABLE public.events TO authenticated;


--
-- Name: COLUMN events.ends_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(ends_at) ON TABLE public.events TO authenticated;


--
-- Name: TABLE goal_awards; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.goal_awards TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.goal_awards TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.goal_awards TO service_role;


--
-- Name: TABLE guest_access; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.guest_access TO service_role;


--
-- Name: TABLE guest_list; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_list TO service_role;
GRANT SELECT ON TABLE public.guest_list TO authenticated;


--
-- Name: TABLE inbound_emails; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.inbound_emails TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.inbound_emails TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.inbound_emails TO service_role;


--
-- Name: TABLE mail_outbox; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.mail_outbox TO service_role;


--
-- Name: TABLE order_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.order_items TO service_role;
GRANT SELECT ON TABLE public.order_items TO authenticated;


--
-- Name: TABLE order_refund_reservations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.order_refund_reservations TO service_role;


--
-- Name: TABLE orders; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.orders TO service_role;
GRANT SELECT ON TABLE public.orders TO authenticated;


--
-- Name: TABLE outside_sales; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.outside_sales TO service_role;
GRANT SELECT ON TABLE public.outside_sales TO authenticated;


--
-- Name: TABLE page_events; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,DELETE ON TABLE public.page_events TO anon;
GRANT SELECT,DELETE ON TABLE public.page_events TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.page_events TO service_role;


--
-- Name: TABLE page_stats; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.page_stats TO service_role;
GRANT SELECT ON TABLE public.page_stats TO authenticated;


--
-- Name: TABLE payment_attempts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.payment_attempts TO service_role;


--
-- Name: TABLE profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.profiles TO service_role;
GRANT SELECT ON TABLE public.profiles TO authenticated;


--
-- Name: COLUMN profiles.name; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(name) ON TABLE public.profiles TO authenticated;


--
-- Name: COLUMN profiles.dni; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(dni) ON TABLE public.profiles TO authenticated;


--
-- Name: COLUMN profiles.phone; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(phone) ON TABLE public.profiles TO authenticated;


--
-- Name: COLUMN profiles.birth_date; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(birth_date) ON TABLE public.profiles TO authenticated;


--
-- Name: COLUMN profiles.marketing_opt_in; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(marketing_opt_in) ON TABLE public.profiles TO authenticated;


--
-- Name: TABLE promoter_goals; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.promoter_goals TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.promoter_goals TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.promoter_goals TO service_role;


--
-- Name: TABLE promoter_payouts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,DELETE,UPDATE ON TABLE public.promoter_payouts TO anon;
GRANT SELECT,DELETE,UPDATE ON TABLE public.promoter_payouts TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.promoter_payouts TO service_role;


--
-- Name: TABLE promoter_stats; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.promoter_stats TO service_role;
GRANT SELECT ON TABLE public.promoter_stats TO authenticated;


--
-- Name: TABLE promoters; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.promoters TO service_role;
GRANT SELECT ON TABLE public.promoters TO anon;
GRANT SELECT ON TABLE public.promoters TO authenticated;


--
-- Name: COLUMN promoters.code; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(code) ON TABLE public.promoters TO authenticated;


--
-- Name: COLUMN promoters.slug; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(slug) ON TABLE public.promoters TO authenticated;


--
-- Name: COLUMN promoters.guest_quota; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(guest_quota) ON TABLE public.promoters TO authenticated;


--
-- Name: COLUMN promoters.cash_limit; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(cash_limit) ON TABLE public.promoters TO authenticated;


--
-- Name: TABLE push_outbox; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.push_outbox TO service_role;


--
-- Name: TABLE push_subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.push_subscriptions TO service_role;


--
-- Name: TABLE qr_scans; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,DELETE ON TABLE public.qr_scans TO anon;
GRANT SELECT,DELETE ON TABLE public.qr_scans TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.qr_scans TO service_role;


--
-- Name: TABLE recon_items; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.recon_items TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.recon_items TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.recon_items TO service_role;


--
-- Name: TABLE recon_runs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.recon_runs TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.recon_runs TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.recon_runs TO service_role;


--
-- Name: TABLE regret_requests; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.regret_requests TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.regret_requests TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.regret_requests TO service_role;


--
-- Name: TABLE ticket_types; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ticket_types TO service_role;
GRANT SELECT ON TABLE public.ticket_types TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.ticket_types TO authenticated;


--
-- Name: TABLE sales_by_day; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.sales_by_day TO service_role;
GRANT SELECT ON TABLE public.sales_by_day TO authenticated;


--
-- Name: TABLE sales_links; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sales_links TO service_role;


--
-- Name: TABLE sandbox_accounts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sandbox_accounts TO service_role;


--
-- Name: TABLE ticket_secrets; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ticket_secrets TO service_role;


--
-- Name: TABLE tickets; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tickets TO service_role;
GRANT SELECT ON TABLE public.tickets TO authenticated;


--
-- Name: TABLE wallet_txns; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.wallet_txns TO service_role;
GRANT SELECT ON TABLE public.wallet_txns TO authenticated;


--
-- Name: TABLE wallets; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.wallets TO service_role;
GRANT SELECT ON TABLE public.wallets TO authenticated;


--
-- Name: TABLE web_content; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.web_content TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.web_content TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.web_content TO service_role;


--
-- Name: TABLE web_versions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.web_versions TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.web_versions TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.web_versions TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--



-- La cuenta especial "Cuenta eliminada" (20261124000200) también tiene login: el perfil de abajo lo necesita.
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000dead', 'cuenta-eliminada@invalid', '{"name": "Cuenta eliminada"}') on conflict (id) do nothing;

-- Datos que dejaron las migraciones (configuración y filas fijas). Las claves de mail_state y recon_state son
-- valores generados en la base local de prueba, no los de producción.
--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: mail_state; Type: TABLE DATA; Schema: private; Owner: -
--

SET SESSION AUTHORIZATION DEFAULT;

ALTER TABLE private.mail_state DISABLE TRIGGER ALL;

COPY private.mail_state (id, configured, checked_at, last_error, function_url, enabled, sender, site_url, worker_token, last_kick_at, reply_to) FROM stdin;
1	f	\N	\N	\N	f	\N	\N	1dca0ec247fa1860c21c71b6ba52163c03eab18361f7ae0f557452bf0844a27d	\N	hola@malacostumbrefest.com.ar
\.


ALTER TABLE private.mail_state ENABLE TRIGGER ALL;

--
-- Data for Name: recon_state; Type: TABLE DATA; Schema: private; Owner: -
--

ALTER TABLE private.recon_state DISABLE TRIGGER ALL;

COPY private.recon_state (id, function_url, worker_token, last_kick_at) FROM stdin;
1	https://tdjcdjnonufvieicazxz.supabase.co/functions/v1/conciliar-auto	d8ab4a4a7bd2c6e020228bfcb88daa1f603034b3afb16f69162608ed222857a8	\N
\.


ALTER TABLE private.recon_state ENABLE TRIGGER ALL;

--
-- Data for Name: profiles; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.profiles DISABLE TRIGGER ALL;

COPY public.profiles (id, name, email, dni, phone, birth_date, marketing_opt_in, created_at, updated_at) FROM stdin;
00000000-0000-0000-0000-00000000dead	Cuenta eliminada	cuenta-eliminada@invalid		\N	\N	f	2026-12-02 22:27:34.938306+00	2026-12-02 22:27:34.952583+00
\.


ALTER TABLE public.profiles ENABLE TRIGGER ALL;

--
-- PostgreSQL database dump complete
--



-- Disparadores que las migraciones pusieron sobre tablas de auth (Supabase): pg_dump -N auth los deja afuera.
CREATE TRIGGER sync_profile_after_signup AFTER INSERT OR UPDATE OF email ON auth.users FOR EACH ROW EXECUTE FUNCTION public.sync_auth_profile();

-- Tareas programadas vigentes (solo si existe pg_cron; en las pruebas locales no está).
-- Tareas programadas vigentes en producción (02/12/2026). Las usa la línea base (scripts/baseline.sh).
-- Si una migración nueva cambia una tarea, se actualiza también acá.
do $do$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job
     where jobname in ('alarmas-de-negocio', 'purgar-registros-tecnicos', 'respaldo-diario', 'resumir-analitica', 'tick');
    perform cron.schedule('tick', '* * * * *', $job$select private.tick()$job$);
    perform cron.schedule('alarmas-de-negocio', '*/10 * * * *', $job$select private.health_check()$job$);
    perform cron.schedule('purgar-registros-tecnicos', '17 7 * * *', $job$select private.purge_technical_logs()$job$);
    perform cron.schedule('resumir-analitica', '27 7 * * *', $job$select private.rollup_page_events()$job$);
    perform cron.schedule('respaldo-diario', '0 9 * * *', $job$select private.take_backup(id) from public.events$job$);
  end if;
end $do$;
select pg_catalog.set_config('search_path', 'public', false);
