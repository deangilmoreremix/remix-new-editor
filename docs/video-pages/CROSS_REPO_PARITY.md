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
- `useImageIndex` registry, LogoVariants / AssetChecks panels, and the React review components (the review is a vanilla DOM rewrite with the same rules).

## Privacy follow-up: saved business profile no longer public

`supabase/migrations/20261223110000_landing_pages_private_profile.sql` (NOT APPLIED) moves `config.businessProfile` and `config.imports` into the owner-only table `landing_page_private` on every save and backfills existing pages. `src/lib/landingPages/client.js` (`withPrivateData`) puts them back for the owner's own reads, so the editor is unchanged. Tested against a throwaway local Postgres 16 with stand-in roles (insert, update that omits the keys, explicit null, other user, anon); not run against the live project. Rollback steps are in the migration header.

## Slice 4: featured item, public offer expiry, contact variant, packages, lead email check

- Featured item (OHB b1a5f4ce): `enhance/featuredItem.js` ported, plus `sanitizeFeatured` in `savedProfile.js`, the featured step in `applySiteProfile.js` (reads `site.featured`, keeps remix's `cfg.editor` key), the featured refresh in `catalogSections.js` and the hero offer badge in `offerWindow.js`. The review screen (`discovery/review.js`) has a "Featured item and video" section: two pickers that list approved products, services and videos only and save `profile.featured`; the website-page modal builds the draft from that profile, so the choice drives the Hero headline, text, price chip, picture, primary button and video. Nothing is invented; typed words are kept; an ended offer drops its words. Test: `featuredItem.test.js` (16, includes the picker and draft).
- Public offer expiry: `pages/VideoPage.jsx` runs `applyOfferWindows` on the editor data at view time (after the contact variant and A/B) and remounts once at the next offer boundary if the page stays open.
- Contact variant: `client.js` `fetchContactPage` returns `{ tokens, variant }` from the server `contact` action (allow-listed only; the RPC fallback has no variant); `VideoPage.jsx` applies it with `applyVariantToPuck`. `fetchContactTokens` is unchanged for callers. Test: `publicPageOffersVariant.test.jsx`.
- `PackagesCard` ported (`editor/salesBlocks.jsx`, `editor/config.jsx`, styles in `page-editor-profile.css`, which `designCss.js` imports but slice 2 never committed; it is now the OHB `puck-enhance.css`); the existing offer-window and profile-patch logic already drives its offer clock. Plans are entered by the owner (checkout links on allow-listed hosts only); it is not auto-filled from products.
- `CalculatorBlock` and `ProposalAcceptance` were skipped here and are ported in slice 5 (below).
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
- Per-contact variants are authored only through the bulk campaign panel (see slice 5); T04 creates one through the server `variant` action with a signed-in fetch.
- (Closed in slice 5: save conflict detection and the newer-local-draft restore path are now browser-tested.)
- The anon read of `landing_pages` still returns `businessProfile` until the private-profile migration is applied.
- (Closed in slice 5: the owner editor tabs were audited at 390 px.)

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
- Per-contact video assignment: ported in slice 5 (below).

### Verification (stand-ins only; NOT production verification)
- Real Chromium through `playwright.video-pages-local.config.js` with the stand-in backend, fake Clerk and fixture pictures: `e2e/video-pages/tp08-analytics.spec.js` (2 tests: known visits, plays, clicks and leads equal the dashboard; forged events refused; duplicates stored once; DNT stores nothing; dashes with no data) and `e2e/video-pages/tp09-bulk.spec.js` (2 tests: 5 businesses with all 12 ordered pairs checked, lost-reply retry without duplicates, hand-edited page kept, link swap only when on; 30 businesses, max 5 in flight, cancel and resume). Screenshots in `browser-results/tp08-*` and `tp09-*`.
- Not run: real Clerk, real Supabase (row security, the missing `landing_page_interactions` table), real calendar or checkout providers, a live discovery worker.

## Slice 5: remaining gaps from the OHB final report

Source: `/home/user/OpenHiggsBolt/docs/video-pages/FINAL_PARITY_REPORT.md` "Not done". OHB files were read from the working tree and adapted (OHB `puck/` is remix `editor/`). Nothing was pushed, deployed or migrated.

| Gap | Result | Where |
|---|---|---|
| Per-contact video assignment (OHB Task 09) | Closed. The campaign panel has a "Videos" step (one select per contact) driving `assignVideos` and `needsVideo`; the chosen https video goes into the saved variant (`variant.video` -> hero `slotVideo`). Only the owner's library videos are offered, https only, never matched to a company on their own (same as OHB's library path). A video made for a company (`businessKey`) is supported by the logic but nothing in remix produces one. | `components/landingPages/campaignPanel.js` (`loadLibraryVideos`), tests in `campaignPanel.test.js`, Chromium T10a |
| Calculator block | Closed. `CalculatorBlock` in the editor config (Business info group), public render, formula parsed as JSON and evaluated by the allow-listed `runCalculator` (no eval), saved props bounded (`boundSalesBlockProps`: 6 inputs, 4000-char formula, 5 assumptions). | `editor/salesBlocks.jsx`, `editor/config.jsx`, `enhance/profileBlocks.js`, `calculatorBlock.test.jsx` |
| Proposal acceptance block | Closed. Name + tick box -> `onLead` with the acknowledgment record (who, when, version, text id, "not a legally binding signature" notice); props bounded. It goes through the existing page lead route like any form. | same files, `proposalAcceptance.test.jsx` (OHB test adapted, plus a bounds test) |
| `leadStore` dedupe | Closed without a migration, in the lead route. `leadStore` targets `landing_page_leads` (`submission_id`, `attribution`), which remix does not have, so it was not ported. Remix leads are `video_leads` with `email_key`: one lead per email per page was already enforced by the unique index (stricter than OHB). The gap was leads with NO email (a proposal acknowledgment, a name-only form): a double click stored two rows. `isQuickResend` in `supabase/functions/lead-capture/logic.ts` treats an identical resend (same kind, same answers ignoring a timestamp answer, same personal link and browser) within 10 minutes as a duplicate; the page route answers `{ ok: true, stored: true, duplicate: true }`. NOT deployed. | `lead-capture/logic.ts`, `index.ts`, `src/test/lead-capture-logic.test.js` |
| Per-contact variant authoring screen | Not applicable. OHB has no such screen either: its only authoring path is the bulk `CampaignPanel` (its own docs say the editor side is not built). Remix already has that panel (Task 09). Nothing to port. | n/a |
| Save conflict detection | Closed. The server `save` action takes `expectedVersion` (and `overwrite`) and answers 409 `STALE_PAGE` when the stored title+config is no longer what the editor opened; the direct (function unreachable) path does the same check. The studio refuses, keeps the owner's edits, shows "Changed elsewhere. Not saved." (autosave does not retry) and Save offers to replace the other version. DEFECT AVOIDED: the guidance was to compare `updated_at`, but the `landing_pages_guard` trigger sets `updated_at = now()` on every update and every counted view of a live page (`view_count + 1`) is an update, so a live page with traffic would refuse nearly every save. The token (`pageVersion.js`) is a hash of title and config instead (private-profile keys left out). Limits: read-then-write, not atomic (two saves in the same few milliseconds can both pass); callers that send no version (OutreachStudio, the A/B panel) are not checked; a change to only `published`, the schedule or the video is not a conflict. | `pageVersion.js`, `netlify/functions/landing-pages-server.js` (`savePage`), `client.js` `updatePage`, `LandingPagesStudio.js`, `saveConflict.test.js`, Chromium T10b, T10c |
| Newer local draft restore | Browser-tested (no code change). | Chromium T10d |
| CSV import of 5 businesses into the bulk panel | Browser-tested. DEFECT FOUND AND FIXED: after Import CSV the Contacts tab reloaded its list but the campaign panel never redrew, so the five new contacts did not appear (it said "No contacts yet") until something else was clicked. `contactsPanel.load()` now calls the panel's `refresh()`. Regression: `campaignPanel.test.js` (refresh) and T10a. | `contactsPanel.js`, `campaignPanel.js` |
| Tap targets of the remaining owner editor screens at 390 px | Audited (Design, Contacts + campaign, Leads, Analytics tabs, schedule box, the page editor toolbar). DEFECTS FOUND: about 70 controls from 26 to 43 px high (inputs, selects, summaries, small buttons, the editor's icon toolbar, a few standalone links). Fixed with one phone-only stylesheet. Regression: T10e (fails without it). | `src/styles/video-pages-owner-touch.css`, T10e |

Test counts: vitest on `src/lib/landingPages`, the studio and modal tests, `landing-*` wiring tests and `lead-capture-logic`: 127 files, 3462 pass, 8 skipped. Chromium (stand-ins): the whole `e2e/video-pages` suite, 26 of 26 pass (21 earlier + the 5 below). `eslint` on every file changed in this slice: 0 errors; the whole-repo `npm run lint` was killed for memory in this sandbox, `check:docs` passes.

### Chromium results for this slice (stand-in services only; NOT production verification)

| Spec | Tests | Result |
|---|---|---|
| T10a CSV of 5 businesses, bulk panel, video per contact, save, public link plays the chosen video | 1 | pass |
| T10b stale save refused, no autosave retry, replace on purpose, next save needs no question | 1 | pass |
| T10c a view of a live page (moves `updated_at`) is not a conflict | 1 | pass |
| T10d newer local draft: restore, decline (dropped for good), older draft ignored | 1 | pass |
| T10e owner editor tabs at 390 px: no overflow, every control 44 px | 1 | pass |

The media library in T10a is a stand-in (`/rest/v1/media` answered by the test). The real `media` table, Clerk and Supabase row security were not exercised.

### Still open, with the exact blocker

- `record_page_event` still accepts a browser-sent `lead`: needs a database migration (`create or replace function public.record_page_event` refusing `lead`). NOT written here; the function body lives in `20261216100000_page_form_funnel_ab_events.sql` and the change must be reviewed with the owner. Dashboard numbers already read leads from `video_leads`.
- `landing_page_interactions` has no creating migration in remix (the analytics code answers "not available" when it is missing). Needs a migration plus `record_page_interaction`; not written.
- Privacy table (`20261223110000_landing_pages_private_profile.sql`) and `20261223100000_landing_contact_tokens_honour_revoked_link.sql` stay UNAPPLIED; both wait for OpenHiggsBolt to be merged and deployed.
- `lead-capture` (new resend rule and the earlier email checks) is NOT deployed.
- Calculator and Proposal blocks are not in any shipped design; owners add them from the Business info group. Proposal acknowledgments are leads without an email, so they appear in the Leads tab but cannot trigger an email auto-reply.
- Production verification (real Clerk, Supabase RLS, deployed functions, discovery worker) was not done.

## Slice 6: demo surfaces and help tips (ported from OpenHiggsBolt `9b8fc170` and `tooltipCopy.ts`)

Remix keeps its own architecture: the Video Pages guide is a studio guide built from `src/data/askKb/video-pages.json` (public page `/studios/video-pages`, pictures in `public/guides/video-pages/` listed in `src/data/guideScreenshots.json`), not OHB's `shots.json`. The free demo is `src/components/FindMyBrandPage.js` (route `#/find-my-brand`), the counterpart of OHB's `FreeDemoDetails.tsx`.

### A. Demo surfaces

| OHB item | Remix | Status |
|---|---|---|
| Key features, steps, workflows, tips, FAQs, feature entries, not-confirmed items in `video-pages.json` | Same file in remix. Added 5 key features plus a help-tips line, 6 feature entries, 4 workflows, 5 tips, 6 FAQs, 2 limitations, 3 not-confirmed items. Remix already documented website-to-page, featured item and video, bulk campaign, analytics numbers and save protection in earlier slices, so those got dedicated entries and pictures rather than new claims. | Done |
| Website to page with approved profile review | "Website review and approval" entry and workflow (Read the website, Review what was found, Use on my page, rights answers, Create draft page). | Done |
| Featured item and video, branding | "Featured item and video" entry; brand colours and fonts (tick which found colours and fonts the page may use; a logo only after you approve it). | Done |
| Bulk personalized pages (retry/cancel) | "Bulk personalized pages" entry: groups of 5, up to 200 a batch, Cancel/Resume/Retry failed, 3 tries, per-contact video, own booking/checkout links off by default. | Done |
| Lead form after-submit rules | NOT in remix. Remix has only message / button with link / redirect (`afterSubmit.js`). Documented as exactly that, with a limitation saying there are no answer-based rules, no booking-link, download or scroll choices. | Partial by design |
| Booking vs purchase clicks, analytics headline numbers | "Analytics headline numbers and click kinds" entry; booking and purchase clicks are interest only. | Done |
| Share card and QR | Remix has Copy link, Copy embed and Download QR (SVG). There is NO branded 1200 x 630 share card. Documented as QR only, with a limitation and a FAQ saying there is no share card. | Partial by design |
| Save conflict (409 STALE_PAGE, replace option) | "Save protection" entry and FAQ. | Done |
| 4 stand-in screenshots | 5 pictures made from the Chromium stand-in run (`docs/video-pages/browser-results`, converted to WebP, 20 to 42 KB each): review, featured item/video + brand section, campaign review, analytics, conflict status. Each entry says the picture shows stand-in sample data. No picture for "After the form is sent". | Done |
| "From a found brand to a Video Page" in the free demo | New section on the Find My Brand page: 3 steps, says the free preview builds nothing and Video Pages needs sign-in, links to `/studios/video-pages`. | Done |

Not confirmed or dependent on something not applied: turned-off personal links showing the standard page on the database-function path needs migration `20261223100000` (NOT APPLIED); the save-conflict check reads then writes, so two saves in the same few milliseconds can both pass; which design areas an approved logo fills was not checked per design.

### B. Help tips

`src/lib/landingPages/tooltipCopy.js` (30 entries, one module), `src/lib/landingPages/tip.js` (vanilla DOM: hover for the mouse only, keyboard focus, tap; Escape, blur and tap-away close; `aria-describedby`; bubble fixed to the viewport and clamped; 44 px button with negative margins; SVG "i" so a label's text is unchanged; no animation; no library). Wired in `discovery/review.js`, `campaignPanel.js`, `performancePanel.js`, `contactsPanel.js` and `LandingPagesStudio.js`.

| OHB tip (35) | Remix |
|---|---|
| featuredItem, featuredVideo | Ported (review step). |
| brandColor, brandFont | Ported but reworded: remix has "Use this colour" / "Use these fonts" ticks, not hex or font pickers. |
| brandLogo, applyBrand | Dropped: remix has no logo-link fields and no Apply brand kit button. |
| personalLinks, personalPageApproval, bulkSelect, bulkVideos, csvImport, bulkRetryCancel, bulkConcurrency, bulkSameName, bulkBusinessLinks | Ported (numbers checked against `CHUNK_SIZE` 5, `MAX_BATCH` 200, `MAX_ATTEMPTS` 3, `MAX_CONTACTS_PER_IMPORT` 1000 and the 5 MB file limit by the unit test). |
| afterSubmit | Ported, reworded to remix's three choices. afterRules dropped (no rules). |
| statViews, statUnique, statPlays, statCompleted, statCompletion, statClicks, statLeads, statLeadRate, statBookingPurchase | Ported and corrected to remix's definitions (plays and completed count visits; lead rate is saved leads / unique visitors). statPlayRate dropped: remix shows no play-rate card. statPeople added. |
| publishQr | Ported (SVG, made in the browser). publishShareCard dropped (no share card). |
| saveConflict | Ported, reworded to remix's message and the "replace the other version" choice; the tip appears beside the status only while a conflict is showing. |
| scheduleGoLive, scheduleExpiry | Ported. expiryMessage added (remix has a message and a redirect after expiry). offerWindow dropped: no offer-date control in remix's editor. |
| useOnMyPage | Added (remix review step). |

Tests: `src/lib/landingPages/__tests__/tooltipCopy.test.js` (9: every wired control has copy, every copy is wired, none empty, no sales words, numbers match the code, tip behaviour in jsdom) and `src/components/__tests__/FindMyBrandVideoPages.test.js` (7). Chromium, stand-ins only: `e2e/video-pages/tp11-tooltips.spec.js` (2: 1280 px with mouse and keyboard, 390 px with touch) and `e2e/video-pages/tp12-demo-pages.spec.js` (2: free demo section at 1280 and 390, guide page). Whole `e2e/video-pages` suite: 30 of 30 pass (26 earlier + 4). Screenshots: `tp11-tooltip-phone.png`, `tp12-free-demo-desktop.png`, `tp12-free-demo-phone.png`, `tp12-guide-featured.png`, `t05-featured-section.png` (all under 300 KB). Not covered in Chromium: the save-conflict tip bubble itself (the conflict flow is covered by T10b; the tip is unit-tested only), the campaign and after-the-form-is-sent tips (unit-tested wiring only).

These Chromium runs use local stand-in services (in-memory database, fake Clerk). They are NOT production verification.

## Slice 7: per-row parity matrix and ports (VP-001 to VP-134)

The full row-by-row matrix is in [`PARITY_MATRIX_VP_001_134.md`](PARITY_MATRIX_VP_001_134.md): OHB status, remix status, the remix files (read, not guessed), the stand-in Chromium spec and the exact gap for each of the 134 rows. It replaces the older "essential tasks" view as the source of truth. No row claims production verification.

Ported in this slice (each with unit tests, a Chromium stand-in spec, an askKb entry and `npm run docs:studios` / `check:docs` clean):

| Rows | What | Main files | Spec |
|---|---|---|---|
| VP-106, 107, 108, 109, 114 | "Search and sharing" panel: search title, description, share title/description/picture, public or unlisted, branded 1200 x 630 share card and branded QR (downloads made in the browser) | `src/components/landingPages/publishPanel.js`, `src/lib/landingPages/enhance/shareAssets.js`, `netlify/edge-functions/page-meta.js` (`previewFacts`) | `tp13-publish-share.spec.js` |
| VP-044, 132, 134 (VP-042, 043 present, not browser-asserted per check) | "Check this page": must-fix and advice list, accessibility and layout audit, broken-asset probe, picture optimiser, speed measure | `src/components/landingPages/qualityPanel.js` | `tp14-quality-check.spec.js` |
| VP-040, 054 | Section visibility: device, personal link, personal value, date window | `editor/visibility.jsx`, `editor/visibilityRules.js`, `editor/showWhenBounds.js`, `enhance/ruleConstants.js`, `pages/VideoPage.jsx` | `tp15-visibility.spec.js` |
| VP-090 | After-send rules on lead forms | `enhance/sales.js`, `editor/formOptions.jsx`, `editor/components.jsx` | `tp16-after-rules.spec.js` |

Defect fixed: the server publish gate (`server/publishGate.js`) reported "The page has no sections" for every classic template page (clean, dark, hero, minimal, sales), so publishing one was refused. A classic page now passes through the gate with an empty report. Regression tests: `serverSlice3.test.js` and the Chromium `tp14` classic-page test (it fails with the fix removed).

Changed expectations (not weakened): the tooltip banned-claims list no longer bans "share card", "1200" and "png", because the share card now exists; it still bans claims of hosting. The Find My Brand limitation text now says the pictures are downloads made in the browser and not hosted.

### Rows left, with the exact blocker

- Migration files written and tested on a local Postgres 16 but NOT APPLIED: VP-105 custom slugs (`20261227000000_landing_page_slugs.sql`), VP-111 private pages (`20261227010000_landing_pages_private_visibility.sql`). Needs a migration that is not applied here: VP-035 private server-side drafts, the interactions table behind VP-078, 079, 088, 089, 091 to 096, 098 to 100 (no creating migration for `landing_page_interactions` exists in this repo), and `20261216090000`, `20261216110000`, `20261223100000`, `20261223110000` for schedule, expiry, revisions, revoked links and private profile.
- Needs a deployment: `netlify/edge-functions/page-meta.js` (link previews for VP-106 to 108), the `lead-capture` function, the discovery worker (VP-001 to 011 and 032 run against fixtures only).
- Needs a CDN or resizing host: VP-128 responsive images.
- VP-012 shared profile bridge: ported (see slice 9).
- Implementable but not done in this pass: all of these were done in slice 8 below (the matrix has the current status of every row).

Chromium (stand-ins only, NOT production): tp13 2, tp14 2, tp15 2, tp16 1, all passing; the earlier 30 specs were passing before this slice (see the Chromium sections above).

## Slice 8: the implementable rows that slice 7 left (VP-030, 031, 038, 039, 041, 064, 067, 068, 069, 071, 072, 074, 081..083, 110, 126, 133)

Ported from OpenHiggsBolt (read only, branch `claude/sleepy-carson-v83qg0`) with `puck` mapped to `editor`, `puckConfig` to `editorConfig` and `config.puck` to `config.editor`. Where OHB had no UI (VP-110, the library panel) the controls were written for this studio in plain DOM. Each batch has unit tests and a real-Chromium spec against local stand-ins (Vite dev server and the in-memory backend in `e2e/video-pages/support/`). **None of this was run against the deployed site, a live database or deployed functions.**

| Rows | What | Main files | Specs |
|---|---|---|---|
| VP-041, 126, 133 | Picture fit (cover / contain), focal point, shape; every content picture `loading="lazy" decoding="async"`; one global `prefers-reduced-motion` rule | `editor/imageLook.js`, `editor/components.jsx`, `editor/config.jsx`, `editor/extensions/*`, `styles/page-editor-profile.css` | `tp17-image-motion.spec.js` (2) |
| VP-064, 067, 068 | Questions asked over the video (choices or text, consent tick, pause), Picture-in-Picture button, speed and quality menus (quality keeps the place and the speed) | `interactive/cues.js`, `editor/QuestionView.jsx`, `editor/InteractiveLayer.jsx`, `editor/InteractiveFields.jsx`, `editor/playerControls.js`, `editor/PlayerControls.jsx` | `tp18-player.spec.js` (3) |
| VP-069, 071, 072, 074 | Steps, "only show when" boxes, progressive profiling (opt-in), qualification presets and the "Form and scoring" panel, lead magnet delivery (download button, booking button, scroll to a section) | `editor/components.jsx` (LeadFormBody), `editor/config.jsx`, `editor/formOptions.jsx`, `afterSubmit.js`, `components/landingPages/qualificationPanel.js`, `pages/VideoPage.jsx`, `templates.js` (`qualification` is now kept by `sanitizeConfig`) | `tp19-forms.spec.js` (3), `tp20-studio-tools.spec.js` |
| VP-081, 082, 083 | "Page type" filter on the design list (video sales letter, product demonstration, service proposal, one-screen, local, general) | `components/landingPages/pageTypeFilter.js`, `enhance/sales.js` (`categorizeTemplate`) | `tp20-studio-tools.spec.js` |
| VP-110 | "Embed on your website": responsive or fixed, shape, width, frame title | `lib/landingPages/embed.js`, `components/landingPages/embedPanel.js` | `tp20-studio-tools.spec.js` |
| VP-030, 031, 038, 039 | "Brand kits, saved sections and my templates" in the Design tab: first caller of `brandKits.js` and `library.js`; suggest a look from the saved profile | `components/landingPages/pageToolsPanel.js` | `tp20-studio-tools.spec.js` (suggest-a-look is unit-tested only, so VP-030 is not marked browser-verified) |

Things to know, stated plainly:

- **Library and kits** were local only in slice 8; slice 9 adds account sync (see below).
- **Scoring rules are not secret.** The public page is handed the qualification questions only (`publicQualification`), so the rules are never drawn or used there, but the page row itself is publicly readable, so the rule text travels with it. The panel's help text says to keep anything private out of it. A real split needs a private table (migration).
- **Picture-in-Picture** was checked against a stand-in browser API (headless Chromium offers no real floating window). The video in the player specs is an ffmpeg test clip.
- **Styles file.** The CSS the editor really loads is the root `styles/page-editor-profile.css` (imported by `editor/designCss.js`). `src/styles/page-editor-profile.css` is not imported by anything; the slice 4 note that OHB's CSS went there was wrong for what is loaded. New rules went into the root file.
- **VP-074 is a link, not a delivery service.** The download button points at an https file the owner hosts; nothing is emailed, stored or checked for existence.
- **Embed.** The share row's "Copy embed" still copies the older fixed snippet; the new panel is where the controls are.

Rows still not done, unchanged from slice 7: VP-012 (needs the shared profile bridge), VP-105 (custom slugs: migration and route), VP-111 (private pages: the database must refuse anonymous reads), VP-128 (responsive images need a CDN or resizing host).

## Slice 9: custom link names, private pages, account library, shared profile bridge

Ported from OpenHiggsBolt (read only). Everything is verified against stand-in services in Chromium (`tp21`, `tp22`), unit tests and a throwaway local Postgres 16; nothing was applied to any database or deployed.

| Row | What now exists | Honest state |
|---|---|---|
| VP-105 | `landing_pages.slug` (check, case-insensitive unique index, reserved names, backfill), server claim/refusal in `landing-pages-server.js`, Link name field, `/p/<name>` resolve plus canonical address, edge `page-meta` | Migration file NOT APPLIED. Before it is, the name stays in the page settings and the panel says so |
| VP-111 | `landing_page_is_private`, `landing_page_private_enforced()` and a rebuilt public-read policy; "Private" offered only when enforced | Migration file NOT APPLIED. Before it is, the option is hidden and a direct request is refused |
| VP-031, 038, 039 | `library` action (list/save/remove) over the owner-only table `landing_page_library_items`; panel pushes and pulls, merges with tombstones, falls back to this browser | Table already applied on the live database; the migration file here matches it and is idempotent |
| VP-012 | `src/shared/profileBridge` and `profileContext.ts` ported onto the Personalization saved-client store; saved-business picker and "Save to my clients" in "Page from a website (full profile)" | Remix has no Video Outreach campaign editor, so nothing here reads `window.__ovSharedProfile`; `enhance/sharedProfileContract.js` is the copied contract |

Rows still not done: VP-128 (responsive images need a CDN or resizing host), VP-035 and the interactions-table rows (no creating migration in this repo). Needs applying by a person: the two migrations above, then deploy the Netlify functions and edge function.

## VP-012 follow-up: fixes from the signed-in production QA (D2, D3, D4, D5, D7)

Made in this repo only (not yet ported to OpenHiggsBolt). Verified by unit tests and Chromium against stand-in services (`tp23-vp012-editor-profile.spec.js`, plus `tp22` and `tp11` re-run); NOT re-verified on production. No migration, no worker or environment change, nothing deployed.

| Defect | What changed | Honest state |
|---|---|---|
| D2 typed tagline / phone | "Save to my clients" now copies the approved phone, tagline, name, industry, address and description to the saved client's own fields on update as well as on create (`savedProfileStore.ts`; `ClientProfile.tagline` added), so the account record no longer reads them as empty. The review screen always offers phone and email and explains a rejected value instead of dropping it silently. | `validatePhone` already accepted `555-0100` and `+1 (555) 010-0100` (now covered by a test). The exact cause of the "rejected" phone seen in production could not be reproduced; the silent drop is what was fixed. The page apply path (hero headline, footer contact line) was already correct and is now tested end to end. |
| D3 Personalizer hub | The hub store lists the clients the Video Pages bridge keeps (`smartvideo_clients`, mirrored to `/api/personalization/business-profiles`) next to its own, and pulls the account copy once when the hub opens. Another owner's client is never shown; removing a client forgets it in both lists. | Reuses `src/shared/profileBridge`; no second store. Hub-only clients stay hub-only. |
| D4 empty profile | "Create draft page" warns first when nothing is approved (second press creates it anyway); the page title is the business name, else the website host, else "New page". | The design's sample wording is still what an empty profile gets; the warning says so. |
| D5 blocked Publish | A persistent message under the top bar lists why (server checks, schedule, sample content) and has an "Open Check this page" button that opens and runs that panel. | |
| D7 in-editor control | "Business profile" in the Design tab: search saved businesses, preview, tick facts, apply, switch, Undo, Refresh. Hand-edited text is kept unless "Replace text I edited by hand" is ticked. Choosing a business reads no website. | Applies text facts only; pictures, videos and quotes still need a rights or permission decision in the full-profile website flow. "Refresh" re-reads the owner's account copy; it does not start a new website read (that stays in "+ From a website (full profile)"). Hand-edit detection compares the page with the design's own text and with what the previous profile wrote; it is conservative. |

## Task 02: automatic business branding (ported from OpenHiggsBolt, read only)

Verified by unit tests and Chromium against stand-in services (`tp24-brand-apply.spec.js`); NOT production verification. No migration, deploy, worker or environment change. Remix keeps the page data on `editor/` (`editorConfig`, `config.editor`); OpenHiggsBolt uses `puck/`.

| Defect | State in remix before | What changed here |
|---|---|---|
| D1 hand-changed accent/font overwritten | Not present: no "apply brand" control and `applyBrandKitToRoot` always overwrote | `planBrandRoot` records what the brand wrote in `config.brandKit.applied` (sanitized in `configExtras.js`); the editor's Business profile box has "Apply brand colours and fonts", which asks before replacing a changed value; declining keeps it. `applySiteProfile` records it on page creation |
| D2 approved view only | Create-from-website already used the approved view | The new control builds the kit from `approvedView(approveProfile(...))` only (unit-tested: an unapproved font is not applied) |
| D3 secondary colour, text repair | Not present | `root.secondary` field, `--pk-secondary`, text colour below 4.5:1 on the page background replaced by the best of black/white |
| D4 accent 4.5:1 | Accent accepted at 3:1 | `brand.js` ported: primary colour kept and adjusted to 4.5:1. Two existing tests that pinned the old 3:1 colour were updated |
| D5 `--pk-on-accent` | Variable existed with a crude threshold; band/label CSS hard-coded white | Contrast-based `--pk-on-accent` (config.jsx, tokenFields.jsx); `styles/page-editor.css` band, icon box, step number, calendar and window highlights and `styles/page-editor/00-families.css` call-out bars use it, plus the secondary tint/footer rule |
| D6 hero/About picture | Not present | `profilePatch.js` proposes the best approved, rights-cleared picture for Hero and the first Text + picture section; `assetIntel.js` ranks the `hero` category for hero/gallery |
| D7 stock sample logo | Not present | `profilePatch.js` replaces a design's stock `/landing-art/` logo with the business name when no approved logo exists |
| D8 unreachable poster | Not present | `embedPlayer.jsx` drops a poster that fails to load; the play button stays |

Not ported: the OpenHiggsBolt per-design contrast tweaks in `02-lead`, `03-reach`, `05-spark`, `06-mono`, `08-local` and the other design stylesheets (earlier accessibility work, not Task 02; remix design CSS left as it is).

Task 02 requirements checked against remix: saved profile supplies branding (create-from-website, saved-profile picker, editor control); logos (existing `logos.js`: approved only, preview, replacement, name fallback); colours (above); imagery (existing ranking, duplicate detection, rights filter in `approvedView`; hero/about fill added); fonts (`brandFonts.js` mapping to the licensed list, unchanged); nothing in branding touches customer content, sender buttons/links/phone/email (`restoreSenderOwned`, unchanged) or videos. Still unverified: the published `/p/` page against the editor for the new secondary colour (render path shares `editorConfig`, not browser-compared), and everything on production.


## Task 03: automatic website-to-Video-Page creation (VP-013, VP-014, VP-030, VP-032), ported from OpenHiggsBolt `1c94db94` (read only)

**Honesty rule.** Everything below ran in unit tests and real Chromium against STAND-INS (`e2e/video-pages/support/backend.js`: a fake discovery worker, a fake Supabase REST server in front of the real data layer and the real publish gate, dummy Clerk). It is NOT production verification: no live Beam/Scrapling worker, Clerk sign-in, Supabase RLS, hosted pictures or paid AI was used. No migration, deploy or environment change. Remix keeps the editor on `editor/`, `editorConfig` and `config.editor`.

**Already present in remix (not rebuilt):** Create from website with review and approval (`discovery/websitePageModal.js`), saved-business reuse without a crawl (`discovery/savedProfilePicker.js`), the 77 designs and the deterministic matcher (`templateMatch.js`, `templateRecommend.js`), page population (`applySiteProfile.js`, `profilePatch.js`), the editor Business profile box with Refresh that never polls (`components/landingPages/businessProfilePanel.js`, hand edits kept through `manualPaths`), conflict detection (`pageVersion` / 409 `STALE_PAGE`), the server publish gate.

| # | Gap | State in remix | What changed here |
|---|---|---|---|
| G1 | Only four goals | Same as OpenHiggsBolt, and the website dialog had no goal list at all | `enhance/objectives.js` (one table) ported; `templateMatch.js`, `templateRecommend.js` (goal bonus from what a design can show; video goals count video-first designs only when a video exists), `pageHeadlines.js`, `brand.js`, `createFrom.js` read it; the website dialog gets "What is this page for?" (nine goals; `bookings`/`awareness` stay as aliases), three recommended designs per goal and a "Choose another design" list holding every other editable design |
| G2 | Create-from "Saved business" ignored the picker's owner | Not applicable: remix has no `CreateFromPanel`; its saved-business picker already receives `ownerId` | none needed |
| G3 | Website-made pages could publish made-up sample content | Same gap; the confirmation was client-only | Pages made from a website carry `config.publish.samplesOk = false`; with it `sample-content` and `placeholder-text` are critical in `qualityGate.checkPage`; `server/publishGate.js` and the Check this page panel pass `samplesStrict`, so the server answers 422 `PUBLISH_BLOCKED` for every caller. "Publish anyway?" in the studio saves `samplesOk: true`; pages with no setting keep the old warning; `sanitizePublish` keeps the boolean |
| G4 | "Apply selected" ticked an owner-edited hero headline | `buildProposals` ported with `original` (adds the warning and leaves it unticked). Remix's editor box already keeps hand-edited text (`manualPaths`, shown as "kept, you edited it" before applying) so its flow was not wrong; the option is there for callers that use `defaultSelection` | `profilePatch.js` |
| extra | A read still running when the owner picked a saved business could replace it when its answer arrived | Real defect found by the stand-in spec | `websitePageModal.js` cancels the read and ignores later states until a new read is started |

Not ported because remix has no counterpart: OpenHiggsBolt's Puck-specific `PageEditor` and `BusinessProfilePanel.tsx` props.

**Verification (stand-ins; NOT production).** `e2e/video-pages/tp25-site2page.spec.js`: saved business reused with zero discovery requests; all nine goals selectable, three designs each, at least three different top-three lists, every editable design reachable; expired offer, unapproved and unlicensed pictures, unapproved quote and video absent from the saved page and the public HTML; decline leaves a draft, accept publishes and records `samplesOk`; direct API 422 then OK, and a page with no setting still publishes; no requests in 6 s with the profile box open; hand-edited headline kept; late answer ignored after switching business; no sideways scroll at 390 and 1280 px. See the commit record for the full-suite counts.

**Remaining deployment dependencies.** Live Beam/Scrapling worker (saved-business reuse needs none; a first read does), real Clerk, Supabase RLS, hosted media. No migration: `publish.samplesOk` lives in the existing config JSON.


## Task 04: personalised Video Page messaging for one prospect (VP-015, VP-016, VP-045, VP-046, VP-047, VP-048, VP-053), done natively in remix


**Isolation port (from OpenHiggsBolt).** `fillTokens` (and the `page-meta` edge preview) now also fill `{x}`, `${x}`, `[x]`, `%X%`, `<<x>>` and `*|X|*` plus aliases (first_name, business_name, sender_name, ...) and never leave an unresolved placeholder: missing values read "there", "your business", "your industry", "what you offer" or "our team" (so "Hey {{firstname}}," is "Hey there,", not "Hey ,"). Prospect-value scrubbing, CTA link rules and `tokenSweep` are unchanged.
**Honesty rule.** The proofs below ran in vitest and in real Chromium against STAND-INS (`e2e/video-pages/support/backend.js`: in-memory database, fake Clerk, no discovery worker). They are NOT production verification. The Netlify edge function `page-meta.js` does not run under Vite, so its head and cache behaviour is proven by unit tests that call the handler directly, not in a browser.

**Already present in remix (not rebuilt):** per-contact variants and the server resolver (`enhance/variants.js`, `server/contactVariant.js`, the `contact` action, which already answers `Cache-Control: no-store` and allow-lists tokens), Task 02 branding (logo, colour, hero), headline and description generators for the owner's page, the Prepare a campaign flow, and revoke/stale handling.

| # | Gap found | What changed |
|---|---|---|
| P1 | A prospect value containing `{{x}}` (e.g. a company typed as `Acme {{secret}}`) came out of `fillTokens` with the braces intact, and bidi override characters passed through | `fillTokens` cleans every value and fallback: braces, accent marks, control and bidi-override characters removed; RTL, emoji and quotes kept (the renderer escapes them) |
| P2 | `{{sender}}` and `{{brand}}` never resolved on editable pages (`useTokens` passed the page as a third argument that `fillTokens` ignores), so "made by {{sender\|me}}" always read "me" | `useTokens` now reads the sender and brand name from the page's public settings (never the private business profile); a prospect can never set them |
| P3 | A token typed in alt text, a section label, a form label or a table heading was shown raw (several components print those props without the token filler); the tab title was the raw page title | `tokenSweep.js` fills or empties any remaining `{{...}}` in text, alt, aria-label, title, placeholder and button values of the rendered page and keeps watching; `VideoPage.jsx` fills the tab title |
| P4 | Button text from a variant only reached a `CtaBar`; most designs have none, so it fell back silently | `applyVariantToPuck` writes the words to the CtaBar, else the Hero's first button, else the Hero form button, else the menu button. The link is never touched |
| P5 | The generated personal headline was "Ann, a video for Acme" and nothing used the industry, an approved service or the sender | `personalCopy` (fixed formulas, no AI, no claims) gives "Hey Sarah, we created this video specifically for Sunshine Dental.", a description naming the sender and one approved service, and optional button text, each with a fallback for every missing fact. Ticked in Prepare a campaign ("Add button text for each business", off by default). The business's own saved tagline still wins for the description |
| P6 | `safeUrl` checked only the first letters of a link | It now parses with the URL API: javascript:, data:, vbscript:, links that do not parse and links with control characters are dropped |
| P7 | Only a token preview existed in the editor, not the prospect's variant | "Preview as this prospect" (Review in Prepare a campaign, `prospectPreview.js`): the saved design plus that prospect's public tokens and approved variant, unapproved pictures stripped, the private profile removed, read-only and before saving |
| P8 | The edge function marked a personal link `public, s-maxage=60` | A link with `?c=` or a person's own values (`?firstname=`) is `private, no-store` and `noindex`; its head is the page's generic, token-free copy |

**Verification.** `src/lib/landingPages/__tests__/task04Personalise.test.jsx` (copy and fallbacks, value cleaning, URL checks, button text without link change, token sweep, preview isolation, server and edge isolation, no-store). `e2e/video-pages/tp26-personalise.spec.js` (Chromium, stand-ins): select two businesses, review the sentence, preview as the prospect before saving (nothing stored), approve and save, reopen and see "Approved and saved", public routes for each prospect and the generic link (own headline, description, button text, logo and title; the sender's booking link unchanged on every page; the page's video present; no raw token in the HTML, alt text, labels or tab title; prospect A absent from prospect B's HTML and JSON answers; the answer is `no-store`), hostile values (HTML, script, braces, quotes, 400 characters, emoji, RTL) rendered as escaped text, `javascript:` and `data:` links refused by the owner API, the owner's saved page not rewritten, and zero discovery requests from the owner flow and from every public view.

**Not verified / remaining.** The edge function in a real Netlify runtime, a shared CDN's behaviour with the headers above, real Clerk, Supabase RLS and the database's contact-row size limit (the 6 KB variant cap and the 8 KB row cap are unit-tested). No AI copy, scoring, segmentation, conditional rules or recording were added.



## Tasks 05 and 06: personalised video, content, publish, leads and booking (done natively in remix)

**Honesty rule.** Everything below ran in vitest and in real Chromium against STAND-INS (`e2e/video-pages/support/backend.js`: in-memory database, a re-implementation of the lead route built from the same `logic.ts` helpers, fake Clerk, every external host answered locally or refused). It is NOT production verification: no real YouTube/Vimeo/Wistia player, Calendly, Supabase RLS, Netlify edge function, deployed `lead-capture` function or email. No migration, deploy, key or paid service. Remix keeps the page on `editor/`, `editorConfig` and `config.editor`.

**Reconciliation.** Already working and left alone: the single video player and its Embed/HLS/native paths, posters, the thumbnail designer hand-off (`thumbContext.js`, `ImageField.jsx`: the previewed prospect's business name and logo, a video frame, upload, earlier thumbnails), per-contact variants and the server resolver, offer windows (server and client), approved-only catalog and offer sections, quality gate, publish/unpublish, 409 STALE_PAGE, existing autosave, rate limit and email-key de-duplication in `lead-capture`.

| Item | State before | What changed |
|---|---|---|
| A VP-049 video types | Broken/incomplete: a variant video was accepted only when it ended in a video file extension, so YouTube/Vimeo/Wistia were silently dropped | `sanitizeVariantVideo` (variants.js): direct https files (mp4, webm, mov, m4v, m3u8) and the three providers (rewritten to the canonical watch address, played only by the existing embed player); plain http, credentials, `javascript:`/`data:`, a provider address that is not a video are refused |
| A unapproved video | Exact-URL match only | A video the profile lists as unapproved is also matched by identity (`youtu.be` = `watch?v=`) |
| A previous prospect's video | The player kept `started`, once-per-video analytics marks, an earlier error and the CTA state when the video changed | `VideoPlayer` resets them when the source changes and re-mounts the `<video>` |
| A error state | Only HLS had a failure message; a native video that failed showed a dead player | Every `<video>` failure shows "This video could not be played." with an "Open the video in a new tab" link (embeds already had "Watch it on YouTube") |
| D ended offer | Hidden by the page after the contact was sent | The server (`getContactVariant`) no longer sends an ended variant offer; the page check stays |
| E unsaved changes | "All pages" asked; closing the tab did not | `beforeunload` guard while there are unsaved edits (one guard at a time) |
| H leads | The page branch of `lead-capture` had no hidden-field check, no server-side required check and no explicit retry id | Hidden field `data-pk-hp` (no name, never in the answers) sent as `signals.hp`, dropped by the function (answers like a person); `pageRequiredProblem` checks the matching form's required boxes ("Please fill in: Name."), a question answer or sign-up button that matches no form is not judged; `source.submissionId` (one id per press of Send, kept 10 minutes) makes a retry with edited answers a duplicate. No migration: stored in the existing `source` JSON |
| I booking | Calendar iframe had no fallback when a booking page refuses framing | A plain "Open the booking page" link always sits under the frame; links with `user:password@` are refused by `safeUrl` and the booking helper |
| J buttons | No table of the eight button kinds | `enhance/ctaKinds.js`: Book a call, Request a consultation, Get a quote, Contact us, Visit website, View offer, Call business (`tel:`), Send email (`mailto:`) with owner label and validated destination. NOT wired to a new picker in the editor: the existing button boxes (label + link) remain the UI and are checked by `safeUrl` at render and by the publish gate |
| G mobile | The "Leadiq" design reserves room for ONE hero button under the form; two or more covered the Send button on desktop | `01-leadiq.css` grows the form's padding per extra button. Other designs were not audited one by one |

**Verification (stand-ins; NOT production).** `src/lib/landingPages/__tests__/task05Video.test.jsx` (video types, hostile addresses, unapproved by identity, player reset and error link, server: two prospects, ended offer, unapproved video; the eight button kinds and unsafe destinations; thank-you rules). `src/test/lead-capture-handler.test.js` drives the REAL `supabase/functions/lead-capture/index.ts` handler (only its two Deno import lines pointed at a stand-in client): owner and page, required validation, honeypot, double submit and retry, unpublished/unknown/expired pages, owner-only list. `e2e/video-pages/tp27-content.spec.js` (prospect A/B videos in the same tab, play/pause/volume/fullscreen API, ended offer absent, unapproved video absent, YouTube facade with no provider request and a clear failure with a link, 390px, unsaved guard, save and reopen). `e2e/video-pages/tp28-publish-leads.spec.js` (draft not public, publish gate refuses a script link, publish, public view without sign-in, buttons `tel:`/`mailto:`/booking, lead stored for the right owner and page, hidden-field signal and submission id sent, double click stored once, thank-you booking button, server refusal and honeypot, owner Leads tab, another owner and anonymous see none, update, unpublish -> 404 with the row and owner kept, two businesses isolated, 390px).

**Not verified / remaining.** The deployed `lead-capture` function and Supabase RLS (the handler test uses a stand-in database that applies the owner rule itself); a real YouTube/Vimeo/Wistia player (only the facade, request silence and failure path were run); Netlify `page-meta` edge function for a prospect link (unit-tested earlier, not re-run in a browser); thumbnails saved as the og image were not re-driven (the designer hand-off is existing code); the owner flow that writes a prospect's video (Prepare a campaign) still accepts only what `sanitizeVariant` allows, now including the providers but with no new picker; the eight-button validator has no editor UI; other designs may have hero-button layouts like the one fixed in Leadiq.

**Remaining deployment dependencies.** Deploy the `lead-capture` edge function (index.ts + logic.ts) so the hidden-field, required-box and submission-id checks apply; deploy the Netlify functions. No migration needed. Real Calendly/Cal.com/Google booking pages and real provider players must be checked once on production by a person.

## Task 05/06 port from OHB (`fe8cbc3c`, read only): content, thumbnails, preview, button kinds and the lead form client

Ported only the gaps left by the native remix pass above. Evidence is vitest/jsdom plus real Chromium against STAND-INS (`tp29-content-ui.spec.js`: in-memory database, fake Clerk, stand-in storage and lead route; no real YouTube/Vimeo/Wistia player, Supabase RLS, hosted storage or Netlify edge). NOT production verification.

| Item | State before in remix | Result |
|---|---|---|
| 1 Prospect offer | Overwrote the sender's bottom-bar text; a date-only end ended at the start of the day | Ported: its own "Offer from <business>" `ProfileCards` section after the hero (description, terms, price, discount, https link, end instant); the sender's text is untouched; `endInstant` (date-only = end of day); ISO `validUntil` kept by `profileBlocks.js`; ended offer removed by the existing `applyOfferWindows` and by the server |
| 2 Thumbnails step | Missing (only the shared designer hand-off for one page poster) | Added to Personal links > Prepare a campaign: existing personalised styles via the thumbnail bridge (`personalThumbnails.js`), prospect business name + approved logo + a frame of their video file, or an uploaded picture; per-prospect preview; stored through `uploadMedia`; saved as `variant.poster`; own upload replaces a made one; Remove. YouTube/Vimeo/Wistia: the owner is told the provider's picture shows. The page's sharing card is unchanged (generic). The 29 styles that need no per-prospect QR link are offered (the QR style needs a link per prospect) |
| 2b Videos step | Library list only | Per contact: pasted https file or YouTube/Vimeo/Wistia address (validated with `sanitizeVariantVideo`, reason shown), upload, library pick |
| 3 Products/services, poster, approvals | Name and description only; the page poster showed over a prospect's own video; unapproved videos matched by exact address | `card` keeps picture, published price (only with a source) and approved link (`linkApproved`); filled into the design's picture-card section first; `posterForVariant`; `unapprovedAssetUrls` covers `profile.videos` and matches embeds by provider+id; a prospect's saved thumbnail beats the contact's general picture token (`page.variantPoster`) |
| 4 Preview as | Prepare a campaign had "Preview as this prospect"; the editor's Preview as showed names only | Editor Design tab: read-only "Show this prospect's own page" using `previewVariantFor` + `applyVariantToPuck` + `applyOfferWindows`; the editor stays mounted (hidden); same video, thumbnail and offer as the public page in Chromium |
| 5 Button kinds picker | Validator `ctaKinds.js` only, no UI | `CtaKindFields.jsx` / `ctaKindPicker.js`: eight kinds in hero and text-and-buttons-card button rows and the bottom bar (`ctaKind` field + `resolveData`); kind fills the text (owner's own text kept), a destination that does not fit is cleared, inline error from `buildCta`; existing buttons are "Custom" and untouched |
| 6 Lead form client | Hidden field, submission id, required check already present | Consent tick when `page.config.consent.notice` is set (required, sent as `consent`), `leadErrorText` (required / consent / rate limit / invalid email / network), send guard, same rules on the email sign-up box and error text on the opt-in form; `submitPageLead` returns `status`/`code` and sends `consent` |

**Changed files.** `enhance/variants.js`, `enhance/campaign.js`, `enhance/profileBlocks.js`, `prospectPreview.js`, `personalThumbnails.js` (new), `leadErrors.js` (new), `editor/CtaKindFields.jsx`, `editor/CtaBarKindPicker.jsx`, `editor/ctaKindPicker.js` (new), `editor/components.jsx`, `editor/optinForm.jsx`, `editor/config.jsx`, `client.js`, `components/landingPages/campaignPanel.js`, `components/LandingPagesStudio.js`, `pages/VideoPage.jsx`. Tests: `task05ContentPort`, `task05ThumbnailsStep`, `task06ButtonKindsUi`, `task06LeadFormClient`, additions to `task05Video`; browser: `e2e/video-pages/tp29-content-ui.spec.js` (screenshots in `docs/video-pages/browser-results/tp29-*.png`).

**Not ported / differences from OHB.** The OHB React `PersonalThumbnails.tsx`, `CampaignPanel.tsx` and `PageEditor.tsx` do not exist in remix (vanilla DOM): the same behaviour was built into the existing panel and studio. OHB's `CTA_PRESETS` table is replaced by remix's own `ctaKinds.js`. No new template, editor or player.

**Not verified / remaining.** The real YouTube/Vimeo/Wistia players and the provider pictures; frame capture from a real hosted video needs the storage host to send CORS headers (a video or logo host without it is reported and left out, never faked); the deployed `lead-capture` function does not enforce consent (the page requires the tick and sends it; the server ignores it, so server-side enforcement is a separate deploy of the function); the optin (List Builder) form's own consent line is not added (error text only); the stand-in stores uploads as raw form data, so the made thumbnail's pixels were not decoded by the browser in the YouTube facade (the request for the prospect's own picture is asserted instead). No migration, key or paid call is needed.


## Task 06 browser-pass port (from OpenHiggsBolt `5935e93a`, read only)

Ported only the gaps. Evidence: vitest/jsdom (`task06BrowserPass.test.jsx`, `lead-capture-handler.test.js`) and real Chromium against STAND-INS (`e2e/video-pages/tp30-browser-pass-port.spec.js`, `tp29-content-ui.spec.js` TP29b updated for blur cleaning). Not production verification.

| # | OHB fix | Remix state | Result |
|---|---|---|---|
| 1 | Optin form, gate and EmailSignup send honeypot, consent and one submissionId | Page lead form had them; EmailSignup had consent but no honeypot; the List Builder form and its gate had neither | New `editor/leadGuards.js` (honeypot `website` off-screen, aria-hidden, tabindex -1; consent box when the page has a notice; `GUARD_KEYS` dropped from answers). `optinForm.jsx` (inline + gate) and `EmailSignup` use it; the honeypot and consent travel in the `onLead` meta (`hp`, `consent`) to `submitPageLead` (`hp` argument; global `[data-pk-hp]` read stays as the fallback). Stable `submissionId` was already present (`submissionIdFor`, same answers = same id) |
| 2 | Click-demo layer never hid on the inline form | Same defect | Tap or the "Show for" seconds hides it (`optinForm.jsx`); the gate already did |
| 3 | Typed phone rewritten per key press | Same defect (`storeDestination` in `onChange`) | `CtaKindFields.jsx` keeps the raw text and cleans on blur; `buttonHref` renders a raw or stored value as `tel:` / `mailto:` for Hero and button-card buttons |
| 4 | Bottom bar Call / Email typed value drawn as `#lead` | Same defect | `CtaBar` takes `ctaKind` and builds `tel:` / `mailto:` via `buildCta` |
| 5 | Preset fills a placeholder label | `Button` only | `PLACEHOLDER_LABELS` = `Button`, `Book a Free Consultation`; an owner's own label is kept |
| 6 | Server consent | Not enforced in `supabase/functions/lead-capture` | `pageConsentProblem` (`logic.ts`): refused (400, `code: CONSENT`) only for an explicit `consent: false` on a page whose `config.consent.notice` is set; no `consent` at all (old cached clients) stays accepted. Test in `src/test/lead-capture-handler.test.js` |

**Deployment dependency.** `supabase/functions/lead-capture` must be redeployed (not done here) for item 6; until then the page's own tick still blocks the send in the browser.


## Task 05/06 gap closure

| # | Gap | Change | Evidence |
|---|---|---|---|
| 1 | Owner could not choose which product/service details appear (VP-017/018/050/051) | `ProfileCards` props `showImage`, `showPrice`, `showDescription`, `showLink` (`'yes'`/`'no'`, default on, so existing pages are unchanged): radio fields in `editor/config.jsx`, honoured by `ProfileCards` in `editor/profileBlocks.jsx`, kept by `sanitizeProfileBlockProps` (only switched-off choices are stored), and prospect variants (`applyVariantToPuck`) write no hidden price/description/picture/link into such a section. Nothing is invented: values still come only from approved profile data. | `__tests__/productFieldChoices.test.jsx`; Chromium `TP29d` (price off, save, reopen, public page has no price) |
| 2 | Thumbnails step offered 29 of 30 styles | `loadThumbnailStyles` uses `outreachTemplates({ qr: true })`; `drawProspectThumbnail` takes `qrLink` and draws the QR style via the shared designer's `makeQrDataUrl` and `drawOutreachTemplate`; the panel passes the prospect's personal link (`?c=` id) (page link when there is no contact). No new template. | `task05ThumbnailsStep.test.js` (30 styles, personal link passed); TP29a selects `qr-card` |
| 3 | TP29a re-run to completion | Passed alone in real Chromium (stand-ins) after the changes; the first runs failed only on a cold Vite compile and a wrong port. On the http stand-in origin the QR style shows the note that a QR needs a secure link (the shared maker encodes https only); on https hosts it is drawn. | `tp29-content-ui.spec.js` TP29a, TP29d pass; vitest set 340 files / 5551 tests pass |

Commits: see `git log` on the branch (thumbnail styles, field choices, docs/e2e). No push, migration or deploy.

## Design layout audit

Task 06 item 7. Every one of the 76 editable Video Page designs was opened at 390px and 1280px in real Chromium against STAND-INS (`e2e/video-pages/tp31-designs-layout.spec.js`, results in `docs/video-pages/browser-results/designs-layout.json`; not production). Each page was seeded with a video, two hero buttons, the lead form, product and service cards and a booking bar. Checks: sideways scroll, clipped content, an element covering a button or field (`elementFromPoint` at the centre of each), tap targets under 36px (390px), the video fitting its column, and button text that is the same colour as what is behind it.

| | Before | After |
|---|---|---|
| Video only about 165px wide beside the form at 390px (family B "duo" 10 designs, family A "story" 10 designs) | 20 | 0 |
| Sideways scroll and cut-off sign-up band text at 1280px (local) | 1 | 0 |
| Gift title cut off at 1280px (neon) | 1 | 0 |
| Buttons with no fill, so white text on a white card or dark text on a dark page (form Send, hero and card buttons, booking bar), 53 designs | 106 design-viewports | 0 |
| Covered buttons, tap targets under 36px | 0 | 0 |

Cause of the invisible buttons: the app-wide "outline-only buttons" rule (`src/styles/outline-buttons.css`) also applied to public Video Pages (`/p/<slug>`), which blanked every page button fill. Buttons inside `.pk-page` are now exempt (the app's own buttons are unchanged). Phone layout: the "duo" and "story" heroes stack (video above the form) under 560px / 480px (`styles/page-editor/00-families.css`, `styles/page-editor.css`); local and neon have small rule changes. Not verified: real hosted players, real fonts and images, and other browsers.

## Workflows and server gaps

Evidence: real Chromium against STAND-INS (`e2e/video-pages/tp32-workflows.spec.js`, helpers in `support/workflows.js`; one test per workflow, each step a `test.step`), vitest (`task04Personalise.test.jsx`, `lead-capture-handler.test.js`). Not production verification: no real Supabase RLS, hosted storage, YouTube, Calendly or Netlify edge runtime.

| # | Gap | Result |
|---|---|---|
| 1 | Workflows A-E as one spec | **A** saved profile -> personal pages -> own video and made thumbnail -> products, services, offer -> save -> full reload and reopen; **B** publish -> public route -> the right prospect's video plays (currentTime moves, the other prospect's video never requested) -> 1280px and 390px without sideways scroll; **C** lead form on a personal link -> stored once for that page's owner -> confirmation -> the owner's booking address is requested from the new tab -> the other owner's page keeps its own lead; **D** edit a published page's headline in the editor -> public page shows it -> Unpublish -> public route says gone, the lead route answers 404, the owner keeps the page; **E** two prospects: own video, logo, name, offer, product, decoded thumbnail and lead (own contact id) with nothing of the other. |
| 2 | No business name gave no generated headline | `prepareVariants` now always calls `personalCopy`: "We created this video specifically for you." (with "Hey Sarah, " when the first name is known, "for <business>" when the name is known). Never empty, never a `{{ }}` token. Tests in `task04Personalise.test.jsx`. |
| 3 | Lead-capture judged an unmatched submission by nothing | Honeypot, consent and submission-id checks already run before the page lookup for every submission. `pageRequiredProblem` now also matches an answer by the form field's KEY (`NAME`, `email`), so a form-style post with other labels is judged by the same required boxes; a question answer or sign-up button (no overlap) is still accepted. Old clients without `consent`, `signals` or `submissionId` stay accepted (`lead-capture-handler.test.js`). **`supabase/functions/lead-capture` must be redeployed (not done here).** |
| 4 | Thumbnail pixels never decoded | The stand-in storage now unwraps supabase-js's multipart upload (`unwrapUpload` in `support/backend.js`) and serves the real file back. WF-E decodes both made posters in Chromium: 1280x720, not a single colour, a different pixel pattern per prospect (their business name is drawn by the existing style), identical on a second decode. The name itself is not read back (no OCR): the evidence is that the pictures differ between two prospects whose only difference is their name, frame and logo. |
| 5 | page-meta edge function never run | Run in Node (WF-B step B5) against the stand-in page data with a stub of the `Netlify` global; Deno and the Netlify edge runtime are not available here, so runtime behaviour (streaming, header merging with `_headers`) is untested. Result: og:title is the generic page title ("Video for you"), og:image is the page's generic poster, no prospect name, video, thumbnail or contact id in the HTML; a `?c=` response has `cache-control: private, no-store` and `x-robots-tag: noindex, nofollow`; a plain response has `public, max-age=0, s-maxage=60`. |

**Environment note.** On a cold Vite server the first lazy open of the studio can miss the 20 s picker wait; the spec retries once (`retries: 1`). Several Vite servers sharing one `node_modules/.vite` cache also force each other into reload loops, so run with a private `cacheDir`.

## Task 07 analytics port

Branch `claude/sleepy-carson-v83qg0` (not pushed). Same event kinds and payloads as OpenHiggsBolt (`view play progress_25/50/75 complete cta_click booking_click watch seek lead ...`, batch via `record_page_interaction`, component ids `embed-<provider>`, `button-<n>`, `purchase-<n>`, `booking-<n>`), so one contract serves both. Stand-ins are not production.

| Metric | Status in remix | What was done |
|---|---|---|
| Page views, unique sessions, plays, completion rate, button / booking / purchase clicks, funnel | Working | `performanceSummary`, `clickEvent`, `visitSession` already counted per visit from stored events. Funnel gained the booking-link click step (`FUNNEL_STEPS` `match`). |
| Milestones 25/50/75/finished | Repaired | A seek credited every milestone it passed. New `enhance/watchProgress.js` (ported): credit only playback that walked over a mark; finished counts only after 75% (or unknown length). Native and YouTube/Vimeo/Wistia paths. |
| Seek / pause / reload / duplicate once | Repaired | Player `once()` also keeps sent kinds in sessionStorage (`vp-f-<pageId>`); visit events are sent at once so a reload cannot lose one that the player will not resend; events carry an `eventId` the database de-duplicates. |
| Hidden tab | Repaired | Hidden tab restarts progress and credits nothing. |
| Embedded video watch / seek | Repaired | The player sent `embed_watch` / `embed_seek` as a string and `VideoPage` dropped them; now stored as `watch` / `seek` with `embed-<provider>`. Plays and milestones of an embed also carry the player id. |
| Video by player | Implemented | `analyticsModel.playerReport` + a table; a played player that never reported its position says "progress unavailable", never zero. YouTube/Vimeo/Wistia: only play, time and end are used; none was run against the real provider. |
| Owner not counted | Repaired | New `owner` action in `landing-pages-server.js`; `VideoPage` asks it only when a Clerk token exists; the `events` action also ignores a signed-in owner. Editor preview already used the `preview` flag. |
| Leads | Repaired | `lead-capture` (page branch) now writes the server-only `lead` row in `landing_page_interactions` after the lead row was stored, with the visit `session` and contact id, idempotent by submission id (`event_id lead-<submissionId>`); refused, duplicate, bot and failed submissions write nothing. The browser counts a lead only when the server answered `stored: true`. Dashboard counts leads from those events and falls back to the stored `video_leads` count only when the events are unavailable. **Lead-capture must be redeployed**; leads stored before that deploy have no event. |
| Funnel lead step, per-link "form sent" | Implemented | Come from the `lead` events above. |
| Per-link activity | Implemented | `contactEngagement` / `engagementWords` in the Contacts tab: about the LINK, never "Maria watched". |
| DNT / consent, sendBeacon | Working | `consentMode`; delivery is `fetch` with `keepalive` (no `sendBeacon`; same effect on page hide). |
| Interaction order | Repaired | Consumers sort by `ts` ascending (the server read is newest first). |

**Migration.** `supabase/migrations/20261228000000_landing_page_interactions.sql` (idempotent, owner-only by RLS with no client policy; copied from the OpenHiggsBolt port file and checked against remix's own `record_page_interaction`, which already lives in `20261216090000_landing_page_schedule_expiry.sql`). Production already has the table; NOT applied.

**Not covered / dependencies.** Real Postgres, RLS, Clerk, deployed functions; the lead-capture redeploy; the anonymous coarse `record_page_event('lead')` RPC still accepts a browser-sent lead into the old coarse totals (the dashboard no longer uses it). Muted autoplay counted as a play (fixed, see Task 08 gaps).

Tests: `task07Analytics.test.js`, `task07Public.test.js`, `task07Server.test.js`, `lead-capture-handler.test.js`, updated `videoSlot` / `embeddedVideos` / `analyticsStored`; browser `e2e/video-pages/tp33-analytics.spec.js` (Workflows C and D), `tp08` lead-event expectation updated.

## Task 07 security

Owner isolation and public-ingestion review, remix side. Details: `docs/video-pages/SCHEMA_CONTRACT_REMIX.md`; tests `src/lib/landingPages/__tests__/securityIsolation.test.js` (in-memory multi-owner database, REAL `handle()` and data layer, not RLS) and `src/test/lead-capture-handler.test.js`.

- Same result as OpenHiggsBolt for B-versus-A, signed-out, personal-link and non-live-page probes; found and fixed here: lead-capture accepted private pages and stored invented contact ids, heat samples bypassed the server, and the lead count was browser-written (forgeable). The lead count is now written by lead-capture with the service role; heat goes through a new `heat` action of `landing-pages-server`.
- No migration written here: the shared database gets one canonical hardening SQL from OpenHiggsBolt (`docs/video-pages/pending-migrations/`). Deploy lead-capture and the web app before applying it.
- Remaining: browser `recordPageEvent` still uses the anon RPC for non-lead kinds (needs a server action if that RPC is removed); real RLS and production grants not exercised here.

## Task 07 bulk port (selection, links, per-link controls)

Equivalent of the OpenHiggsBolt Task 07 bulk work, done natively on remix's own panel (`campaignPanel.js`, `contactsPanel.js`), not copied blind. Evidence: vitest (`enhanceBulkSelection.test.js`, `serverRegenerateLink.test.js`, existing `campaignPanel.test.js`) and real Chromium against STAND-INS (`e2e/video-pages/tp34-bulk.spec.js`; not production: no real Supabase RLS, Clerk or hosted storage).

| Requirement | State before | Result |
|---|---|---|
| Choose many saved businesses, Lead Finder results, imported contacts, CSV | Working (Task 09: `customerSources` loads saved clients and Lead Finder leads; the existing CSV importer fills the same list) | Reused, unchanged |
| Duplicates and invalid rows left out with a reason | Missing (already-contacts were silently hidden; same website or name in the list were both added) | Implemented: `screenProspects` (same website host, same name, already a contact, no name), each listed under "Left out" with the reason |
| Ready vs needs information | Incomplete (only shown after contacts were added) | Implemented before adding: each business shows Ready or "Needs information: approved picture"; nothing is scraped |
| One page, many people, no duplicate page records | Working (contact-variant system, sender button and booking kept, manual edits kept) | Reused; tp34 checks the page row count is unchanged and the sender's booking, checkout and plain button survive on every link |
| Progress counts | Incomplete (two separate counters) | Implemented: `5 selected · 5 ready · 5 completed · 0 need attention · 0 failed` |
| Cancel, resume, retry, 5 in flight, batches of 1/5/30/100 | Working (tp09 30-business run) | Reused; unit test covers 1, 5, 30 and 100 with a retry that never repeats a success |
| Copy one link, turn one off or on, generic page on a turned-off link | Working | Reused; status text per contact added |
| Preview a link | Incomplete (only inside the campaign table) | "Preview" in the contact list |
| Copy all links, status export (name, business, link, status, no e-mail) | Missing | Implemented (`linksText`, `linksStatusCsv`); a turned-off link is left out of Copy all |
| New link for one person (old link dies, others untouched) | Missing | Implemented: server action `regenerate` (new opaque id, same fields and approved page, old row deleted after the new one is written), client `regenerateContactLink`, "New link" button. Past view counts stay with the old id |
| Unpublished page resolves to nothing; no contact data in the URL | Working | Reused (`?c=` is an opaque 12 character id) |

Stand-ins, tests and files: `src/lib/landingPages/enhance/campaign.js`, `server/contactVariantAdmin.js`, `client.js`, `netlify/functions/landing-pages-server.js` (new `regenerate` owner action), `e2e/video-pages/support/backend.js` (stand-in accepts `regenerate`), `__tests__/helpers/fakeLandingDb.js` (`delete` added). No migration. Deploy dependency: the `landing-pages-server` Netlify function must be redeployed for New link.

## Task 08 Scrapling contract port

`src/lib/landingPages/enhance/businessProfile.js` `httpsUrl` and `src/features/personalization/shared/personalization/beamProfileContent.ts` now match OpenHiggsBolt: https only, no embedded credentials, no loopback/private/internal hosts, no throw on non-array `products`/`services`, string `social_profiles` ignored. 30 contract tests ported (old, new, partial, garbage and hostile worker shapes). The full field table is in `docs/video-pages/SCRAPLING_CONTRACT.md` (copied from OpenHiggsBolt). Known gap (R4 in that file): `discoveryBeamPoll.ts` still drops the worker's `usage` and `blocked_reason`; nothing crashes, the "site blocks automated access" reason is just not shown.

## Task 08 gaps

**R4 (Scrapling).** `discoveryBeamPoll.ts` `normalizeBeamResult` now carries the worker's `usage` (camelCase counts, `undefined` when absent or garbage) and `blocked_reason` (`blockedReason`: plain text, control characters removed, 240 characters) into the stored discovery result; `BeamDiscoveryResponse` gains the two optional keys. When a failed job has a `blocked_reason`, both discover-assets routes store `errorCode: DISCOVERY_SITE_BLOCKED` and the message "This website blocks automated access ... You can also type your business details in by hand", which the existing discovery error area shows (React text, escaped; the raw worker text is not shown). Old worker shape and garbage values are tested in `scrapling08Contract.test.ts`.

**Autoplayed muted video is not a play.** Loading is not a play; only genuine viewing counts. New `src/lib/landingPages/enhance/playIntent.js`; used by the page player in `editor/components.jsx` and the template player in `render.js`. With autoplay on, nothing is recorded (no `play`, no 25/50/75, no complete, no video-analytics player state) until the visitor's first press, key, touch on the player or its controls (play/pause, seek, fullscreen) or turning the sound on. That interaction records the `play` (still once per visit, same dedupe) when the video is already running, and resets the milestone walker so milestones count only playback that walked past them afterwards. No autoplay: unchanged. Editor preview records nothing (unchanged). Embedded YouTube, Vimeo and Wistia never autoplay (they start only when the visitor presses the picture), so their play is already a gesture and is unchanged. Do Not Track, hidden-tab and owner rules are untouched. Tests: `src/lib/landingPages/__tests__/autoplayNoPlay.test.jsx`; browser check "Workflow C2" added to `e2e/video-pages/tp33-analytics.spec.js` (stand-ins only, not production verification). Known limit: a programmatic `video.play()` with no gesture on a non-autoplay page still counts as before.
