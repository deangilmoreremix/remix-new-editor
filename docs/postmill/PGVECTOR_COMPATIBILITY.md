# pgvector compatibility: Postmill in the `postmill` schema, pgvector in `extensions`

Status: **fixed by a carried patch and a reviewed migration, proven on a local throwaway Postgres. Not applied to the real Supabase project.**
Evidence: `docs/postmill/evidence/pgvector.txt` (command output). Local pgvector there is **0.6.0** (Ubuntu package); the real project reports **0.8.0**, so
the 0.8.0 build itself was not exercised (see "Unresolved").

## The problem

`DATABASE_URL=...?schema=postmill` makes Prisma 6.5.0 run `SET search_path TO "postmill"` on the connection (role- and URL-level `search_path` are overridden).
Supabase keeps pgvector in the `extensions` schema, so inside Postmill's connection the type `vector`, the `<=>` operator and the operator class
`vector_cosine_ops` do not resolve:

```
ERROR: type "vector" does not exist                                         (42704, "$1::vector" and "vector(1536)")
ERROR: operator class "vector_cosine_ops" does not exist for access method "ivfflat"
```

The extension is not moved, reinstalled or re-created (it would affect existing SmartVideo objects). Upstream also tried to run `CREATE EXTENSION` and
`CREATE TABLE` from the runtime role at runtime, which the restricted `postmill_runtime` role must never be allowed to do.

## Every upstream reference (pinned commit 21505377, grep of `vendor/postmill`)

| File | What | Handling |
|---|---|---|
| `libraries/nestjs-libraries/src/database/prisma/ai-rag/ai-rag.repository.ts` `ensurePgvectorTable` | `CREATE EXTENSION IF NOT EXISTS vector`, `CREATE TABLE IF NOT EXISTS "AIContentEmbedding" (... vector(N))`, two `CREATE INDEX`, one `USING hnsw (embedding vector_cosine_ops)` | **Patched**: now only checks that the table exists with the configured dimension (`pg_attribute`, `to_regclass`); issues no DDL. Throws if missing or mismatched so `RagService._ensureSideTable` falls back to text search exactly as before |
| same file, `replaceSourceChunks` | `INSERT ... VALUES ($1,$2,$3::vector) ON CONFLICT ... SET "embedding" = $3::vector` | **Patched**: `$3::extensions.vector` |
| same file, `vectorSearch` | `(1 - (e.embedding <=> $1::vector))`, `ORDER BY e.embedding <=> $1::vector` | **Patched**: `OPERATOR(extensions.<=>)` and `$1::extensions.vector` |
| `libraries/nestjs-libraries/src/ai/governance/rag.service.ts` | calls `ensurePgvectorTable`, `vectorSearch`; catches failure and sets `pgvectorAvailable: false` | Unchanged (no SQL of its own) |
| `libraries/nestjs-libraries/src/ai/rag/pgvector.adapter.ts` | thin wrapper over the repository | Unchanged |
| `libraries/nestjs-libraries/src/ai/rag/remote-pgvector.adapter.ts` | `CREATE EXTENSION`, `CREATE TABLE`, `vector(N)`, `<=>`, `::vector` against an **external** Postgres URL the user configures (own `pg` pool, own search_path) | **Not patched, out of scope**: it never uses Postmill's database. Do not point it at the shared Supabase database |
| `schema.prisma` | `AIContentEmbedding` is deliberately not a Prisma model (comment says so) | So the reviewed baseline `0001` does not contain it; it is created by migration `0002` |
| `*.spec.ts` | assert the SQL text | `ai-rag.repository.spec.ts` updated in the same patch; other specs mock the repository |

## What ships

- `services/postmill/patches/0002-postmill-pgvector-qualified.patch` (applied by `services/postmill/apply-patches.sh` to a copy of `vendor/postmill`; `vendor/postmill` stays byte-identical to upstream).
- `services/postmill/db/migrations/0002_postmill_pgvector.sql`: `postmill."AIContentEmbedding"` with `embedding extensions.vector(1536)`, a btree index on `organizationId`, an HNSW index
  `USING hnsw ("embedding" extensions.vector_cosine_ops) WITH (m = 16, ef_construction = 200)`, FK to `"AIContentIndex"(id) ON DELETE CASCADE`. 1536 is upstream's default embedding
  dimension. A different configured dimension makes the runtime check fail (and fall back to text search) until a new reviewed migration exists.
- `services/postmill/db/apply-pgvector.sh`: dry run by default, applies only with the file's sha256 prefix, refuses if the baseline is missing, if `extensions.vector` does not exist (it never installs pgvector), or if the table already exists.
- Runtime role needs exactly: `USAGE` on schema `extensions` (already in `admin/00_prepare_postmill.sql`) plus the DML default privileges on `postmill` tables. No `CREATE`, no ownership.

## What was verified (local, real Prisma 6.5.0 client, `?schema=postmill`, role `postmill_runtime`)

- The unpatched statements fail with the exact errors above.
- Patched repository code (the TypeScript file itself, transpiled and run against the real client): `ensurePgvectorTable(1536)` passes with no DDL; `(1024)` and a missing table throw (fallback path); `replaceSourceChunks` inserts embeddings with parameterized `$3::extensions.vector`;
  `vectorSearch` with `OPERATOR(extensions.<=>)` returns the nearest chunk first with score 1.0 and stays organization-scoped; re-indexing cascades old embeddings away; deleting the organization cascades everything.
- `EXPLAIN` (seqscan disabled) uses `idx_ai_content_embedding_hnsw` for the qualified operator.
- ivfflat with `extensions.vector_cosine_ops` builds and serves a similarity query; the same index with an unqualified opclass fails under Prisma's search_path.
- `postmill_runtime` cannot create or alter extensions, create tables or indexes anywhere, drop the side table, or read `public`.
- Vitest: patched `ai-rag.repository.spec.ts` 21 passed.
- Guard: `0002` passes the guard; a guard test asserts the patch adds no unqualified `::vector`, `<=>`, `vector_cosine_ops`, nor any `CREATE EXTENSION/TABLE/INDEX`.

Known Prisma limitation (not a blocker, upstream already conforms): raw queries cannot **return** a `vector` column (`Failed to deserialize column of type 'vector'`). Upstream selects only text, ids and the computed score.

## Fallback status

Until `0002` and the patch are both applied on the real project, vector search stays **incomplete** and Postmill's AI memory uses the built-in text-search fallback.
After both are applied the fallback remains in place for any failure of the check.

## Unresolved

- pgvector **0.8.0** (production) was not available locally; HNSW/ivfflat/`<=>` semantics used here exist since 0.5.0 and are unchanged in 0.8.0, but this is reasoning, not a test.
- The real project's `extensions` schema ACL was not re-inspected in this pass; the admin step grants `USAGE` to both roles, and the verification SQL (`db/verify/postmill_objects.sql`) checks it after the install.
- Embedding dimension is fixed at 1536 by the migration.
- HNSW build time/memory on a large production table was not measured (the table starts empty).
