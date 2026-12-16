#!/bin/sh
# Runs the PostgreSQL-backed PHPUnit groups (`postgres`, `postgres-rls`) against a DISPOSABLE local PostgreSQL, then removes it.
#
#   cd <patched copy of apps/decroche, with vendor/>      (node host/apply.mjs --apply --target <copy>)
#   sh host/pg-test.sh
#
# Never touches an existing database: it starts its own cluster in a scratch directory on PG_PORT (default 54399), bound to 127.0.0.1.
#
#   PG_BIN   the PostgreSQL bin directory (default: pg_config --bindir, else /usr/lib/postgresql/*/bin, newest)
#   PG_PORT  the TCP port of the scratch cluster
#   Already have a disposable instance? Set SMARTSALES_TEST_PG_OWNER_URL and SMARTSALES_TEST_PG_APP_URL (and, for the RLS run,
#   DATABASE_URL pointing at a postgresql://owner URL whose database name ends in _test) and the cluster step is skipped.
#
# Without PostgreSQL binaries it prints a notice and exits 0: the tests skip themselves the same way when no URL is set.
set -eu
cd "$(dirname "$0")/.."
APP_DIR=$(pwd)
PORT=${PG_PORT:-54399}

if [ -z "${SMARTSALES_TEST_PG_OWNER_URL:-}" ]; then
  BIN=${PG_BIN:-}
  [ -z "$BIN" ] && command -v pg_config >/dev/null 2>&1 && BIN=$(pg_config --bindir)
  [ -z "$BIN" ] && BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)
  if [ -z "$BIN" ] || [ ! -x "$BIN/initdb" ]; then
    echo "pg-test: no PostgreSQL server binaries found (set PG_BIN); the postgres test groups will be skipped." >&2
    exit 0
  fi
  RUN_AS=""
  if [ "$(id -u)" = "0" ]; then
    id postgres >/dev/null 2>&1 || { echo "pg-test: running as root and there is no 'postgres' user to run the server as." >&2; exit 0; }
    RUN_AS="su postgres -s /bin/sh -c"
  fi
  as_pg() { if [ -n "$RUN_AS" ]; then $RUN_AS "$*"; else sh -c "$*"; fi; }

  DATA=$(mktemp -d /var/tmp/smartsales-pg.XXXXXX)
  chmod 755 "$DATA"; [ -n "$RUN_AS" ] && chown postgres "$DATA"
  cleanup() { as_pg "$BIN/pg_ctl -D $DATA/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DATA"; }
  trap cleanup EXIT INT TERM

  as_pg "$BIN/initdb -D $DATA/data -U postgres --auth=trust -E UTF8 >/dev/null"
  as_pg "$BIN/pg_ctl -D $DATA/data -o '-p $PORT -k $DATA -c listen_addresses=127.0.0.1' -l $DATA/log -w start" >/dev/null
  PSQL="$BIN/psql -h 127.0.0.1 -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
  # The functional tests append _test to the database name (APP_ENV=test): bootstrap both.
  $PSQL -d postgres -c "CREATE ROLE ss_owner LOGIN PASSWORD 'owner' NOSUPERUSER NOBYPASSRLS" -c "CREATE ROLE smartsales_app LOGIN PASSWORD 'app' NOSUPERUSER NOBYPASSRLS"
  for DB in ssdb ssdb_test; do
    $PSQL -d postgres -c "CREATE DATABASE $DB OWNER ss_owner"
    $PSQL -d "$DB" -v schema=smartsales -v owner=ss_owner -v app=smartsales_app -v owner_password="'owner'" -v app_password="'app'" -f "$APP_DIR/host/sql/postgres-bootstrap.sql" >/dev/null
  done
  export SMARTSALES_TEST_PG_OWNER_URL="postgresql://ss_owner:owner@127.0.0.1:$PORT/ssdb?serverVersion=16&charset=utf8&search_path=smartsales"
  export SMARTSALES_TEST_PG_APP_URL="postgresql://smartsales_app:app@127.0.0.1:$PORT/ssdb?serverVersion=16&charset=utf8&search_path=smartsales"
  export DATABASE_URL="$SMARTSALES_TEST_PG_OWNER_URL"
fi

export APP_ENV=test
echo "== group postgres (migrations, mapping, RLS, cascades, atomic jti) =="
php vendor/bin/phpunit --group postgres
echo "== group postgres-rls (TenantIsolationTest under real Row-Level Security) =="
php vendor/bin/phpunit --group postgres-rls
