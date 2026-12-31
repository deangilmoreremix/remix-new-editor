# Migration 0004 applied to the SmartVideo Supabase project

Applied once, with the owner's explicit go-ahead ("Apply 0004 now"), to the existing project `bzxohkrxcwodllketcpz` (the same project as 0001 to 0003; no new database or subscription). Recorded as Supabase migration `postmill_mastra_tables_0004`.

How: the SQL statements of `services/postmill/db/migrations/0004_postmill_mastra_tables.sql` (sha256 prefix `1b1a15b9b8b23238`) were submitted as ONE migration, so one transaction, run as `postmill_migrator` with `search_path = postmill, extensions`. The file's own comments and its BEGIN/COMMIT were left out and the role switch added around it (the same way 0003 was applied); no statement was added or changed. The shell apply script was not used (no network database path from the sandbox).

## Checks before
- 0004 not already applied: 0. Old Mastra tables present: 6. 0003 present: 1. New scorer columns present: 0. Rows in the old Mastra tables: 0. Default privileges migrator to runtime: 2 rows. Migrator can CREATE in postmill: true.
- ONE EXPECTATION DID NOT HOLD, and the apply script would have refused on it: "runtime can CREATE in postmill or public" was expected false and was **true**. The cause is the existing ACL of schema `public`: `{postgres=UC/postgres, =UC/postgres, anon=U, service_role=U, authenticated=U}`, where `=UC` means every role (PUBLIC) holds USAGE and CREATE on `public`. The runtime role has NO CREATE on `postmill` (false). The condition was there before 0004, 0004 neither creates nor changes it, and 0004 only creates objects inside `postmill`, so the migration was applied. Details and consequence below.
- Fingerprint taken before and after (read-only): `public` relations (1978, md5 `db3b787f0c0e3ba0352120e7c6571b3e`), all other foreign schemas (657, md5 `0c6d0e841c2fae71dbeeb54f5e1daaec`), `public` functions (381, md5 `05504d5ec064b9c11eaf5b340d2833c6`).

## Checks after
- Tables in `postmill`: 115 to **153**. Indexes: 492 to **588**. Constraints: 277 to **315**. Enums unchanged at 9.
- The 38 new tables match the file column for column (md5 of table:ordered-columns `abe089e761a5f6103e4a6b9fb0139d7a`, computed from the file and from the catalog). The 58 new index names (md5 `b912e11ee79f67727103a32abeeeebb0`) and the 38 new constraint names (md5 `d79a070140f244e0653521d6e74173ea`) match the file. The six new `mastra_scorers` columns exist.
- Every `postmill` object is owned by `postmill_migrator`. `postmill_runtime` has SELECT, INSERT, UPDATE and DELETE on 153 of 153 tables, no TRUNCATE, REFERENCES or TRIGGER on any, and no CREATE in `postmill`. Sample ACL of a new table: `{postmill_migrator=arwdDxtm/postmill_migrator, postmill_runtime=arwd/postmill_migrator}`.
- Rows in all `postmill` tables: 0. The `public` and foreign-schema fingerprints are identical to before.

## Still not done
- The backend has NOT been deployed and `SMARTVIDEO_MASTRA_SCHEMA=postmill` is NOT set anywhere. Agent memory only works in production once the backend runs with that switch.
- Not run against a live agent, Clerk, or the Supabase pooler. No rollback was needed; the rollback script is still valid while the tables are empty.

## Finding: PUBLIC can CREATE in `public` (pre-existing, not changed)
Because `public` grants CREATE to every role, the DML-only runtime role CAN create tables in SmartVideo's `public` schema. So in production the upstream lazy init would not have failed with "permission denied" as it did in the local test: it would have silently created about 45 `mastra_*` tables in `public`. The 0013 switch (schema `postmill`, init disabled) is what prevents that, so the switch must be set on every deployment of the shared backend. Revoking CREATE from PUBLIC on `public` (`REVOKE CREATE ON SCHEMA public FROM PUBLIC`) would remove the exposure, but it changes an existing SmartVideo schema, so it was NOT done and is the owner's decision.
