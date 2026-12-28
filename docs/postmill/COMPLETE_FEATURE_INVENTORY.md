# Complete feature inventory (Postmill)

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

The machine-readable inventory is `docs/postmill/feature-inventory.json`, generated from the vendored source by `scripts/postmill-inventory.mjs` (not hand written). It currently holds **428 entries**, each with the upstream path it was derived from. Counts by category:

| Category | Entries | What it covers |
|---|---:|---|
| API | 69 | backend controllers and public-API surface |
| PROV-SOCIAL | 45 | social channel providers (YouTube, TikTok, Instagram, Facebook, ...) |
| AGENTTOOL | 37 | tools exposed to Postmill's AI agents |
| PROV-MEDIA | 37 | media / generation providers |
| MEDIAPROVIDERUI | 35 | per-provider UI |
| UI | 33 | frontend feature areas |
| PROV-AI | 31 | AI model providers |
| WORKFLOW | 26 | Inngest workflow functions |
| PROV-SHORTLINK | 20 | short-link providers |
| PROV-VPN | 16 | VPN/proxy providers |
| PROV-STORAGE | 14 | storage providers |
| AGENTDOC | 13 | agent knowledge documents |
| AGENT | 10 | agent definitions |
| PROV-AUTH | 10 | login providers |
| PROV-EMAIL | 7 | email providers |
| MEDIATOOL | 6 | media tools |
| PLATFORM | 6 | platform/channel apps |
| PROV-COMMS | 5 | communications providers |
| PROV-CONTENTPACK / PROV-PAYMENTS | 4 / 4 | content packs, payment providers |

## Honest limits of this inventory
- It is a **file-level** inventory of provider, agent, workflow, API and UI entry points. It is not a complete list of every user-visible control: the frontend has many components that are not individually enumerated (composer, calendar, designer, creative suite internals).
- Statuses per entry are resolved by `docs/postmill/tracker.overrides.json` rules and the verifier. By default an entry that exists in `vendor/postmill` is `source-imported` and nothing higher; promotion needs targets, tests and evidence that the verifier checks exist.
- Run `node scripts/postmill-tracker-verify.mjs` for the current counts per status. This document deliberately does not copy those counts, because they change whenever the overrides change.
- SmartVideo-specific requirements and the 37 acceptance tests (`PM-TEST-PM-01` to `PM-37`) are in the overrides file, not in the inventory.
