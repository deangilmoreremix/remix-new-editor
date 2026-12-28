-- Per-account spend ledger and agent paid-generation queue for the shared SmartVideo database, `postmill` schema (DDL only, no data statements).
-- WHY: paid generation was capped per batch / per authorization only. services/postmill/host-core/src/spendLedger.ts keeps a running total per
--   customer per UTC day and month (caps from POSTMILL_SPEND_DAILY_CAP_USD / POSTMILL_SPEND_MONTHLY_CAP_USD) and the agent-tools slice
--   (host-core/src/agentSpend.ts) needs somewhere to put the spend proposals an agent makes and the paid jobs the customer's browser runs.
-- Tables (4), all keyed by the host customer id (Clerk user id, text) - NOT a Postmill User id, so there are NO foreign keys into Postmill tables:
--   spend_ledger_period   one row per (customer, 'day'|'month', period key): reserved_usd against cap_usd, `version` for compare-and-swap.
--                         CHECK reserved_usd <= cap_usd is the database backstop under the application's own cap check.
--   spend_ledger_entry    one row per reservation (unique (user_id, ref)): makes a retry idempotent and a release exactly-once.
--   agent_spend_request   the plan an agent proposed (request, summary, quote) and, once the customer approves it on the SmartVideo screen, the
--                         host-signed single-use authorization. Unique (user_id, plan_hash).
--   agent_generation_job  the queued paid job; auth_hash is UNIQUE so one authorization can start exactly one job.
-- Access model (admin steps, NOT in this file because the guard forbids GRANT/REVOKE; see docs/postmill/DEPLOYMENT_CONFIGURATION.md):
--   * the host (service-role PostgREST on schema postmill, which an administrator must expose) reads and writes all four tables;
--   * the Postmill backend (postmill_runtime) needs INSERT/UPDATE on agent_spend_request and agent_generation_job and SELECT on both; it must have NO
--     write access to spend_ledger_*: REVOKE INSERT, UPDATE, DELETE ON postmill.spend_ledger_period, postmill.spend_ledger_entry FROM postmill_runtime
--     (the default privileges give it DML on every new table; verify/0005_preflight.sql checks this AFTER the revoke).
-- Failure mode: one transaction. Any error rolls back every statement. Re-running after success fails at the first statement
--   (relation "spend_ledger_period" already exists) and changes nothing.
-- Review with: node services/postmill/db/cli.mjs sql services/postmill/db/migrations/0005_postmill_spend_ledger.sql
BEGIN;
SET LOCAL search_path = postmill, extensions;

CREATE TABLE postmill.spend_ledger_period (
    user_id text NOT NULL,
    period_kind text NOT NULL,
    period_key text NOT NULL,
    reserved_usd numeric(12,2) NOT NULL DEFAULT 0,
    cap_usd numeric(12,2) NOT NULL,
    version integer NOT NULL DEFAULT 0,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT spend_ledger_period_pkey PRIMARY KEY (user_id, period_kind, period_key),
    CONSTRAINT spend_ledger_period_kind_check CHECK (period_kind IN ('day', 'month')),
    CONSTRAINT spend_ledger_period_reserved_check CHECK (reserved_usd >= 0),
    CONSTRAINT spend_ledger_period_cap_check CHECK (cap_usd >= 0 AND reserved_usd <= cap_usd),
    CONSTRAINT spend_ledger_period_user_check CHECK (length(user_id) BETWEEN 1 AND 200)
);

CREATE TABLE postmill.spend_ledger_entry (
    user_id text NOT NULL,
    ref text NOT NULL,
    source text NOT NULL,
    amount_usd numeric(12,2) NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    released_at timestamp with time zone,
    CONSTRAINT spend_ledger_entry_pkey PRIMARY KEY (user_id, ref),
    CONSTRAINT spend_ledger_entry_amount_check CHECK (amount_usd > 0),
    CONSTRAINT spend_ledger_entry_source_check CHECK (source IN ('approval', 'bridge', 'agent'))
);
CREATE INDEX spend_ledger_entry_created_idx ON postmill.spend_ledger_entry (user_id, created_at);

CREATE TABLE postmill.agent_spend_request (
    user_id text NOT NULL,
    plan_hash text NOT NULL,
    request jsonb NOT NULL,
    summary text NOT NULL,
    quoted_usd numeric(12,4) NOT NULL,
    status text NOT NULL DEFAULT 'pending',
    "authorization" jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT agent_spend_request_pkey PRIMARY KEY (user_id, plan_hash),
    CONSTRAINT agent_spend_request_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'consumed')),
    CONSTRAINT agent_spend_request_quote_check CHECK (quoted_usd >= 0),
    CONSTRAINT agent_spend_request_hash_check CHECK (plan_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT agent_spend_request_authorization_check CHECK (status NOT IN ('approved', 'consumed') OR "authorization" IS NOT NULL)
);
CREATE INDEX agent_spend_request_open_idx ON postmill.agent_spend_request (user_id, status, expires_at);

CREATE TABLE postmill.agent_generation_job (
    job_id text NOT NULL,
    user_id text NOT NULL,
    plan_hash text NOT NULL,
    auth_hash text NOT NULL,
    request jsonb NOT NULL,
    "authorization" jsonb NOT NULL,
    status text NOT NULL DEFAULT 'queued',
    output_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
    error text,
    estimated_usd numeric(12,4) NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT agent_generation_job_pkey PRIMARY KEY (job_id),
    CONSTRAINT agent_generation_job_auth_hash_key UNIQUE (auth_hash),
    CONSTRAINT agent_generation_job_status_check CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
    CONSTRAINT agent_generation_job_estimate_check CHECK (estimated_usd >= 0)
);
CREATE INDEX agent_generation_job_open_idx ON postmill.agent_generation_job (user_id, status, updated_at);

COMMIT;
