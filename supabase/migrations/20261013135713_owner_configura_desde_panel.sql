-- =============================================================================
-- APLICADA en Supabase el 13/10/2026 (versión 20261013135713) · Etapa 2.1 del plan maestro
--
-- Problema: hoy el owner NO puede guardar nada desde el panel.
--   1. 0001 (init) revoca todo y solo da SELECT a "authenticated".
--   2. optimize_rls_and_foreign_keys borró las políticas "for all" de escritura
--      del owner (tipos, carta, reglas, cupones, blacklist) al deduplicar SELECT.
--
-- Qué hace esta migración: devuelve al owner, y SOLO al owner del evento, la
-- escritura del catálogo (evento, entradas, tandas, carta, comisiones, cupones
-- y personas bloqueadas). Políticas separadas por operación (sin duplicar SELECT,
-- que era lo que marcaba el advisor). Dinero, entradas emitidas, caja y accesos
-- siguen cerrados: esos pasan solo por funciones RPC auditadas.
--
-- Probada en Postgres local con scripts/test-db.sh (ver supabase/tests/20_owner_config.sql)
-- y en producción: un usuario sin rol owner no puede crear entradas ni editar el evento.
-- =============================================================================

-- Evento: el owner edita datos y estado (borrador → en_venta). No puede cambiar id ni created_at.
grant update (name, starts_at, venue, address, capacity, doors_open, min_age, status, settings) on events to authenticated;

-- Tipos de entrada
create policy "owner crea tipos"   on ticket_types for insert to authenticated with check ((select private.is_owner(event_id)));
create policy "owner cambia tipos" on ticket_types for update to authenticated using ((select private.is_owner(event_id))) with check ((select private.is_owner(event_id)));
create policy "owner borra tipos"  on ticket_types for delete to authenticated using ((select private.is_owner(event_id)));
grant insert, update, delete on ticket_types to authenticated;

-- Tandas (la política de UPDATE ya existe en 0001)
create policy "owner crea tandas" on batches for insert to authenticated with check (
  exists (select 1 from ticket_types t where t.id = ticket_type_id and (select private.is_owner(t.event_id))));
create policy "owner borra tandas" on batches for delete to authenticated using (
  exists (select 1 from ticket_types t where t.id = ticket_type_id and (select private.is_owner(t.event_id))));
grant insert, update, delete on batches to authenticated;

-- Carta de la barra
create policy "owner crea carta"   on bar_products for insert to authenticated with check ((select private.is_owner(event_id)));
create policy "owner cambia carta" on bar_products for update to authenticated using ((select private.is_owner(event_id))) with check ((select private.is_owner(event_id)));
create policy "owner borra carta"  on bar_products for delete to authenticated using ((select private.is_owner(event_id)));
grant insert, update, delete on bar_products to authenticated;

-- Reglas de comisión
create policy "owner crea reglas"   on commission_rules for insert to authenticated with check ((select private.is_owner(event_id)));
create policy "owner cambia reglas" on commission_rules for update to authenticated using ((select private.is_owner(event_id))) with check ((select private.is_owner(event_id)));
create policy "owner borra reglas"  on commission_rules for delete to authenticated using ((select private.is_owner(event_id)));
grant insert, update, delete on commission_rules to authenticated;

-- Cupones
create policy "owner crea cupones"   on coupons for insert to authenticated with check ((select private.is_owner(event_id)));
create policy "owner cambia cupones" on coupons for update to authenticated using ((select private.is_owner(event_id))) with check ((select private.is_owner(event_id)));
create policy "owner borra cupones"  on coupons for delete to authenticated using ((select private.is_owner(event_id)));
grant insert, update, delete on coupons to authenticated;

-- Personas bloqueadas
alter table blacklist alter column "by" set default auth.uid();
create policy "owner bloquea"     on blacklist for insert to authenticated with check ((select private.is_owner(event_id)) and "by" = (select auth.uid()));
create policy "owner desbloquea"  on blacklist for delete to authenticated using ((select private.is_owner(event_id)));
grant insert, delete on blacklist to authenticated;

-- Auditoría de lo que antes no quedaba registrado
create trigger audit_ticket_types after insert or update or delete on ticket_types for each row execute function private.trg_audit();
create trigger audit_batches_ins  after insert or delete on batches for each row execute function private.trg_audit();
create trigger audit_products     after insert or update or delete on bar_products for each row execute function private.trg_audit();
create trigger audit_coupons      after insert or update or delete on coupons for each row execute function private.trg_audit();

-- Las tandas no tienen event_id propio: la auditoría lo toma del tipo de entrada
-- (antes quedaban registradas sin evento y el owner no las veía en el historial).
create or replace function private.trg_audit() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare v_event uuid; v_row jsonb := to_jsonb(coalesce(new, old));
begin
  v_event := case tg_table_name
               when 'events'  then (v_row ->> 'id')::uuid
               when 'batches' then (select t.event_id from ticket_types t where t.id = (v_row ->> 'ticket_type_id')::uuid)
               else (v_row ->> 'event_id')::uuid end;
  insert into audit_log (event_id, actor_id, action, entity, entity_id, detail)
  values (v_event, auth.uid(), lower(tg_op), tg_table_name, (v_row ->> 'id'),
          jsonb_build_object('antes', to_jsonb(old), 'despues', to_jsonb(new)));
  return coalesce(new, old);
end $$;
revoke execute on function private.trg_audit() from public, anon, authenticated;
