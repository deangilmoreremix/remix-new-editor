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

## Paid modes and the bulk path (added 2026-12-26)
Postmill's Bulk Create now reaches the existing renderer through the bridge (patch 0002) for all three modes. Same code in both repositories except the per-repo engine (`postmillHostEngine.ts` + `postmillDurableBridge.ts` in remix, `postmillBatchBridge.ts` in OpenHiggsBolt) and the `@ohb/` vs `@/` import prefix of `bulkGenerationBinding.ts` and `bridge/src/hostAdapters.ts`.
| Piece | File (`personalization/` folder) | What it does |
|---|---|---|
| Paid generation | `bulkGeneration.ts` | `validateApproved` (model exists, takes a prompt, aspect supported, target field fits the asset type, `{field}` rules: Hybrid forbids them, Full needs one), `estimateBulkGeneration`, `generateForBatch` / `createBulkGenerate` (the runner's `generate` hook): sequential ledger run, only rows that lack the target value are generated, Full dedupes identical prompts, the returned URL must pass `isSafeMediaUrl`, a failure stops the batch before anything renders, cancel is honoured between calls, finished assets are cached by request fingerprint (`createStorageGenerationCache` keeps that across a reload: fingerprint to URL only, 24 h, 500 entries). Free throws if it is ever called. |
| Approval | `bulkGenerationApproval.ts`, `BulkGenerationApprovalPanel.tsx` | The person approves the request (model, prompt, target, unit price) and the limits (max jobs, max USD) in SmartVideo, in memory only. The unit price is typed by the person because the model catalog has no prices; an unknown price blocks approval. Spend is therefore an estimate (calls x stated price), not a bill. |
| MuAPI binding | `bulkGenerationBinding.ts` | Exact-id model catalog and `createMuapiProvider` (refuses without the customer's saved key; makes a call only when the ledger invokes it). |
| Spend authorization | `services/postmill/bridge/src/spendPolicy.ts`, `netlify/functions/postmill-bridge-token.js` (remix), `src/lib/postmill/bridgeToken.ts` (OHB) | The token carries scope `generate` and a `spend` claim only when the operator set `POSTMILL_BRIDGE_PAID_GENERATION=1` with `POSTMILL_BRIDGE_MAX_JOBS` and `POSTMILL_BRIDGE_MAX_SPEND_USD`; the request is clamped to those ceilings. The ceilings are per batch: there is NO per-account running total (needs a server-side spend record). The page shows the paid UI only with `VITE_POSTMILL_BRIDGE_PAID_GENERATION=1` (remix) / `NEXT_PUBLIC_POSTMILL_BRIDGE_PAID_GENERATION=1` (OHB). Default: off, Free only. |
| Runner | `services/postmill/bridge/src/runner.ts` | A paid start without a verified spend claim is refused (`spend-not-authorized`), without a hook `generation-unavailable`, a failed generation `generation-failed`; each ends as a finished empty batch so the dialog does not hang. The ledger usage reaches the batch record and the usage report. |
| Discovery rows | `bulkDiscoveryRows.ts`, link in `BulkDiscoveryPanel.tsx` | "Download rows for Bulk Create (CSV)": headers are exactly the video field names, one value per cell, so Bulk Create's mapping is the identity. The older "plans" CSV is a report whose headers mis-map (a list of photos in one cell, a palette in one cell). |
| Dialog | patches `0030`/`0031` | Show the approved limits and warn when a Full batch has more rows than approved requests. Display only. |

Counts stay separate: a project is an editable input, a completed MP4 is a file saved in the batch store (`countBatch`), and the usage report counts paid requests apart from both.

### Real-browser run of these paths
`tools/postmill-render-harness/paid-run.mjs` (both repos) drives the real host bridge, the real generation hook, the real renderer and the real IndexedDB store in headless Chromium and checks the MP4s with ffprobe and a full `ffmpeg` decode. Stand-ins, all local: the Postmill window is an iframe driven with real envelopes (not the Postmill dialog), the token endpoint, the provider (returns a local picture, NOT a MuAPI model), the upload sink. Counts are in `docs/postmill/evidence/paid-modes/paid-report.json` (per repo). MP4s are not committed.

## Not done
- The Bulk Create bridge (patch 0002) and the host engines import `bulkVideoFactory` and `bulkRenderQueue`; the original 2026-12-16 note that no UI used them is superseded.
- Hybrid and Full were never run against a real provider or the real Postmill dialog; no live MuAPI call has been made. Paid modes are off by default behind the flags above.
- There is no price table: spend is the person's stated unit price x calls. The server limits are per batch, not per account.
- The 100-project and 100-video runs, batch recovery, Hybrid reuse and Full AI approval against a real provider are not run (PM-18, PM-19, PM-20, PM-26 `not-started`).
- Free mode's "zero paid calls" is enforced in code and was counted as 0 in the 10-row harness run only; no network-level proof for the whole feature.
- Discovery rows exist (see above) but nothing was run from a live discovery to a rendered batch; the CSV round trip is unit-tested only.
- Alignment/font parity between preview and export is unproven beyond the contact-sheet inspection (`PM-SV-render-alignment`).
