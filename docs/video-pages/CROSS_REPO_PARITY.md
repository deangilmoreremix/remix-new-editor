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

## Slice 3 wiring into the customer paths

Client helper: `src/lib/landingPages/serverClient.js` (`callPagesServer`). Rule everywhere: the function's own JSON answer (`{ ok: boolean }`) is final, including a refusal; the older path runs ONLY when the function is unreachable (fetch error, HTTP 404/502/503/504, or a non-JSON reply).

| Path | Now | Fallback |
|---|---|---|
| Public `/p/<id>?c=` (`fetchContactTokens`, used by `VideoPage.jsx`) | `contact` action: allow-listed fields, a turned-off link gives the generic page | Existing `landing_page_contact_tokens` RPC, only when unreachable. The RPC still returns tokens for a revoked link until migration `20261223100000` is applied, so with the function down a revoked link is not honoured. |
| Interaction batches (`recordPageInteraction`) | `events` action (validation, 1200/min per page, 120/min per address) | `record_page_interaction` RPC only when unreachable. 429/400 drop the batch. |
| Editor save (`updatePage`, used by the studio Save/Publish, autosave and the picker) | `save` action when a Clerk session token exists: publish gate on publish and on saves to a live page, profile preservation. `videoUrl` and the schedule fields are not part of the action; they are written directly after the gate accepted. | Direct row-security write when unreachable, when there is no token (guest or signed out) or when the function answers 401. A gate rejection (422) throws its message into the existing save error toast and writes nothing. |
| Contacts table | "Turn link off/on" button calls `revoke`/`restore` (`setContactLinkOff`) and shows the state | None by design: unreachable, refused or signed out shows an error and the link is unchanged. |

NOT wired, and why:
- `recordPageEvent` (view, play, progress, cta, lead, ab_*) stays on the `record_page_event` RPC. The `events` action writes to `landing_page_interactions` through `record_page_interaction`, a different table from the one that feeds Funnel, Stats and A/B, and its allow-list excludes `lead`, `form_submit` and the `ab_*` kinds. Switching would empty the owner's existing totals.
- `recordPageHeat` stays on `record_page_heat`: the function has no heat action.
- Lead submissions: `submitPageLead` posts `{ pageId, contactId, kind, data, source }` to the `lead-capture` edge function, which stores a `video_leads` row (`project_id` = page id, `source.contactId`), one per email per page (`email_key` unique index), with its own `sanitizeSource`/`attributionOf`, rate limits and a 404 for unpublished, scheduled or ended pages. `leadStore.js` targets `landing_page_leads` with `submission_id` and `attribution` columns that no remix migration creates, and remix leads are not stored there. Applying it needs a migration plus a change of the store, so it was left alone. (Email format is now checked server-side, see slice 4.)
- The contact `variant` is rendered by `VideoPage.jsx` since slice 4.
- Function-side caveat: `getOwnedPage` reads `landing_pages` only; once migration `20261223110000` (private profile) is applied, the `save` action must read the private row before relying on profile preservation.

Tests: `src/lib/landingPages/__tests__/serverWiring.test.js` (25, fake fetch). `render.js` form now shows "Please fill in the required fields and check your email address." and sends nothing when the form is invalid.

## Slice 2 (editor blocks and customer UI), ported into remix

Mapping used: OHB `puck/` = remix `editor/`, `puckConfig` = `editorConfig`, `config.puck` = `config.editor`, `puck-*` design ids = `editable-*`. The slice-1 logic reads either shape (`applySiteProfile`, `creationSummary`, `templateMatch`, `templateRecommend`, `qualityGate`, `sales`, `brand`). `__tests__/helpers/ohbShape.js` lets the OHB tests run unchanged against remix data.

- Blocks (added to `editor/config.jsx`, category "Business info (from a website)"; no existing block or design was replaced): `ProfileCards`, `ImageGallery` (lightbox), `FaqSection`, `ContactDetails`, `Countdown` (`editor/profileBlocks.jsx`, `editor/salesBlocks.jsx`, styles in `styles/page-editor-profile.css`). Logo props (`logo`, `logoAlt`, `logoW/H/Max/MaxW/Backing/Mode`) on NavBar, Hero and Footer.
- Video block: YouTube, Vimeo and Wistia play from a facade (`editor/embedPlayer.jsx`, `editor/embedAdapters.js`); the player events carry the provider, watch segments are reported; HLS is unchanged. The video field shows an embed summary with Remove.
- Approved business pictures and videos are offered at the top of the picture and video pickers (`ProfileImagesContext`, `ProfileVideosContext`, fed from `config.businessProfile` in `mountPageEditor`).
- `templates.js`: `sanitizeEditorData` also sanitizes profile blocks; `sanitizeConfig` now round-trips `imports`, `publish`, `brandKit`, `businessProfile`, `profileRevision` (through `enhance/configExtras.js`) only when the config carries them.
- Customer UI (vanilla DOM, `src/lib/landingPages/discovery/`): `controller.js` (Quick / Deep / Complete reads, progress, cancel, retry, refresh, cache, partial results labelled), `recovery.js` (IndexedDB recovery of an unfinished read and unsaved edits), `review.js` (approve / edit / remove / reject for business facts, services, products, offers, pictures, logos, videos, contacts, locations, testimonials, FAQs, brand colours and fonts; nothing is ticked for the owner), `websitePageModal.js` (URL, mode, status, review, design choice, draft page through `applySiteProfile`). Entry: "+ From a website (full profile)" in `LandingPagesStudio.js`, next to the existing "+ From a website".
- Tests: all 34 slice-1 skips re-enabled except 3 (below); restored enhanceLibrary, enhancePublishing, pageDescriptions, pageHeadlines, catalogSections, contactSections, extraSections, logos, templateRecommend, creationSummary, embeddedVideos (5 skipped), profilePipeline; new `websiteFlow.test.js` (controller, review, page creation).

Still not ported or still skipped:
- Server pieces (slice 3): `profileGate.test.js`, `conversionPath.test.js`, the server-slug test in enhancePublishing, the tracker / `cleanBrowserEvent` / page CSP parts of embeddedVideos.
- discoveryModes worker-parser test (remix `structured_facts.py` has no `"method": "json-ld"`); experiments `sanitizeConfig` test (remix `sanitizeConfig` has no `experiments`); embed cues test (remix interactive layer drives a `<video>` element).
- OHB calculator and proposal blocks (PackagesCard is ported, slice 4), `useImageIndex` registry, LogoVariants / AssetChecks panels, and the React review components (the review is a vanilla DOM rewrite with the same rules).

## Privacy follow-up: saved business profile no longer public

`supabase/migrations/20261223110000_landing_pages_private_profile.sql` (NOT APPLIED) moves `config.businessProfile` and `config.imports` into the owner-only table `landing_page_private` on every save and backfills existing pages. `src/lib/landingPages/client.js` (`withPrivateData`) puts them back for the owner's own reads, so the editor is unchanged. Tested against a throwaway local Postgres 16 with stand-in roles (insert, update that omits the keys, explicit null, other user, anon); not run against the live project. Rollback steps are in the migration header.

## Slice 4: featured item, public offer expiry, contact variant, packages, lead email check

- Featured item (OHB b1a5f4ce): `enhance/featuredItem.js` ported, plus `sanitizeFeatured` in `savedProfile.js`, the featured step in `applySiteProfile.js` (reads `site.featured`, keeps remix's `cfg.editor` key), the featured refresh in `catalogSections.js` and the hero offer badge in `offerWindow.js`. The review screen (`discovery/review.js`) has a "Featured item and video" section: two pickers that list approved products, services and videos only and save `profile.featured`; the website-page modal builds the draft from that profile, so the choice drives the Hero headline, text, price chip, picture, primary button and video. Nothing is invented; typed words are kept; an ended offer drops its words. Test: `featuredItem.test.js` (16, includes the picker and draft).
- Public offer expiry: `pages/VideoPage.jsx` runs `applyOfferWindows` on the editor data at view time (after the contact variant and A/B) and remounts once at the next offer boundary if the page stays open.
- Contact variant: `client.js` `fetchContactPage` returns `{ tokens, variant }` from the server `contact` action (allow-listed only; the RPC fallback has no variant); `VideoPage.jsx` applies it with `applyVariantToPuck`. `fetchContactTokens` is unchanged for callers. Test: `publicPageOffersVariant.test.jsx`.
- `PackagesCard` ported (`editor/salesBlocks.jsx`, `editor/config.jsx`, styles in `page-editor-profile.css`, which `designCss.js` imports but slice 2 never committed; it is now the OHB `puck-enhance.css`); the existing offer-window and profile-patch logic already drives its offer clock. Plans are entered by the owner (checkout links on allow-listed hosts only); it is not auto-filled from products.
- Skipped: `CalculatorBlock` (needs `runCalculator` plus the interactive-layer JSON parser, not small) and `ProposalAcceptance` (needs the server acknowledgement route).
- `supabase/functions/lead-capture`: the page lead route now refuses a filled email-named field that is not an address (`pageEmailProblem` in `logic.ts`, 400). No migration; NOT deployed. Test in `src/test/lead-capture-logic.test.js`.

## Browser verification (real Chromium, stand-in services; NOT production)

What this is: Playwright specs in `e2e/video-pages/` drive remix's own app (Vite dev server, port 3199) in real headless Chromium. Everything external is a stand-in in `e2e/video-pages/support/backend.js`: an in-memory PostgREST with owner row rules by JWT subject, storage, the real `netlify/functions/landing-pages-server.js` `handle()` on top of it, a stand-in for `lead-capture` that uses the real helpers from `supabase/functions/lead-capture/logic.ts`, a discovery stand-in, a fake Clerk session and a fake `supabase-token`. It is not the deployed Supabase, Clerk, Netlify, worker or edge function, and it proves nothing about production, migrations, RLS policies as written in SQL, or the real discovery worker. `landing_page_private` is treated as absent (migration 20261223110000 is not applied).

Run: `PW_CHROMIUM_PATH=<chromium or headless-shell binary> npx playwright test --config=playwright.video-pages-local.config.js` (config starts Vite with fake `VITE_*` env; the https fake Supabase host is needed because the app CSP only allows https connections). This run used Chromium headless shell 1248 because the Playwright pinned build was not installed. Screenshots: `docs/video-pages/browser-results/`.

| Task | Specs | Result |
| --- | --- | --- |
| T01 discovery, review, approve, reload | 2 | 2 pass |
| T02 brand colours and fonts | 2 | 2 pass |
| T03 draft from profile, chosen design, edit, save, reopen, publish | 1 | 1 pass |
| T04 variant vs generic, no cross-business leak, revoked link | 2 | 2 pass |
| T05 featured item and video, expired offer | 2 | 2 pass |
| T06 lifecycle, undo/redo, in-flight save, picker from navigation, templates | 3 | 3 pass |
| T07 lead form, invalid email, approved destinations, owner isolation | 3 | 3 pass |
| Mobile 390 px (every editable design on the public page; owner screens) | 2 | 2 pass |

Defects found by the browser run and fixed (each has a regression assertion):
- `server/publishGate.js` read `config.puck`; remix stores sections in `config.editor`, so every server publish was refused as "no sections" (test in `serverSlice3.test.js`).
- `enhance/featuredItem.js` treated the design's starter hero button (`#video`) as the sender's own, so the featured item's buy link was never written (`featuredItem.test.js`, T05).
- `supabase/functions/lead-capture` refused every editable-design page with "This page has no form", because the saved config carries `form.enabled=false` next to the design's own forms. New `pageTakesLeads` in `logic.ts` (`lead-capture-logic.test.js`, T07). NOT deployed.
- A refused email showed the generic "Could not send" line; the page now says "Please enter a valid email address." (`editor/components.jsx`, T07).
- Phone tap targets under 44 px on published designs (new `styles/page-editor-touch.css`, loaded by `editor/designCss.js`) and in the owner's My Video Pages window (`LandingPagesStudio.js`, `modals/MyVideoPagesModal.js`).

Not run, or gaps:
- Nothing ran against production services, real Clerk, real Supabase RLS, the deployed lead-capture function, or the real discovery worker (Quick/Deep/Complete outputs are fixtures).
- There is no owner screen to author a per-contact variant; T04 creates it through the server `variant` action with a signed-in fetch.
- Saving has no conflict detection (last write wins). Only the in-flight-save edit protection, the publish gate and undo/redo were exercised; the "newer local draft" restore path was not browser-tested.
- The anon read of `landing_pages` still returns `businessProfile` until the private-profile migration is applied.
- Owner editor screens beyond the picker, My pages and the full-profile dialog were not audited for tap targets at 390 px.

## Tasks 08 (analytics) and 09 (bulk personalized pages)

Ported from OpenHiggsBolt Task 08 (`af8870b4`) and Task 09 (`fcff6b3c`). The OHB commit diffs could not be opened with git from this working copy, so the changes were derived by comparing the current OHB files, specs and tests with remix; remix files were adapted, not copied (OHB `puck/` is remix `editor/`, `config.puck` is `config.editor`).

### Task 08: analytics headline numbers
- `enhance/analyticsModel.js`: `performanceSummary(rows)` (views, unique visitors, plays, completes, milestones, button/booking/purchase clicks, leads, completion rate, lead conversion rate). `enhance/checkoutHosts.js` is the checkout host allow-list (`sales.js` re-exports it).
- Numbers come only from rows the server stored in `landing_page_interactions`, read by the owner through a new owner action `interactions` in `landing-pages-server` (ownership checked first). `components/landingPages/performancePanel.js` renders them in the existing analytics modal; a dash means no data.
- The public page now pushes one `view`/`play`/`progress_*`/`complete` per page load, and a delegated click listener stores calendar clicks as `booking_click` (`booking-N`), checkout-host clicks as `cta_click` with a `purchase-N` component id and other buttons as `button-N`. A unique visitor is one `vp-s-<pageId>` browser visit; Do Not Track and consent-off create no id and store nothing.
- The events path refuses `lead`, `booking_confirmed` and `purchase_confirmed` from a browser (400, nothing stored) and stores a repeated `eventId` once. Appointments and sales are not counted: no calendar or checkout integration is verified.
- Differences from OHB: OHB writes a server `lead` interaction; remix's `lead-capture` edge function stores only `video_leads`, so leads are the stored `video_leads` rows of the last 30 days and the lead conversion rate is leads divided by unique visitors (OHB's own spec expects a different figure for the same traffic). The edge function was not changed.
- Not closed: the older `record_page_event` RPC (coarse counters) still accepts a browser-sent `lead`; closing that needs a migration, which was out of scope. The dashboard no longer reads leads from it. `landing_page_interactions` has no creating migration in remix (the code answers "not available" when the table is missing); this task added no migration.

### Task 09: bulk personalized pages
- `enhance/campaign.js` (OHB version): business-link opt-in, `profileFromCustomer`, `profilesByBusinessKey` (two saved businesses with the same name fill neither page and are named), variants carry colour, subheading, offer, booking and purchase links. `enhance/variants.js` keeps `bookingUrl` only for calendar links and `purchaseUrl` only for allow-listed checkout hosts and swaps links only on buttons that already point to a calendar or allow-listed checkout. `customerProfile.js` reads the saved brand colour.
- New `components/landingPages/campaignPanel.js` (vanilla DOM port of OHB `CampaignPanel.tsx`), mounted in the Personal links tab: choose businesses (all/none/each), add as contacts in chunks of 5 (so at most 5 requests at once), cancel/resume/retry without duplicates, approve and save, export links. It uses the saved profiles only and makes no discovery call. Existing personal pages are never overwritten. No Papa Parse or p-limit was added; the existing CSV code is reused.
- Not ported: OHB's per-contact video assignment screen (its logic exists, nothing in the panel uses it).

### Verification (stand-ins only; NOT production verification)
- Real Chromium through `playwright.video-pages-local.config.js` with the stand-in backend, fake Clerk and fixture pictures: `e2e/video-pages/tp08-analytics.spec.js` (2 tests: known visits, plays, clicks and leads equal the dashboard; forged events refused; duplicates stored once; DNT stores nothing; dashes with no data) and `e2e/video-pages/tp09-bulk.spec.js` (2 tests: 5 businesses with all 12 ordered pairs checked, lost-reply retry without duplicates, hand-edited page kept, link swap only when on; 30 businesses, max 5 in flight, cancel and resume). Screenshots in `browser-results/tp08-*` and `tp09-*`.
- Not run: real Clerk, real Supabase (row security, the missing `landing_page_interactions` table), real calendar or checkout providers, a live discovery worker.
