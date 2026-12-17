# Calendar port

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**State: source imported only.** Nothing from this area has been ported into SmartVideo code, run inside either host app, or tested. The upstream files exist unmodified in `vendor/postmill` and can run only as part of the separate Postmill service (never inside the host builds).

## Upstream source (in `vendor/postmill`)
- Frontend: `apps/frontend/src/components/launches/calendar.tsx`, `calendar.context.tsx`, `calendar/` (month view, grid, sidebar, card), plus `launches.component.tsx`, `new.post.tsx`, `time.table.spec.tsx`, `repeat.component.tsx`.
- Publishing workflows that the calendar relies on upstream: Inngest `post-publish-*`, `autopost-process`, `missing-post-finder`. **These are removed by the carried patch.**

## What exists in SmartVideo for this area today
- Nothing in SmartVideo mirrors the Postmill calendar. SmartVideo has its own social scheduling notes (`docs/social-scheduling.md` in remix) which were not reconciled.

## Open work and honest constraints
- **Dates in the calendar must stay planning data.** With the publish workflows removed, a scheduled item will never publish by itself; MuAPI exposes no schedule parameter in the SmartVideo wrappers read (see `MUAPI_PUBLISHING_CAPABILITY_MATRIX.md`). The UI would therefore need honest labelling ("planned", not "scheduled to post") or a SmartVideo-owned approval flow; neither exists.
- Tests PM-08 (original calendar) and PM-09 (no automatic publication) are `not-started`; PM-09's patch-level part was observed locally but the SDK/MCP/agent parts were not.

## Tracker
Status is tracked in `docs/postmill/tracker.overrides.json` (acceptance tests and `PM-SV-*` rows) and verified by `scripts/postmill-tracker-verify.mjs`; run it for current values.
