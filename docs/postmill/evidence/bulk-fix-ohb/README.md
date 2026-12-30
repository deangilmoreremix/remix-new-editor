# Bulk Create fixes in OpenHiggsBolt ("SmartVideo GO AI"): what was and was not proven (2026-12-30)

The same fixes as in remix-new-editor (see that repo's `docs/postmill/evidence/bulk-fix-remix/README.md` for the real-browser run) were ported to this
repo. **Nothing here was run in a real browser.** This repo's Postmill stack was not built for this pass, so the original dialog was not driven here.

## What is shared byte for byte (and therefore covered by the remix browser run)

* Patch `services/postmill/patches/0147-smartvideo-bulk-create-projects-and-approval.patch` (the dialog: projects, `Rendering` choice, `Create N projects`,
  counts, `Open project`, `Render next N`, video-mode intro wording) and the bridge `client.ts`, `protocol.ts`, `runner.ts`, `verifier.ts`, `videoOptions.ts`.
* `services/postmill/host-agent-tools/src/factoryProjectRow.ts` (the saved row opens on step 4 and carries its logo and product pictures).
* The editor hand-off in `DemoPersonalizeProvider.tsx` (`resume`, business details restored) and `supabaseProjectPersistence.ts` (business details in the
  existing `client` column), and the queue cancel rule in `bulkRenderQueue.ts`.

## What is specific to this repo and only unit-tested

| Piece | File | Specs |
| --- | --- | --- |
| Project saver (`bulkProjects.ts`), batch panel (`BulkBatchPanel.tsx`) | `src/shared/personalization/` | `bulkProjects.test.ts` (6), `BulkBatchPanel.test.tsx` (5) |
| Persistent bridge: projects saved before rendering, approval per row, delivery link and saved project id kept in the batch record, no second save on a re-start | `postmillBatchBridge.ts` | `postmillBatchBridge.test.ts` (3 new) |
| Strip wording (no MuAPI key sentence in Free mode), batch panel, project saver on the host | `PostmillBulkBridgeHost.tsx` | `PostmillBulkBridgeHost.test.tsx` |
| `/social` page: editor hand-off and `?openBulkProject=<id>` | `app/social/page.tsx`, `SocialBridge.tsx` | `tests/social-page-locked.vitest.test.tsx` (the bridge is mocked) |

## Not ported, and why

* **Automatic resume of a running batch after a reload (P1).** remix-new-editor has a durable engine that records which dialog opened a batch and
  re-attaches to it headlessly. This repo's `postmillBatchBridge.ts` is a different, older design: it keys the batch record by a hash of the rows, and the
  recovery is "start the same batch again; finished rows are served from the store and never rendered twice" (browser-proven earlier in
  `docs/postmill/evidence/pm17-ohb/`). That recovery is unchanged. What was added here is the batch history (the panel reads the store), so a reload shows
  the rows, `Open project` and `Open video`. The panel has no Render / Retry buttons without a live engine; the dialog's own controls work while it is open.
* The static (PNG) Bulk Create path was not touched.
* No browser run of the OHB dialog, editor hand-off or panel; no real saved-project route (`app/api/personalization/project`) call.
