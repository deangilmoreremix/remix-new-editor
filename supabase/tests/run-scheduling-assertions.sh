#!/usr/bin/env bash
# Social scheduling: migration + behaviour + concurrency checks against throwaway local Postgres databases.
#   1. FRESH database        : every scheduling migration from empty, then 74_ assertions.
#   2. PRODUCTION-shaped     : the schema production has today (old migrations) + legacy rows in every state, then the consolidation
#                              migration, 76_ assertions, then the whole chain re-applied (a "re-push") and asserted again.
#   3. CONCURRENCY           : parallel database sessions claiming the same queue, and claim vs cancel racing.
# Usage: PGHOST=127.0.0.1 PGPORT=55432 PGUSER=postgres supabase/tests/run-scheduling-assertions.sh
# Needs a role that can createdb (no Supabase CLI / Docker). Extensions are replaced by supabase/tests/07_scheduling_shim.sql.
set -euo pipefail
cd "$(dirname "$0")/../.."
Q="psql -q -v ON_ERROR_STOP=1"
CHAIN="20260730_create_distributed_rate_limiter 20261104120000_create_video_leads 20261105120000_create_published_videos 20261105160000_published_video_events 20261112000000_create_timeline_projects 20261112010000_publish_hardening_slugs 20261112020000_video_analytics 20261112030000_retargeting_notifications"
OLD="20261125120000_scheduled_posts 20261126120000_scheduled_publishing"
NEW="20261211120000_social_scheduling_consolidation 20261211130000_scheduled_media_durable 20261211140000_scheduler_queue_actions"
ADMIN="20261230120000_scheduler_admin_monitoring"
DBS=""
cleanup() { for d in $DBS; do dropdb --if-exists "$d" >/dev/null 2>&1 || true; done; rm -rf "${WORK:-}"; }
trap cleanup EXIT
WORK="$(mktemp -d)"
apply() { PGOPTIONS="-c client_min_messages=warning" $Q -d "$1" -f "supabase/migrations/$2.sql" >/dev/null; }
base_db() { createdb "$1"; DBS="$DBS $1"; $Q -d "$1" -f supabase/tests/00_shim_local_postgres.sql >/dev/null; $Q -d "$1" -f supabase/tests/07_scheduling_shim.sql >/dev/null; for m in $CHAIN; do apply "$1" "$m"; done; }
run() { $Q -d "$1" -f "$2" 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/PASSED/p;/ERROR/p;/ASSERTION/p'; }

echo "=== 1. fresh database"
F="schedfresh_$$"; base_db "$F"; for m in $OLD $NEW; do apply "$F" "$m"; done
run "$F" supabase/tests/74_social_scheduling_assertions.sql
run "$F" supabase/tests/77_scheduled_media_assertions.sql
run "$F" supabase/tests/78_scheduler_queue_actions_assertions.sql
run "$F" supabase/tests/79_scheduler_review_fixes_assertions.sql

echo "=== 2. production-shaped database (old schema + legacy rows -> consolidation -> re-push)"
P="schedprod_$$"; base_db "$P"; for m in $OLD; do apply "$P" "$m"; done
$Q -d "$P" -f supabase/tests/75_social_scheduling_legacy_seed.sql >/dev/null
for m in $NEW; do apply "$P" "$m"; done
run "$P" supabase/tests/76_social_scheduling_legacy_migration_assertions.sql
echo "--- re-push: old migrations and the new one applied AGAIN, nothing may change or be lost"
for m in $OLD $NEW $NEW; do apply "$P" "$m"; done
run "$P" supabase/tests/76_social_scheduling_legacy_migration_assertions.sql
run "$P" supabase/tests/76b_legacy_import_rerun_assertions.sql

echo "--- admin monitoring migration on the production-shaped database: applied twice, the report still builds"
for m in $ADMIN $ADMIN; do apply "$P" "$m"; done
built="$($Q -At -d "$P" -c "select jsonb_typeof(public.scheduler_admin_overview() -> 'queue') = 'object'")"
if [ "$built" != "t" ]; then echo "FAILED - the admin overview does not build on the production-shaped database (got: '$built')"; exit 1; fi
echo "ok - the admin overview builds on the production-shaped database"

echo "=== 3. concurrency (parallel sessions)"
C="schedconc_$$"; base_db "$C"; for m in $OLD $NEW; do apply "$C" "$m"; done
$Q -d "$C" >/dev/null <<'SQL'
select public.set_scheduler_paused(false, null, 'test');
insert into public.scheduled_posts (id, clerk_user_id, media_url, media_type, platforms, scheduled_for, status, scheduler)
  select gen_random_uuid(), 'userR', 'https://cdn.example.com/' || g || '.mp4', 'video', '{youtube}', now() + interval '1 hour', 'scheduled', 'supabase' from generate_series(1, 400) g;
insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, run_at, next_attempt_at)
  select id, 'userR', 'youtube', 1, now() - interval '1 minute', now() - interval '1 minute' from public.scheduled_posts where clerk_user_id = 'userR';
SQL
echo "--- 8 overlapping workers drain 400 due destinations"
for w in 1 2 3 4 5 6 7 8; do
  ( while :; do
      n=$($Q -At -d "$C" -c "select id from public.claim_due_scheduler_targets(25, 120, 'w$w')" | tee -a "$WORK/claimed_$w.txt" | wc -l)
      [ "$n" -eq 0 ] && break
    done ) &
done
wait
cat "$WORK"/claimed_*.txt > "$WORK/all.txt"
TOTAL=$(wc -l < "$WORK/all.txt"); UNIQ=$(sort -u "$WORK/all.txt" | wc -l)
echo "claimed rows: $TOTAL, distinct: $UNIQ"
[ "$TOTAL" -eq 400 ] && [ "$UNIQ" -eq 400 ] || { echo "ASSERTION FAILED: a destination was claimed twice or missed"; exit 1; }
echo "ok - 8 overlapping workers claimed all 400 destinations exactly once"
$Q -At -d "$C" -c "select count(*) from public.scheduled_post_targets where status = 'processing' and attempts = 1 and locked_by is not null" | grep -qx 400 && echo "ok - each was leased once with attempt 1"

echo "--- claim vs cancel race on 100 destinations"
$Q -d "$C" >/dev/null <<'SQL'
delete from public.scheduled_posts where clerk_user_id = 'userR';
insert into public.scheduled_posts (id, clerk_user_id, media_url, media_type, platforms, scheduled_for, status, scheduler)
  select gen_random_uuid(), 'userR', 'https://cdn.example.com/r' || g || '.mp4', 'video', '{youtube}', now() + interval '1 hour', 'scheduled', 'supabase' from generate_series(1, 100) g;
insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, run_at, next_attempt_at)
  select id, 'userR', 'youtube', 1, now() - interval '1 minute', now() - interval '1 minute' from public.scheduled_posts where clerk_user_id = 'userR';
SQL
( while :; do n=$($Q -At -d "$C" -c "select id from public.claim_due_scheduler_targets(5, 120, 'racer')" | wc -l); [ "$n" -eq 0 ] && break; done ) &
( $Q -d "$C" -c "select public.cancel_scheduled_targets('userR', id) from public.scheduled_posts where clerk_user_id = 'userR'" >/dev/null ) &
wait
RES=$($Q -At -d "$C" -c "select count(*) filter (where status = 'cancelled') || '/' || count(*) filter (where status = 'processing') || '/' || count(*) filter (where status not in ('cancelled','processing')) from public.scheduled_post_targets where clerk_user_id = 'userR'")
CAN=${RES%%/*}; REST=${RES#*/}; PROC=${REST%%/*}; OTHER=${REST#*/}
echo "cancelled=$CAN processing=$PROC other=$OTHER"
[ $((CAN + PROC)) -eq 100 ] && [ "$OTHER" -eq 0 ] || { echo "ASSERTION FAILED: a destination was both claimed and cancelled, or lost"; exit 1; }
BOTH=$($Q -At -d "$C" -c "select count(*) from public.scheduled_post_targets where status = 'processing' and cancelled_at is not null")
[ "$BOTH" -eq 0 ] && echo "ok - every destination ended up EITHER cancelled OR claimed, never both ($CAN cancelled, $PROC claimed)"
echo "--- claim vs reschedule race on 100 destinations"
$Q -d "$C" >/dev/null <<'SQL'
delete from public.scheduled_posts where clerk_user_id = 'userR';
insert into public.scheduled_posts (id, clerk_user_id, media_url, media_type, platforms, scheduled_for, status, scheduler)
  select gen_random_uuid(), 'userR', 'https://cdn.example.com/m' || g || '.mp4', 'video', '{youtube}', now() + interval '1 hour', 'scheduled', 'supabase' from generate_series(1, 100) g;
insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, run_at, next_attempt_at)
  select id, 'userR', 'youtube', 1, now() - interval '1 minute', now() - interval '1 minute' from public.scheduled_posts where clerk_user_id = 'userR';
SQL
( while :; do n=$($Q -At -d "$C" -c "select id from public.claim_due_scheduler_targets(5, 120, 'racer2')" | wc -l); [ "$n" -eq 0 ] && break; done ) &
( $Q -d "$C" -At -c "select count(*) from (select public.reschedule_scheduled_target('userR', id, now() + interval '3 hours') from public.scheduled_post_targets where clerk_user_id = 'userR' and status = 'scheduled') x" >/dev/null 2>&1 || true ) &
wait
RES=$($Q -At -d "$C" -c "select count(*) filter (where status = 'processing') || '/' || count(*) filter (where status = 'scheduled' and run_at > now() + interval '2 hours') || '/' || count(*) filter (where status not in ('processing', 'scheduled')) || '/' || count(*) filter (where status = 'processing' and run_at > now()) from public.scheduled_post_targets where clerk_user_id = 'userR'")
echo "processing/moved/other/both = $RES"
PROC2=${RES%%/*}; REST2=${RES#*/}; MOVED=${REST2%%/*}; REST3=${REST2#*/}; OTHER2=${REST3%%/*}; BOTH2=${REST3#*/}
[ $((PROC2 + MOVED)) -eq 100 ] && [ "$OTHER2" -eq 0 ] && [ "$BOTH2" -eq 0 ] || { echo "ASSERTION FAILED: a destination was both claimed and moved, or lost"; exit 1; }
echo "ok - every destination was EITHER sent to the worker OR moved, never both ($PROC2 claimed, $MOVED moved)"
echo "=== 4. admin monitoring (fresh database with a known queue)"
A="schedadmin_$$"; base_db "$A"; for m in $OLD $NEW $ADMIN; do apply "$A" "$m"; done
for m in $ADMIN; do apply "$A" "$m"; done  # re-applying changes nothing
run "$A" supabase/tests/81_scheduler_admin_assertions.sql

echo "ALL SCHEDULING CHECKS PASSED"
