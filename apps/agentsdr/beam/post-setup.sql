-- Run on every start of the Beam pod, after `scripts/db/setup.ts --if-empty` (see beam/entrypoint.sh).
-- Host layer, not upstream: upstream's db/schema.sql snapshot lags its code at commit 968a4c4. Every statement here must be
-- idempotent. Each one is copied from the upstream migration named beside it, so the database ends up as upstream expects.
--
-- scripts/add-outreach-email-attempts.ts (src/lib/schema.ts declares outreach_emails.attempts; the snapshot lacks it, and the
-- demo seed and campaign sends fail with: column "attempts" of relation "outreach_emails" does not exist)
ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 1;
