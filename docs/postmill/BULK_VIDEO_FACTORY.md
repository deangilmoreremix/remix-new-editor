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

## Scale-100 run: 100 projects from 100 saved profiles, 10 approved renders (added 2026-12-27)
`tools/postmill-render-harness/scale-run.mjs` (page `scale-host.html` / `scale-host-main.ts` / `scale-fixtures.ts`), headless Chromium from `chromium.launch()` with no options (Chrome for Testing 158.0.8127.88), each repo's own host engine (`postmillHostEngine.ts` in remix-new-editor, `postmillBatchBridge.ts` in OpenHiggsBolt), the app's own IndexedDB batch store (default database) and the real `exportPersonalizedVideo`. Reports and contact sheets (no videos): `docs/postmill/evidence/scale-100/` (`scale-report.json`, `paid-subset-S1-S2-S6-report.json`, three `contact-sheet-*.png`).
| What | Count / result (same in both repositories unless stated) |
|---|---|
| Saved profiles | **100 FIXTURES** (invented businesses on `.example` hosts, generated logo/product pictures), saved with the app's `createClient`/`snapshotProfile` path, read back with `loadClients`, planned by `summarizeBusinessPlan`, flattened by `discoveryToRows`: 100 clients, 100 rows, 0 plan problems |
| Editable projects | **100** stored in the batch store (batch `batch_scale_100_01` in remix-new-editor; a generated batch id in OpenHiggsBolt): 100 rows, 100 projects, 100 items, 100 ready, 0 invalid, 0 duplicates; every project rebuilt from its stored row and the master, JSON round trip unchanged, equal to its row, 100 distinct ids and names. The batch was cancelled 0.3 to 0.5 s after it started, so the projects exist with **0 MP4**. |
| Opened and edited | 2 stored projects had their text edited and were rendered for real (2 playable MP4, edited text visible in `contact-sheet-edited-projects.png`). This is the project data through the renderer, **not** the editor UI. |
| Approved set | 10 of the 100 (rows 1, 12, 23, ... 100) rendered one at a time by the sequential coordinator (`retry-row`, about 7.2 to 8.8 s each, about 80 s total). Store: **10 done / 90 cancelled / 100 projects**. |
| Completed MP4 files | **10** (separate from the 100 projects). ffprobe: h264 1920x1080 + aac, 5.013333 s each; full `ffmpeg -xerror` decode clean for all 10; 10 distinct SHA-256, equal to the hashes IndexedDB recorded; 19.0 MB in total |
| Frame inspection | 3 frames per MP4 (1.2 s, 2.8 s, 4.6 s) on two contact sheets, all 10 looked at: logo top left, headline and offer in the left half, product tile on the right in the business's primary colour with its accent, end card with logo, name, phone, site and a CTA pill in the accent colour; text and the CTA matched the row; no overlap or clipping seen. The business name appears only on the end card (layout design). No alignment defect was reproduced, so none was changed. Looking at pictures is a person-style check, not a pixel test. |
| Free-mode paid calls | **0**. Counted at the network level over the whole run (about 543 requests, a request counts if it leaves localhost for a paid host or hits `/paid/provider` or `/api/`) and by the stand-in provider's own log. The only external host contacted was `www.remotion.pro` (the renderer's usage ping, blocked by the sandbox proxy). |
| Hybrid / cancel / retry (existing `paid-run.mjs --only S1,S2,S6`) | S1 Free with the paid hook installed: 4 rows, 4 MP4, **0 provider requests**. S2 Hybrid: 3 rows, **1** request reused by all 3 (usage report: 1 provider call, estimate $0.04 from the typed unit price), 3 MP4. S6 Free cancel mid-batch (1 done, 3 cancelled) then selective retry of exactly the 3 cancelled rows: 4 of 4 saved. 11 MP4 on disk, 11 playable, 11 distinct. |
| Browser memory | JS heap after the run (not a peak): 47 MB in remix-new-editor, 33 MB in OpenHiggsBolt |

What stayed a stand-in: the 100 profiles (fixtures, not discovered from sites); the Postmill window (a same-origin iframe sending real envelopes, not the Postmill dialog); the token endpoint; the Hybrid provider (returns a local picture, not a MuAPI model); uploads (a local sink); the master video (generated gradient). Fixtures are not in saved-profile order in the batch because `loadClients` sorts by update time.
Not verified: opening a project in the editor UI; 100 renders in this run (100 was done earlier, see `evidence/batch-100` and PM-18 evidence); aspect ratios other than 16:9 in this run; reload mid-batch (not in this run); the Pexels, Pixabay and Openverse pickers (no network from the sandbox, so no smoke test was possible and none is claimed); any real provider, key or publish.

## Not done
- The Bulk Create bridge (patch 0002) and the host engines import `bulkVideoFactory` and `bulkRenderQueue`; the original 2026-12-16 note that no UI used them is superseded.
- Hybrid and Full were never run against a real provider or the real Postmill dialog; no live MuAPI call has been made. Paid modes are off by default behind the flags above.
- There is no price table: spend is the person's stated unit price x calls. The server limits are per batch, not per account.
- The 100-project and 100-video runs, batch recovery and Hybrid reuse have since been run locally (see the Scale-100 section and `evidence/batch-100`); Hybrid and Full AI approval against a real provider are still not run.
- Free mode's "zero paid calls" is enforced in code and was counted as 0 in the 10-row harness run only; no network-level proof for the whole feature.
- Discovery rows exist (see above) but nothing was run from a live discovery to a rendered batch; the CSV round trip is unit-tested only.
- Alignment/font parity between preview and export is unproven beyond the contact-sheet inspection (`PM-SV-render-alignment`).
