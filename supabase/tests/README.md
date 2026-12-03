# SQL behaviour tests (local Postgres)

These scripts exercise the real migrations (RLS, RPCs, triggers) against a plain
Postgres 16 with a tiny Supabase shim (`auth.jwt()` + the `anon` / `authenticated`
/ `service_role` roles). They print results (there is no pass/fail harness);
read the output against the labels in each script. The Supabase CLI / Docker are
not required.

```bash
createdb svtest && psql -q -d svtest -f supabase/tests/00_shim_local_postgres.sql
for m in 20260730_create_distributed_rate_limiter 20261105120000_create_published_videos \
         20261105160000_published_video_events 20261112000000_create_timeline_projects \
         20261112010000_publish_hardening_slugs 20261112020000_video_analytics \
         20261112030000_retargeting_notifications; do psql -q -v ON_ERROR_STOP=1 -d svtest -f supabase/migrations/$m.sql; done
psql -d svtest -f supabase/tests/10_projects_rls.sql   # then 20_, 30_, 40_ (use a fresh database for 40_)
```
Scripts 10-41 are independent: re-create the database between them.

## Asserting checks and performance
- `./run-assertions.sh` builds a throwaway database from the migrations and runs `50_assertions.sql`: every expectation raises
  on failure, so the script exits non-zero (owner A vs B isolation across projects/videos/revisions/events/notifications,
  anon cannot enumerate or ingest, forged owner, public payload carries no secrets, ingest idempotency/allowlist/limits,
  owner-only delete of analytics). `53_app_onboarding_assertions.sql` covers the app-wide onboarding table (owner-only RLS, no delete, check constraints, anon denied).
- `60_perf_seed.sql` seeds 100k sessions / 600k events; `61_perf_queries.sql` times the owner RPCs (results in `docs/video-analytics.md`).

## Hardening simulation (Stage 10)
`HARDEN=1 ./run-assertions.sh` and `HARDEN=1 ./run-heatmap-assertions.sh` apply `05_hardening_preamble.sql` right before the heatmap migration. It mimics the live project's hardening
(default privileges revoked from PUBLIC/anon/authenticated for new tables, functions and sequences, RLS enabled on every existing table), so the migration must work with only its own
explicit GRANT / REVOKE / ENABLE ROW LEVEL SECURITY. The heatmap assertions end with ACL checks (no PUBLIC/anon execute, authenticated-only owner RPCs, service_role-only writer, no table privileges).
Both scripts need a Postgres role that can `createdb` (e.g. run them as the `postgres` OS user).

## Template favorites and popularity
`53_template_favorites_assertions.sql` checks `template_favorites` (owner isolation, forged owner, bad ids, anonymous) and `template_events` / `template_popularity()` (signed-in only, one signal per user per day, aggregates only, 30-day window).
Build a database with `00_shim_local_postgres.sql`, `05_hardening_preamble.sql` and `supabase/migrations/20261120090000_template_favorites_and_popularity.sql`, then run the assertions; it prints `template favorites + popularity assertions passed`.
