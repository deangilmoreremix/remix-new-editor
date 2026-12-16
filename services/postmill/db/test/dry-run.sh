#!/usr/bin/env bash
# Rehearsal of apply-baseline.sh against the local simulation DB: dry run touches nothing; wrong approval hash applies nothing.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
export POSTMILL_ALLOWED_DB_HOST=127.0.0.1 POSTMILL_ALLOWED_DB_NAME=svsim POSTMILL_ALLOW_OWNER_ROLE=0
export MIGRATION_DATABASE_URL='postgresql://postmill_migrator:mig@127.0.0.1:5432/svsim?schema=postmill'
SKIP_BASELINE=1 "$here/test/simulate-supabase.sh" >/dev/null   # builds the sim with the admin step only
out=$("$here/apply-baseline.sh" 2>&1 || true); echo "$out" | tail -3
echo "$out" | grep -q "DRY RUN" 
out2=$(POSTMILL_APPROVED_MIGRATION=deadbeef "$here/apply-baseline.sh" 2>&1 || true); echo "$out2" | grep -q "DRY RUN" && echo "wrong hash -> still dry run: ok"
sha=$(sha256sum "$here/migrations/0001_postmill_baseline.sql" | cut -c1-16)
out3=$(POSTMILL_APPROVED_MIGRATION=$sha "$here/apply-baseline.sh" 2>&1 || true); echo "first approved apply: $(echo "$out3" | grep -c "^applied")"
t=$(su postgres -c "psql -X -At -d svsim -c \"select count(*) from information_schema.tables where table_schema='postmill'\""); echo "postmill tables after apply: $t"; [ "$t" -ge 99 ]
out3=$(POSTMILL_APPROVED_MIGRATION=$sha "$here/apply-baseline.sh" 2>&1 || true); echo "$out3" | tail -1
echo "$out3" | grep -q "first-run only" && echo "second apply refused: ok"
# an owner/admin URL or the wrong schema is refused before anything runs
MIGRATION_DATABASE_URL='postgresql://postgres:x@127.0.0.1:5432/svsim?schema=postmill' "$here/apply-baseline.sh" >/dev/null 2>&1 && { echo "owner role accepted: BAD"; exit 1; } || echo "owner role refused: ok"
MIGRATION_DATABASE_URL='postgresql://postmill_migrator:mig@127.0.0.1:5432/svsim?schema=public' "$here/apply-baseline.sh" >/dev/null 2>&1 && { echo "public schema accepted: BAD"; exit 1; } || echo "schema=public refused: ok"
