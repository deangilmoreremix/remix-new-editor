# Migration 0003 applied to the production Supabase project

**Applied 2026-12-22 (UTC), with the owner's explicit approval, as one migration named `postmill_v2_delta_0003` on the existing project `bzxohkrxcwodllketcpz`, schema `postmill`, as `postmill_migrator`.**
File: `services/postmill/db/migrations/0003_postmill_v2_delta.sql`, sha256 prefix `97ba2b529de5a7c0`. No other schema, role, grant or extension was touched. No data statements ran.

## Before (read only)
- Postgres 17.6. 100 tables in `postmill`, exact row count 0 in every table, `CalendarShareScope` absent (0003 not applied).
- Pre-flight (`services/postmill/db/verify/0003_preflight.sql`, schema-qualified): every offender count 0, default-privilege rows 2.

## After (read only)
| Check | Expected (rehearsal) | Production |
|---|---|---|
| Tables in `postmill` | 115 | 115 |
| Indexes | 492 | 492 |
| Constraints | 277 | 277 |
| Enums | 9 | 9 |
| `CreationMethod` labels | ends with `IMPORT` | `UNKNOWN,WEB,MCP,API,AUTOPOST,CLI,IMPORT` |
| Owner of new tables | `postmill_migrator` | `postmill_migrator` |
| `postmill_runtime` SELECT/INSERT/UPDATE/DELETE | all 115 | 115/115 (new tables 15/15) |
| `postmill_runtime` TRUNCATE/REFERENCES/TRIGGER, CREATE in schema | none | 0, false |
| Rows in any `postmill` table | 0 | 0 |
| Tables in `public` (SmartVideo's own) | unchanged | 535, not touched |

## Not verified
- The v2.0.0 Prisma client was not run against production. It was run against the rehearsed schema only.
- No Postmill service is deployed; nothing connected to the new objects.
- Rollback (`0003_rollback_while_empty.sql`) was not needed and has not been run. It is valid only while the new tables are empty.
