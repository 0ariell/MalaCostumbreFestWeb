#!/usr/bin/env bash
# Aplica la migración en un Postgres local descartable y corre las pruebas de RLS/RPC.
# Uso: scripts/test-db.sh   (requiere Postgres 15+ instalado; usa el puerto 5499)
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
DIR=${PGDIR:-$(mktemp -d)}
RUN=""; [ "$(id -u)" = 0 ] && RUN="su postgres -c" && DIR=/var/lib/postgresql/mc-test-$$
run() { if [ -n "$RUN" ]; then $RUN "$*"; else bash -c "$*"; fi; }
run "mkdir -p $DIR && $PGBIN/initdb -D $DIR/data -A trust -U postgres >/dev/null && $PGBIN/pg_ctl -D $DIR/data -o '-p 5499 -k $DIR' -l $DIR/log -w start >/dev/null"
trap 'run "$PGBIN/pg_ctl -D $DIR/data -m fast stop >/dev/null; rm -rf $DIR"' EXIT
PSQL="psql -h $DIR -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
$PSQL -c "create database mc" >/dev/null
shopt -s nullglob
# pendientes/: migraciones propuestas que todavía no se aplicaron en Supabase (ver docs/12-plan-maestro.md)
for f in supabase/tests/00_supabase_stub.sql supabase/migrations/*.sql supabase/tests/10_rls_and_rpc.sql supabase/pendientes/*.sql supabase/tests/[2-9]*.sql; do
  $PSQL -d mc -f "$f"
done
