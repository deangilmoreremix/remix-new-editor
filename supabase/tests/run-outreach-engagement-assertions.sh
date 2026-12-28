#!/usr/bin/env bash
# Builds a throwaway Postgres database (shim + the analytics chain + 20261216110000), applies the migration twice (re-run safe),
# runs 80_outreach_engagement_assertions.sql, then applies the DOWN SQL from the migration header and checks nothing is left.
# Usage: PGHOST=... PGUSER=postgres supabase/tests/run-outreach-engagement-assertions.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="sveng_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB" >/dev/null 2>&1' EXIT
Q="psql -q -v ON_ERROR_STOP=1 -d $DB"
$Q -f supabase/tests/00_shim_local_postgres.sql >/dev/null
for m in 20260730_create_distributed_rate_limiter 20261105120000_create_published_videos 20261105160000_published_video_events \
         20261112000000_create_timeline_projects 20261112010000_publish_hardening_slugs 20261112020000_video_analytics; do
  PGOPTIONS="-c client_min_messages=warning" $Q -f "supabase/migrations/$m.sql" >/dev/null
done
M=supabase/migrations/20261216130000_outreach_engagement_thumbnail_clicks.sql
[ "${HARDEN:-}" = 1 ] && $Q -f supabase/tests/05_hardening_preamble.sql >/dev/null
PGOPTIONS="-c client_min_messages=warning" $Q -f $M >/dev/null
PGOPTIONS="-c client_min_messages=warning" $Q -f $M >/dev/null   # second run changes nothing
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/80_outreach_engagement_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL OUTREACH/p;/ERROR/p'
# DOWN: the exact statements from the migration header
sed -n 's/^--   //p' $M | sed -n '/^drop /p' | $Q -f - >/dev/null
LEFT=$($Q -tA -c "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('record_thumbnail_click','video_contact_engagement','video_thumbnail_performance')")
TBL=$($Q -tA -c "select count(*) from information_schema.tables where table_name='video_thumbnail_clicks'")
[ "$LEFT" = 0 ] && [ "$TBL" = 0 ] && echo "DOWN migration removed everything" || { echo "DOWN left $LEFT functions, $TBL tables"; exit 1; }
