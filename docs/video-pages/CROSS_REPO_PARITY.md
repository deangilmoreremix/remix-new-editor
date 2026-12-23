# Video Pages cross-repo parity (slice 1: logic library)

Source of truth: OpenHiggsBolt branch `claude/sleepy-carson-v83qg0`, HEAD `75b230723c2287f2ae1dedfdeef9c026d569322a` (range b500011b..75b23072).
Remix keeps its own architecture (Vite vanilla JS). Slice 1 adds only the framework-independent logic; no UI, server routes or migrations.

## Where it lives in remix

- `src/lib/landingPages/enhance/*` (46 OHB files + `sanitizePuck.js`, a port of OHB `templates.js` sanitizePuck, since remix `templates.js` is unchanged).
- `src/lib/landingPages/ids.js`, `src/lib/landingPages/puck/fontChoices.js`, `src/lib/bizintel/audit/selfAuditRules.js` (small pure helpers the logic imports).
- `campaign.js` carries a local `cell()` CSV helper (remix `csv.js` does not export it).
- Dependency added: `libphonenumber-js` (used by `enhance/factUtils.js` phone validation).
- Tests: 24 files under `src/lib/landingPages/__tests__/` (380 pass, 34 skipped; skipped tests need OHB Puck templates, see below).

## Per feature

| IDs | Area | Logic (slice 1) | Pending |
|---|---|---|---|
| VP-001..027 | Business profile, discovery, approval, saved profile, worker mapping | Ported: businessProfile, approvedView, savedProfile, workerProfile, factUtils, discoveryModes, profilePatch, applySiteProfile, profileImages, profileVideos. Tests pass. | Review UI, server discover route, scrapling worker |
| VP-046..056 | Brand, fonts, brand kits, logos, catalog/extra/contact sections, locations, testimonials | Ported: brand, brandFonts, brandKits, logos, catalogItems/Sections, extraSections, contactSections, locations, testimonials, offerWindow, profileBlocks. Brand/kit tests pass; section tests not ported (need OHB Puck designs) | UI, Puck designs in remix |
| VP-078/079 | Template match and recommend | Ported: templateMatch, templateRecommend. templateMatch partly tested | Remix has no `puck-starter` design set |
| VP-091..100 | Variants, experiments, analytics, campaign batches, drafts | Ported and tested: variants, experiments, analyticsModel, campaign, drafts, performance, interactive, cueModel, formRules, sales | Server persistence, UI |
| VP-105..113 | Publishing gate, quality, a11y, descriptions/headlines | Ported: publishing, qualityGate, a11yAudit, pageDescriptions, pageHeadlines, selfAuditRules. a11y tests pass | Their OHB tests need server/puck modules |
| VP-117 | Library, create-from, creation summary | Ported: library, createFrom, creationSummary | Tests need Puck config |
| VP-134 | Quality gate on shipped designs | Ported: qualityGate (design-wide regression test skipped) | Needs OHB designs |

## Not ported in slice 1

- `src/shared/profileBridge/*.ts`: depends on OHB host modules (`src/shared/personalization/*`, `@vo/lib/outreach/review/sharedProfile.js`), not pure. Pending a later slice with the personalization types.
- OHB tests dropped (import `puck/config.jsx`, `server/*`, or fail wholesale on missing Puck templates): enhanceLibrary, enhancePublishing, pageDescriptions, pageHeadlines, profileGate, catalogSections, contactSections, extraSections, logos, templateRecommend, creationSummary, conversionPath.
- Skipped (`it.skip`) inside kept files: tests that need `puck-starter` and OHB designs, or read OHB-only source files.

## Slice 3: server-side behaviours (ported from OHB `src/lib/landingPages/server/*`)

Remix is Vite + Supabase (RLS, RPCs, the `lead-capture` edge function), not Next. The OHB logic is kept as db-injected modules in `src/lib/landingPages/server/` and exposed through ONE Netlify function, `netlify/functions/landing-pages-server.js` (service role on the shared Supabase project). No new tables or dependencies.

| Behaviour | Where in remix | Notes |
|---|---|---|
| Personalised links: public allow-list, stripped unapproved assets, revoke/restore | `server/contactVariant.js`, `contactVariantAdmin.js`, function actions `contact`, `revoke`, `restore`, `variant` | Allow-list is `PUBLIC_TOKEN_KEYS`; scheduled/ended/unpublished pages resolve to nothing; revoke is owner-only (404 for others). Migration `20261223100000_landing_contact_tokens_honour_revoked_link.sql` makes the existing public RPC `landing_page_contact_tokens` honour `linkRevoked`. **NOT APPLIED.** Until applied, the RPC path (used by the current browser client) still returns tokens for a revoked link; the function path is correct. |
| Lead de-duplication, attribution sanitising | `server/leadStore.js`, `server/attribution.js` | Library only (same-submission-id and 10-minute identical-resend rules, repeat flags). Remix's live lead route (`supabase/functions/lead-capture`) already stores one lead per email per page via the `email_key` unique index and has its own `sanitizeSource`, rate limits and 404 for scheduled/ended pages, so it was NOT changed. |
| Analytics events: validation, rate limit, nothing stored for closed pages | `server/interactions.js`, function action `events` | 1200/min per page and 120/min per address+page via `rate_limit_check`; the existing `record_page_interaction` RPC already refuses non-live pages in the database; this adds the server-side validation and limits. The browser still posts to the RPC directly until slice 2 switches it. |
| Publish gate on saves to a live page | `server/publishGate.js`, function action `save` | `assertPublishable` on publish, `assertNoNewCritical` on saves to a live page, `assertPublishSettings`. Not yet called by the editor (it saves through RLS); callers must use the function to be gated. |
| Saved business profile persistence | `server/pages.js` `prepareOwnerConfig` | Kept when a save omits it, removed only by explicit null, revision never down; stripped from public rows (`publicRow`). Remix's `sanitizeConfig` drops it, so direct client saves still lose it. |

Tests: `src/lib/landingPages/__tests__/serverSlice3.test.js` (17). Not ported: OHB `serverPages`, `serverVisibility`, `serverDrafts`, `leadsHeatServer`, `profileGate` (need Next routes or puck-starter).
Known gap: remix's `landing_pages` public read policy returns the whole `config`, so a published page's saved business profile is readable by anon through PostgREST; closing it needs a column/view migration (not written).
