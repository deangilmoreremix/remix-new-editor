# Test report

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

Commands were run on 2026-12-16 in each repository's working tree (note: both trees had uncommitted changes from other work in progress).

| Command | remix-new-editor | OpenHiggsBolt |
|---|---|---|
| `node --test services/postmill/broker/test/broker.test.mjs` | 7 passed, 0 failed | 7 passed, 0 failed |
| `node --test services/postmill/db/test/guard.test.mjs` | 7 passed, 0 failed | 7 passed, 0 failed |
| `npx vitest run` on `bulkRenderQueue.test.ts`, `bulkVideoFactory.test.ts`, `openverseMedia.test.ts`, `netlify/functions/__tests__/openverse-proxy.test.js`, `postmill-session.test.js` | 5 files, 43 tests passed | 5 files, 43 tests passed |
| `node scripts/postmill-tracker-verify.mjs` | see the verifier output in the hand-off notes; run it for the current result | same |

`node --test <directory>` fails for the broker (it treats the folder as a module); run the file as above.

## Not run in this work
Full `npm test`, `npm run lint`, `npm run build` of either host app (the pull-request rules require lint and build before a PR; the parent session is responsible), browser tests of the Openverse pickers (jsdom only), Playwright against any Postmill UI, any test touching live MuAPI, Clerk, Supabase, Beam, Scrapling or Openverse beyond one anonymous probe, the 37 acceptance tests `PM-TEST-PM-01..37` (except the partial database and provenance items), the 26 completion tests listed in `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`.

## Real-media evidence
remix only: `docs/postmill/evidence/render-remix/` (10 MP4s rendered by the real browser renderer in headless Chromium; report JSON and two contact sheets committed, MP4s not). OHB: none.

## Where other test evidence lives
`docs/postmill/evidence/db-rehearsal.txt`, `runtime-targeting.txt`, `docs/integrations/evidence/postmill-auth.png`, `postmill-sso-loggedin.png` (screenshots of local runs, not of a deployment).
