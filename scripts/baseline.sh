#!/usr/bin/env bash
# Línea base de migraciones (plan de escalado F2.7).
# Aplica todas las migraciones en un Postgres local descartable y genera supabase/migrations/00000000000000_baseline.sql:
# el esquema completo (tablas, funciones, políticas, permisos) + los datos que dejan las migraciones + las tareas
# programadas vigentes. Después arma otra base SOLO con la línea base y compara las dos: si difieren, falla.
# Uso: scripts/baseline.sh [carpeta-de-migraciones]   (por defecto supabase/migrations)
# No toca producción. Requiere Postgres 15+ (pg_ctl, psql, pg_dump) como scripts/test-db.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=${1:-supabase/migrations}
OUT=supabase/migrations/00000000000000_baseline.sql
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
DIR=${PGDIR:-$(mktemp -d)}
RUN=""; [ "$(id -u)" = 0 ] && RUN="su postgres -c" && DIR=/var/lib/postgresql/mc-baseline-$$
run() { if [ -n "$RUN" ]; then $RUN "$*"; else bash -c "$*"; fi; }
run "mkdir -p $DIR && $PGBIN/initdb -D $DIR/data -A trust -U postgres >/dev/null && $PGBIN/pg_ctl -D $DIR/data -o '-p 5498 -k $DIR' -l $DIR/log -w start >/dev/null"
trap 'run "$PGBIN/pg_ctl -D $DIR/data -m fast stop >/dev/null; rm -rf $DIR"' EXIT
PSQL="psql -h $DIR -p 5498 -U postgres -v ON_ERROR_STOP=1 -q"
DUMP0="$PGBIN/pg_dump -h $DIR -p 5498 -U postgres --no-owner -N auth"
# pg_dump agrega una clave al azar (\restrict) en cada volcado: se saca para poder comparar y para que el archivo sea estable.
dump() { $DUMP0 "$@" | grep -vE '^\\(un)?restrict '; }
TMP=$(mktemp -d)

# 1. Base A: todas las migraciones, como hoy.
$PSQL -c "create database a" >/dev/null
$PSQL -d a -f supabase/tests/00_supabase_stub.sql >/dev/null
for f in "$SRC"/*.sql; do [ "$(basename "$f")" = "$(basename $OUT)" ] && continue; $PSQL -d a -f "$f" >/dev/null 2>&1; done

# 2. Línea base: esquema + datos de las tablas con filas (lo que sembraron las migraciones).
TABLES=$($PSQL -d a -At -c "select coalesce(string_agg(format('--table=%s', quote_ident(n.nspname)||'.'||quote_ident(c.relname)), ' '), '') from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname not in ('auth', 'pg_catalog', 'information_schema') and (xpath('/row/n/text()', query_to_xml(format('select count(*) n from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::int > 0")
{
  echo "-- Línea base de migraciones (plan de escalado F2.7), generada por scripts/baseline.sh el $(date -u +%Y-%m-%d)."
  echo "-- Equivale a aplicar, en orden, las migraciones que ahora están en supabase/archivo/ (producción ya las tiene)."
  echo "-- No se aplica en producción: sirve para las pruebas (npm run test:db) y para armar una base nueva."
  echo "-- Las migraciones nuevas van después de esta, como siempre."
  echo
  echo "-- Los permisos de cada objeto van explícitos más abajo: mientras se crean, nada recibe permisos por defecto"
  echo "-- (al final, pg_dump vuelve a poner los permisos por defecto vigentes)."
  echo "alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;"
  echo "alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;"
  echo "alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;"
  echo
  dump --schema-only a
  echo
  echo "-- La cuenta especial \"Cuenta eliminada\" (20261124000200) también tiene login: el perfil de abajo lo necesita."
  echo "insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000dead', 'cuenta-eliminada@invalid', '{\"name\": \"Cuenta eliminada\"}') on conflict (id) do nothing;"
  echo
  echo "-- Datos que dejaron las migraciones (configuración y filas fijas). Las claves de mail_state y recon_state son"
  echo "-- valores generados en la base local de prueba, no los de producción."
  [ -n "$TABLES" ] && dump --data-only --disable-triggers $TABLES a
  echo
  echo "-- Disparadores que las migraciones pusieron sobre tablas de auth (Supabase): pg_dump -N auth los deja afuera."
  $PSQL -d a -At -c "set search_path = ''" -c "select pg_get_triggerdef(t.oid) || ';' from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'auth'::regnamespace and not t.tgisinternal order by c.relname, t.tgname"
  echo
  echo "-- Tareas programadas vigentes (solo si existe pg_cron; en las pruebas locales no está)."
  cat supabase/baseline-cron.sql
} > "$TMP/baseline.sql"
# pg_dump fija search_path vacío; las migraciones nuevas asumen el de siempre.
echo "select pg_catalog.set_config('search_path', 'public', false);" >> "$TMP/baseline.sql"

# 3. Base B: solo la línea base. Tiene que quedar idéntica a A.
$PSQL -c "create database b" >/dev/null
$PSQL -d b -f supabase/tests/00_supabase_stub.sql >/dev/null
$PSQL -d b -f "$TMP/baseline.sql" >/dev/null
dump --schema-only a > "$TMP/a.sql"; dump --schema-only b > "$TMP/b.sql"
dump --data-only a > "$TMP/a.data" 2>/dev/null; dump --data-only b > "$TMP/b.data" 2>/dev/null
# También lo que las migraciones cambiaron dentro de auth (disparadores, columnas): tiene que coincidir.
$DUMP0 --schema-only -n auth a | grep -vE '^\\(un)?restrict ' >> "$TMP/a.sql"; $DUMP0 --schema-only -n auth b | grep -vE '^\\(un)?restrict ' >> "$TMP/b.sql"
if ! diff -q "$TMP/a.sql" "$TMP/b.sql" >/dev/null; then echo "ESQUEMA DISTINTO:"; diff "$TMP/a.sql" "$TMP/b.sql" | head -40; exit 1; fi
if ! diff -q "$TMP/a.data" "$TMP/b.data" >/dev/null; then echo "DATOS DISTINTOS:"; diff "$TMP/a.data" "$TMP/b.data" | head -40; exit 1; fi
cp "$TMP/baseline.sql" "$OUT"
echo "OK: $OUT ($(wc -l < "$OUT") líneas). Esquema y datos idénticos a aplicar las $(ls "$SRC"/*.sql | grep -vc baseline) migraciones."
