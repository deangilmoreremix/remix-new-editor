# Cross-repository parity

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

## How parity is checked
`node scripts/postmill-tracker-verify.mjs --parity <path to the other repo>` compares SHA-256 prefixes of: `docs/postmill/feature-inventory.json`, `tracker.overrides.json`, `services/postmill/db/migrations/0001_postmill_baseline.sql`, `db/guard.mjs`, `broker/src/tokens.mjs`, `vendor/postmill/SMARTVIDEO_PROVENANCE.md`, `docs/postmill/DATABASE_MIGRATIONS.md`, and (added with the 27-document check) every required document that exists. It fails on any difference or missing file.

## Intended differences
| Item | remix-new-editor | OpenHiggsBolt |
|---|---|---|
| Base branch | `develop` | `main` |
| Stack | Vite SPA + Netlify functions | Next 15 + React 19 + Netlify functions |
| Handoff host id | `smartvid` | `go` (`netlify/functions/postmill-session.js`, only the id and header comments differ) |
| Personalization code path | `src/features/personalization/shared/personalization/` | `src/shared/personalization/` |
| Real render harness and evidence | `tools/postmill-render-harness/`, `docs/postmill/evidence/render-remix/` | none yet |
| MuAPI clients | `src/lib/muapi.js` (+ Supabase `muapi-proxy`) | `src/lib/muapi.js`, `packages/studio/src/muapi.js` |
| Social platforms exposed | 4 | 8 |

## Same in both (as of this writing)
`netlify/functions/openverse.js`, `services/postmill/broker/src/server.mjs`, `services/postmill/db/guard.mjs` are byte-identical (compared with `diff -q`). `netlify/functions/postmill-session.js` differs only in the three lines above. Same 43 tests pass in both for the five test files listed in `TEST_REPORT.md`.

## Commits (same work, different SHAs)
| Work | remix | OHB |
|---|---|---|
| Vendor snapshot | `3a16ceb8` | `6c625e71` |
| Openverse proxy + requirement inventory | `eb36f7c7` | `5e31a4f1` |
| Bulk render queue | `696a7924` | `74647140` |
| Broker, publish gate, architecture record | `59219ccf` | `f807a7ea` |
| SSO handoff function | `7007f9f3` | `60e55fc9` |
| Bulk Video Factory | `4f222fa9` | `c279e85d` |
| Database isolation | `6db2d801` | `43982049` |
| Feature inventory + verifier | `c27cd8e9` | `db2ecd69` |
| Openverse picker | `63ebd4b5` | `d609c954` |
| Render harness / alignment fix | `8232df8d`, `2fa5d8d8` | n/a |
| `claimRenderSlot` port | already present | `b7313333` |

Test PM-37 (cross-repository parity) in the tracker stays `not-started` until a parity run is recorded as evidence.
