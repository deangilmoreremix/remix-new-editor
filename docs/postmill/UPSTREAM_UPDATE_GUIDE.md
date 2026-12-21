# Upstream update guide

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

Postmill is vendored, not forked: `vendor/postmill` must stay byte-identical to a pinned upstream commit minus `.github/`.

## Procedure
1. Pick the new upstream commit. Read its `CHANGELOG.md` and the diff of `libraries/nestjs-libraries/src/database/prisma/schema.prisma` and its migrations first: schema changes decide whether the baseline must be regenerated.
2. In **both** repositories, replace `vendor/postmill` with a clean checkout of that commit (excluding `.github/`). Do not hand-edit snapshot files.
3. Update the SHA in `vendor/postmill/SMARTVIDEO_PROVENANCE.md` and `docs/postmill/UPSTREAM_MANIFEST.md` and `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`. The verifier fails if the provenance file does not name the SHA in `feature-inventory.json`.
4. Regenerate the inventory: `node scripts/postmill-inventory.mjs` (writes `docs/postmill/feature-inventory.json`). New or removed upstream entries then show up as tracker changes; review `tracker.overrides.json` rules for patterns that no longer match.
5. Re-apply patches to a copy: `services/postmill/apply-patches.sh <copy>`. If `0001-smartvideo-publish-gate.patch` no longer applies, fix it on the copy and regenerate the patch; then re-check the gate (provider registration with an empty allow-list, Inngest function list without `post-publish-*`, `autopost-process`, `missing-post-finder`). Look for **new** publish paths (new workflows, SDK, MCP, agent tools).
6. Diff upstream Prisma migrations against `services/postmill/db/migrations/0001_postmill_baseline.sql`. A new migration must be added as a new reviewed SQL file and pass `db/guard.mjs`; **never** run upstream's `migrate-deploy-safe`, `db push` or `pm2-run` against the shared database.
7. Re-run tests (`TEST_REPORT.md` commands), the verifier with `--parity`, and the broker login test against the new build. Note any upstream change to OIDC, Next or Node versions (upstream requires Node >=24 <25).
8. Record what changed and what was and was not re-verified in `IMPLEMENTATION_TRACKER.md`'s evidence; downgrade any status whose evidence no longer applies.

For the move from the pinned commit to upstream v2.0.0 see `UPSTREAM_V2_DELTA.md` (feature delta, database delta, per-patch carry-forward results, conflicts with our constraints) and `evidence/upstream-v2-delta/`.

## Licence reminder
Each update is a new distribution of AGPL-3.0 code; keep `LICENSE` in the snapshot and the licence basis statement in `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`.
