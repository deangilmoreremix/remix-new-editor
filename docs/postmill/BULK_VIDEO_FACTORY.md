# Bulk Video Factory (SmartVideo adapter for Bulk Create rows)

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

## What exists
| Module | remix-new-editor | OpenHiggsBolt | Introduced by |
|---|---|---|---|
| Row mapping, validation, project building, generation planning | `src/features/personalization/shared/personalization/bulkVideoFactory.ts` | `src/shared/personalization/bulkVideoFactory.ts` | remix `4f222fa9`, OHB `c279e85d` |
| Sequential render queue | `.../bulkRenderQueue.ts` | `.../bulkRenderQueue.ts` | remix `696a7924`, OHB `74647140` |
| Tests | `__tests__/bulkVideoFactory.test.ts`, `bulkVideoSuggestions.test.tsx`, `bulkRenderQueue.test.ts` | `__tests__/bulkVideoFactory.test.ts`, `bulkRenderQueue.test.ts` | |
| Real-renderer harness | `tools/postmill-render-harness/` (remix only) | none | remix `8232df8d` |

## Behaviour (read from code)
- **Mapping:** `inferFieldMap` guesses a target for each CSV header; `resolveRow` validates each row (formula-injection neutralization via `neutralizeFormula`, hex colour check, `isSafeMediaUrl` for media URLs) and records issues per column.
- **Projects:** `buildFactoryProjects(masterId, master, rows, map)` clones an immutable master `PreviewInputProps` per row via `applyRowToMaster`, flags invalid rows and duplicates (`fingerprint`), and returns counts `{rows, ready, invalid, duplicates}`. A project is an editable input, not a video.
- **Render queue:** `createBulkRenderQueue` renders one item at a time through `exportPersonalizedVideo`, waits out the renderer's `busy` answer (bounded retries), supports cancel and retrying only failures, and reports `done` MP4 counts separately from projects. A snapshot survives reload but blobs do not, so rendered items go back to `queued`. It never falls back to a cloud or paid renderer.
- **Generation modes:** `planGeneration` + `createGenerationLedger`. Free = zero requests and the ledger throws if called. Hybrid = one shared request, fingerprinted once. Full = one per row. Paid modes need an explicit approval with `maxJobs` and `maxSpendUsd`; cost is `null` (unknown) unless a unit price is supplied, and an unknown price blocks approval. Failed calls are not re-sent.

## Verification actually performed
| What | Result |
|---|---|
| Unit tests (queue, factory, Openverse media) | remix and OHB: with the Openverse proxy and handoff tests, 5 files, **43 tests passing in each repo** on 2026-12-16 |
| Real browser render, remix, 16:9, 10 businesses (product-showcase layout) | `docs/postmill/evidence/render-remix/remix-16x9-report.json`: 10 projects, 10 videos rendered, 0 failed, 0 queued, `paidGenerationRequests: 0`, 10 distinct SHA-256 values; H.264 1920x1080 30 fps + AAC, about 5 s each. MP4 files themselves are **not committed**. Contact sheets were inspected for overlap; 9:16 and 1:1 were not re-inspected |
| Real render, OHB | **not run** (no harness; `PM-SV-ohb-claimRenderSlot` notes OHB lacked `claimRenderSlot` until commit `b7313333`) |

## Not done
- No UI uses `bulkVideoFactory` or `bulkRenderQueue`: nothing in `src` imports them outside tests (checked by search in remix).
- The 100-project and 100-video runs, batch recovery, Hybrid reuse and Full AI approval against a real provider are not run (PM-18, PM-19, PM-20, PM-26 `not-started`).
- Free mode's "zero paid calls" is enforced in code and was counted as 0 in the 10-row harness run only; no network-level proof for the whole feature.
- Business discovery integration (importing saved discovered businesses as rows) is not built (PM-28).
- Alignment/font parity between preview and export is unproven beyond the contact-sheet inspection (`PM-SV-render-alignment`).
