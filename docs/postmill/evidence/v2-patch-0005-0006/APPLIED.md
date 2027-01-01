# Migrations 0005 and 0006 applied to the SmartVideo Supabase project

Applied once, on 2026-12-28, with the owner's explicit go-ahead ("Apply to live now"), to the existing project `bzxohkrxcwodllketcpz` (the same project as 0001 to 0004; no new database, branch or subscription). They were **not rehearsed on a branch** (the owner chose to apply directly).

How: the SQL of `services/postmill/db/migrations/0005_postmill_spend_ledger.sql` (sha256 prefix `893578de63873496`) and `0006_postmill_agent_reservation_sweep.sql` (`7c5f18d7c7ea2be7`) was submitted as Supabase migrations `postmill_spend_ledger_0005` and `postmill_agent_reservation_sweep_0006`, each one transaction, run as `postmill_migrator` with `search_path = postmill, extensions` (the file's own BEGIN/COMMIT replaced by the tool's transaction, the same method as 0004). Nothing was written to any schema other than `postmill`.

## Checks before (read-only)
- 0005 tables present: 0. 0004 present: 1. Default privileges migrator to runtime: 2 rows. Migrator can CREATE in `postmill`: true. Same-named tables in `public`: 0. Tables in `postmill`: 153.
- Known and unchanged: `postmill_runtime` can CREATE in `public` (the pre-existing ACL of `public`, see `evidence/v2-patch-0013/db-0004/APPLIED.md`). The owner chose to leave `public` as it is and asked that the Postmill schema be labelled because the database is shared with other studios.
- Fingerprint of everything outside `postmill` taken before and after: foreign schema ACLs md5 `3d0410ada3ff47495eeebd2488b7c216`, foreign relations 2854 (md5 `1e6e783312400949c34316ec3f12e652`), foreign functions md5 `a6291c7ab36b5eef44016dd4607c442c`, policies 1454.

## Checks after (read-only)
- Tables in `postmill`: 153 to **157** (the four new ones). All owned by `postmill_migrator`. Rows in the four new tables: 0. The partial index `spend_ledger_entry_agent_open_idx` exists.
- All four fingerprint values above are **identical** to before, so nothing outside `postmill` changed.
- `anon` and `authenticated` have no privilege in `postmill`.

## Also done (owner-approved scope: migrations 0005, 0006 and the label)
- Labels: `COMMENT ON SCHEMA postmill` and on the four new tables say these belong to SmartSocial, name the owner and runtime roles and warn that the database is shared with other studios (Supabase migration `postmill_schema_labels`).
- Tightening only, on the new tables (admin step 6, revoke half): `postmill_runtime` has no INSERT, UPDATE or DELETE on `spend_ledger_period` and `spend_ledger_entry` (it keeps SELECT), and no DELETE on `agent_spend_request` and `agent_generation_job` (it keeps INSERT, UPDATE, SELECT). The first attempt, run as the platform admin, did not take effect because the grants were made by `postmill_migrator`; it was repeated as that role (`postmill_ledger_runtime_read_only_as_owner`, `postmill_agent_tables_runtime_no_delete`).

## Correction to the earlier plan
`public.postmill_approvals` was **already applied** on 2026-12-16 (Supabase migration `postmill_approvals`, version `20261216142948`): same columns as `supabase/migrations/20261216120000_postmill_approvals.sql`, RLS on, 0 rows, access for `service_role` only. `MIGRATION_PLAN.md` said there was no record of it; that was wrong and is corrected.

## Still not done
- Admin step 6, grant half: `GRANT USAGE ON SCHEMA postmill TO service_role` and `GRANT SELECT, INSERT, UPDATE` on the four tables to `service_role`, and adding `postmill` to the PostgREST exposed schemas (Supabase dashboard, Settings, Data API). Until then the host's ledger cannot read or write these tables and paid generation fails closed, which is safe. Paid generation stays off.
- Roles have no passwords; the service is not deployed; `SMARTVIDEO_MASTRA_SCHEMA=postmill` is not set anywhere.
- No rollback script was written. With the tables empty: `DROP TABLE postmill.agent_generation_job, postmill.agent_spend_request, postmill.spend_ledger_entry, postmill.spend_ledger_period;` as `postmill_migrator`.
