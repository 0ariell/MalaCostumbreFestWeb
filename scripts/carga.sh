#!/usr/bin/env bash
# Prueba de carga de la compra (plan de infraestructura I19) en un Postgres local descartable. NUNCA contra producción.
# Muchas personas compran a la vez una tanda con pocos lugares: no se vende de más, los contadores cierran y nada queda trabado.
# Uso: scripts/carga.sh [personas a la vez] [segundos]     (por defecto 40 y 15; necesita Postgres 15+ y pgbench)
set -euo pipefail
cd "$(dirname "$0")/.."
CLIENTS=${1:-40}; SECS=${2:-15}
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
RUN=""; DIR=$(mktemp -d)
[ "$(id -u)" = 0 ] && RUN="su postgres -c" && DIR=/var/lib/postgresql/mc-carga-$$
run() { if [ -n "$RUN" ]; then $RUN "$*"; else bash -c "$*"; fi; }
run "mkdir -p $DIR && $PGBIN/initdb -D $DIR/data -A trust -U postgres >/dev/null && $PGBIN/pg_ctl -D $DIR/data -o '-p 5498 -k $DIR -c max_connections=200' -l $DIR/log -w start >/dev/null"
trap 'rm -f "${OUT:-}" "${ERR:-}"; run "$PGBIN/pg_ctl -D $DIR/data -m fast stop >/dev/null; rm -rf $DIR"' EXIT
PSQL="psql -h $DIR -p 5498 -U postgres -v ON_ERROR_STOP=1 -qAt"
$PSQL -c "create database mc"
for f in supabase/tests/00_supabase_stub.sql supabase/migrations/*.sql; do $PSQL -d mc -f "$f" >/dev/null; done

$PSQL -d mc >/dev/null <<'SQL'
insert into auth.users (id, email) select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'p' || n || '@carga.test' from generate_series(1, 3000) n;
insert into public.events (id, name, starts_at, venue, capacity, status, settings)
  values ('e0000000-0000-0000-0000-000000000001', 'Carga', now() + interval '30 days', 'Local', 5000, 'en_venta', '{"sector_capacity":{"comun":5000,"vip":5000}}');
insert into public.ticket_types (id, event_id, name, kind, description, people_per_unit, bar_credit, max_per_order, sector, active, sellable, sort_order)
  values ('70000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'Pocas', 'general', '', 1, 0, 4, 'comun', true, true, 1),
         ('70000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', 'Muchas', 'general', '', 1, 0, 4, 'comun', true, true, 2);
insert into public.batches (ticket_type_id, name, price, service_fee, quota, sort_order)
  values ('70000000-0000-0000-0000-000000000001', 'T', 5000, 0, 100, 1), ('70000000-0000-0000-0000-000000000002', 'T', 5000, 0, 4000, 1);
-- Una compra como la pide crear-pago; "no hay lugar" es una respuesta válida, cualquier otra falla se cuenta aparte. Una de cada dos se paga.
create table public.carga(resultado text);
create function public.carga_comprar(p_n int, p_tipo int, p_cant int, p_paga boolean) returns void language plpgsql as $$
declare v jsonb; v_id uuid; v_total numeric;
begin
  begin
    v := public.start_checkout_attempt(('00000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid, gen_random_uuid(), jsonb_build_object(
      'event_id', 'e0000000-0000-0000-0000-000000000001', 'method', 'mp',
      'items', jsonb_build_array(jsonb_build_object('ticket_type_id', '70000000-0000-0000-0000-00000000000' || p_tipo, 'quantity', p_cant)),
      'buyer', jsonb_build_object('name', 'Persona Carga', 'dni', (30000000 + p_n)::text, 'email', 'p' || p_n || '@carga.test')));
  exception when others then insert into public.carga values (sqlstate || ' ' || sqlerrm); return; end;
  insert into public.carga values ('ok');
  v_id := (v->>'orderId')::uuid;
  if p_paga then
    select total into v_total from public.orders where id = v_id;
    begin
      perform public.confirm_mp_payment(v_id, 'CARGA-' || v_id, 'approved', v_total, 'ARS');
    exception when others then insert into public.carga values (sqlstate || ' al pagar: ' || sqlerrm); end;
  end if;
end $$;
SQL
BENCH=$DIR/compra.sql; OUT=$(mktemp); ERR=$(mktemp)
run "cat > $BENCH" <<'SQL'
\set n random(1, 3000)
\set tipo random(1, 2)
\set cant random(1, 3)
\set paga random(0, 1)
select public.carga_comprar(:n, :tipo, :cant, :paga = 1);
SQL
echo "== $CLIENTS personas comprando a la vez durante $SECS s, con la tarea de cada minuto corriendo sin parar"
( while sleep 0.5; do $PSQL -d mc -c "select public.expire_reservations()" >/dev/null 2>>"$ERR" || true; done ) & LOOP=$!
run "$PGBIN/pgbench -h $DIR -p 5498 -U postgres -n -c $CLIENTS -j 4 -T $SECS -f $BENCH mc" > "$OUT" 2>&1 || { cat "$OUT"; kill $LOOP; echo "FALLÓ: pgbench"; exit 1; }
grep -E "processed|failed|latency|tps" "$OUT"
kill $LOOP 2>/dev/null || true; wait $LOOP 2>/dev/null || true
[ ! -s "$ERR" ] || { cat "$ERR"; echo "FALLÓ: la tarea que libera reservas"; exit 1; }
$PSQL -d mc <<'SQL'
\echo '== Qué contestó'
select count(*) || '  ' || left(resultado, 110) from public.carga group by resultado order by count(*) desc limit 8;
\echo '== Controles'
select 'tanda ' || t.name || ': cupo ' || b.quota || ', vendidas ' || b.sold || ', reservadas ' || b.reserved from public.batches b join public.ticket_types t on t.id = b.ticket_type_id order by t.sort_order;
do $$ declare n int; begin
  if (select count(*) from public.orders where status = 'pagada') < 20 then raise exception 'FALLÓ: casi no hubo compras pagadas, la prueba no probó nada'; end if;
  select count(*) into n from public.batches where sold + reserved > quota or sold < 0 or reserved < 0; if n > 0 then raise exception 'FALLÓ: se vendió de más'; end if;
  select count(*) into n from public.batches b where
    b.sold <> (select coalesce(sum(i.quantity), 0) from public.order_items i join public.orders o on o.id = i.order_id where i.batch_id = b.id and o.status = 'pagada')
    or b.reserved <> (select coalesce(sum(i.quantity), 0) from public.order_items i join public.orders o on o.id = i.order_id where i.batch_id = b.id and o.status = 'pendiente');
  if n > 0 then raise exception 'FALLÓ: los contadores no coinciden con las compras'; end if;
  select count(*) into n from public.orders o where o.status = 'pagada' and (select count(*) from public.tickets k where k.order_id = o.id) <> (select sum(quantity) from public.order_items i where i.order_id = o.id);
  if n > 0 then raise exception 'FALLÓ: compras pagadas con entradas de más o de menos'; end if;
  select count(*) into n from public.carga where resultado ~ '^(40P01|40001|55P03|57014|XX)' or resultado like '% al pagar: %'; if n > 0 then raise exception 'FALLÓ: % compras trabadas entre sí', n; end if;
end $$;
\echo 'OK: sin sobreventa, contadores iguales a las compras, una entrada por lugar pagado y sin trabas'
SQL
