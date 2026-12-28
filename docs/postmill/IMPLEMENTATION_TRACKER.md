# Implementation tracker

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

The tracker is data, not prose:

| File | Role |
|---|---|
| `docs/postmill/feature-inventory.json` | generated from `vendor/postmill` by `scripts/postmill-inventory.mjs` (428 entries) |
| `docs/postmill/tracker.overrides.json` | hand-kept rules and SmartVideo requirements (`PM-SV-*`) and acceptance tests (`PM-TEST-PM-01` to `PM-37`), each with per-scope status: `shared`, `remix`, `ohb` |
| `scripts/postmill-tracker-verify.mjs` | accepts a status only if its evidence exists |

## Status ladder
`not-started` < `source-identified` < `source-imported` < `dependencies-adapted` < `integrated` < `unit-tested` < `integration-tested` < `browser-verified` < `live-provider-verified`; plus `blocked` and `excluded` (both need a reason).

What the verifier enforces: `integrated` and above need target files containing named symbols; `unit-tested` and above need existing test files; `integration-tested` and above need existing, non-empty evidence files; `browser-verified` needs a `verifiedWith` that describes a real browser run; `live-provider-verified` needs recorded provider evidence and rejects stubs or mocks; real-media-rendered claims are checked against their report JSON (see the script header). What it **cannot** check: that a test passes or that an evidence file says what the claim says beyond the report-count check. Passing the verifier is necessary, not sufficient.

## How to read current status
Run `node scripts/postmill-tracker-verify.mjs` (add `--json` for machine output, `--parity <other repo path>` for the cross-repo check). The counts are intentionally not copied here.

## Summary of the real situation (qualitative, from the override file as committed)
- Done to `integration-tested` (local throwaway Postgres only): database isolation (`PM-SV-db-isolation`).
- `PM-SV-published-import` (PORT-FIX-03, patch 0080): customer-clicked import of already published posts for Bluesky and the Mastodon family, `unit-tested` (shared scope; fakes only, no live account, no browser run). Upstream's automatic import on connect stays closed.
- `PM-SV-autopost-on-demand` (PORT-FIX-04 part A, patch 0090): autopost sources are read only when the customer clicks Generate drafts now (drafts only, at most 5 items per click, the organization's own AI key, no pictures), `unit-tested` (shared scope; fakes only, no live feed or AI provider, no browser run). Upstream's hourly `autopost-process` stays closed and no Inngest event is sent for autopost.
- `PM-SV-agent-draft-only` (PORT-FIX-04 part B, patch 0091): every automated content-creation path (agent tools, MCP, public API, CLI, autopost) stores a draft only, `unit-tested` (shared scope; the pure clamp and the source-level path pin run, the Nest and Mastra specs are written but not run here; no browser run, no live provider).
- `PM-SV-customer-ai-key` (PORT-FIX-05 part A, patch 0100): the original Postmill AI agents run on the customer's own OpenAI key only (OpenAI-only provider list, API key only, no platform key, "Add your OpenAI key in Settings > AI." when none, fail-closed Mastra schema check, per-person and per-organization rate limit, step, token and time bounds), `unit-tested` (shared scope; the pure modules run, the Nest and frontend specs are written but not run here; no live OpenAI call, no browser run). `SMARTVIDEO_MASTRA_SCHEMA=postmill`, `SMARTVIDEO_AI_PROVIDERS=openai` and the embedding build args are now in every deploy template.
- `PM-SV-agent-brand-tools` (PORT-FIX-05 part B, patch 0101): the original agents' content, media and ops specialists receive the workspace brand profile (organization-scoped, capped, untrusted-text labelled), the media and ops specialists are told about the registered `smartvideo*` tools, brand-memory embeddings are generated only with the customer's own OpenAI account (otherwise honest text-only), and every tool answers an unpaid customer with an explicit entitlement-required refusal, `unit-tested` (shared scope; specs run in a patched copy and in both hosts; stock-search and project tools cannot read over the actor token yet; no live provider, database, pgvector 0.8.0 or browser run). See PUBLISHING_ARCHITECTURE section 16.
- Done to `unit-tested` in both hosts: SSO handoff function, Bulk Video Factory adapter, bulk render queue, Openverse proxy, Openverse licence guard, Openverse image picker (jsdom).
- Not started: original Bulk Create dialog wired to video, ten and 100-project runs through Bulk Create, MuAPI media/publish adapters, agent tools, hosting evaluation, notifications, publish-approval gate at SDK/MCP/agent level, Openverse audio UI, and almost all `PM-TEST-*` acceptance tests.
- Nothing is `browser-verified` through the **original Postmill UI**, and nothing is `live-provider-verified`.
- A separate real-renderer check (headless Chromium, 10 MP4s, remix only) exists as evidence for the renderer path; it bypasses Postmill's Bulk Create dialog and is labelled as such in its README.
