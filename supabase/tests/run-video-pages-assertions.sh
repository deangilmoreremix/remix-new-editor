#!/usr/bin/env bash
# Throwaway local Postgres (no Supabase CLI / Docker): applies the Video Pages migrations TWICE (they must be idempotent), then runs
# 80_video_pages_remix_assertions.sql. Never touches a real project.
# Usage: PGHOST=<socket dir or host> PGPORT=<port> PGUSER=postgres supabase/tests/run-video-pages-assertions.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="svvp_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB" >/dev/null 2>&1' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/00_shim_local_postgres.sql >/dev/null
for m in 20261113120000_create_landing_pages 20261216090000_landing_page_schedule_expiry 20261223110000_landing_pages_private_profile \
         20261226000000_landing_page_library 20261227000000_landing_page_slugs 20261227010000_landing_pages_private_visibility; do
  for pass in 1 2; do PGOPTIONS="-c client_min_messages=warning" psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "supabase/migrations/$m.sql" >/dev/null; done
done
echo "migrations applied twice without error"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/80_video_pages_remix_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/PASSED/p;/ERROR/p'
