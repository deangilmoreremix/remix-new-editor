-- Index for the agent reservation sweep (Slice I) on the shared SmartVideo database, `postmill` schema (DDL only, no data statements).
-- WHY: reservations an AI agent's paid job made but never used (queued and never claimed, approved and never turned into a job) are given back by a
--   release-on-read sweep that runs when the customer opens SmartSocial, approves or lists agent spend, or asks for a paid bridge token
--   (services/postmill/host-core/src/agentReservations.ts). No timer and no scheduled function: the service can sleep. The sweep reads, per customer,
--   the reservations tagged source 'agent' that are not released yet. Without an index that read walks every ledger row of the customer; this
--   partial index holds ONLY the open agent reservations, so it stays tiny (a released row leaves it) and the read is an index scan.
-- Nothing else changes: no new table or column (spend_ledger_entry.source already allows 'agent', released_at already exists), no constraint,
--   no data, no privilege. The code does not need this index to be correct, only to be cheap; it can be applied any time after 0005.
-- Failure mode: one transaction. Re-running after success fails (relation "spend_ledger_entry_agent_open_idx" already exists) and changes nothing.
-- Review with: node services/postmill/db/cli.mjs sql services/postmill/db/migrations/0006_postmill_agent_reservation_sweep.sql
BEGIN;
SET LOCAL search_path = postmill, extensions;

CREATE INDEX spend_ledger_entry_agent_open_idx ON postmill.spend_ledger_entry (user_id, created_at) WHERE released_at IS NULL AND source = 'agent';

COMMIT;
