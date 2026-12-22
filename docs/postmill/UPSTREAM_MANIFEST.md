# Upstream manifest

> Updated 2026-12-22 for the move to upstream v2.0.0 (slice B1): the pin, version, size, import and previous-pin rows below describe v2.0.0; everything below the table that cites 5,142 files or the old commit describes the v1.6.0 import it was written for. Original note: written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

| Item | Value |
|---|---|
| Upstream repository | https://github.com/postmill-ai/postmill-app |
| Pinned commit | `28dbf3bccfe7448d74ab8904d038b664fdd67379` (tag `v2.0.0`, 2026-12-20) |
| Previous pin | `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0), vendored 2026-12-16 until the v2.0.0 move |
| Upstream version | v2.0.0 (`vendor/postmill/version.txt`) |
| License | AGPL-3.0 (`vendor/postmill/LICENSE`); upstream also publishes contributor license agreements (`ICLA.md`, `CCLA.md`) |
| License basis for SmartVideo use | Recorded in `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`: project owner has confirmed authorization. The underlying license or agreement document itself is **not in either repository**. |
| Where the snapshot lives | `vendor/postmill/` in both repositories |
| Snapshot size | 6,390 upstream files plus 2 SmartVideo entries (`SMARTVIDEO_PROVENANCE.md`, `.gitattributes`); 84 MB on disk (was 60 MB / 5,142 files); `git archive v2.0.0` minus `.github`, proven with `diff -rq` (only those two entries differ) |
| Deliberately omitted | upstream `.github/` (this project checks and deploys with Netlify only) |
| Provenance record | `vendor/postmill/SMARTVIDEO_PROVENANCE.md` (the verifier requires it to name the pinned SHA) |
| Import commits | v2.0.0: see `git log -- vendor/postmill` (commit "vendor(postmill): replace snapshot with pristine upstream v2.0.0"). v1.6.0: remix-new-editor `3a16ceb8` ("Vendor Postmill upstream snapshot at 21505377"); OpenHiggsBolt `6c625e71` (same title) |
| Local modification of the snapshot | **None.** Behaviour changes are carried as patches outside it (`services/postmill/patches/`), applied to a copy by `services/postmill/apply-patches.sh`, which refuses to patch `vendor/postmill` in place. |

## Upstream layout (read from the snapshot)
pnpm monorepo: `apps/backend` (NestJS), `apps/frontend` (Next 16), `apps/extension`, `apps/sdk`, `apps/commands`, `libraries/helpers`, `libraries/nestjs-libraries`, `libraries/react-shared-libraries`, `libraries/providers` (channel and media providers), `agents/` (developer notes for coding agents), `docs/` (user guide, developer docs, operations guide), `docker/`, root `Dockerfile` and `docker-compose.yaml`, `openapi.yml`.

## What is not claimed
- Importing the files is **source import only**. It does not mean the features work inside SmartVideo; see `IMPLEMENTATION_TRACKER.md`.
- No dependency installation or build of the snapshot is part of either host app's build. `vendor/postmill` is excluded from lint, tests, type-checking and bundling of the host apps (commit remix `696a7924`, OHB `74647140`).
- A local build of the pinned source (frontend and backend, exit 0) and a local run against Postgres 16 + Redis were recorded in `docs/integrations/POSTMILL_SHARED_SERVICE_ARCHITECTURE.md`; those runs were done on a development machine, were not repeated for this document, and nothing is deployed.
