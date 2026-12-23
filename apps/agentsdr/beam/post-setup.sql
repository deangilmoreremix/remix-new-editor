-- Run on every start of the Beam pod, after `scripts/db/setup.ts --if-empty` (see beam/entrypoint.sh).
-- Host layer, not upstream: upstream's db/schema.sql snapshot can lag its code (first seen at commit 968a4c4). Every statement here must be
-- idempotent. Each one is copied from the upstream migration named beside it, so the database ends up as upstream expects.
--
-- scripts/add-outreach-email-attempts.ts (src/lib/schema.ts declares outreach_emails.attempts; the snapshot lacks it, and the
-- demo seed and campaign sends fail with: column "attempts" of relation "outreach_emails" does not exist)
ALTER TABLE outreach_emails ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 1;

-- The platform operator organization, created at boot so it can never be a customer's. Upstream treats the organization flagged
-- metadata.initial = true as "the team that runs this instance" (src/lib/auth/context.ts isPlatformOperator: it alone may see
-- system job logs that cover every organization's LinkedIn accounts). With none flagged it falls back to the OLDEST organization,
-- which on a SmartVideo deployment would be the first customer to open the app. The people listed in SMARTAGENTSDR_OPERATOR_EMAILS
-- are added to it as owners when they sign in (host/overlay/src/lib/auth/clerkSso.ts); nobody else ever is.
INSERT INTO organizations (name, slug, metadata)
SELECT 'SmartVideo operator', 'smartvideo-operator', '{"initial":true}'
WHERE NOT EXISTS (SELECT 1 FROM organizations WHERE metadata::jsonb ->> 'initial' = 'true');

-- A meeting a person took off its lead stays off (host/apply.mjs patches the meetings code to write 'unlinked'): upstream's check must allow it.
ALTER TABLE calendar_events DROP CONSTRAINT IF EXISTS calendar_events_review_state_chk;
ALTER TABLE calendar_events ADD CONSTRAINT calendar_events_review_state_chk CHECK (review_state IN ('none', 'pending', 'ignored', 'added', 'unlinked'));
