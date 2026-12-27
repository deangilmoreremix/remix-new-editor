# SmartVideo Pages and SmartVideo Outreach: existing-feature audit (Phase 1)

Scope: Video Pages and Video Outreach only, in `remix-new-editor` (RNE) and `OpenHiggsBolt` (OHB).
Method: static code reading and grep of both repositories on 2026-12-10. Nothing here was run against a deployed
worker, so no row below is "production verified". "Working" means the code is present and has tests or clear UI wiring.

Status words: **Working** (existing and working), **Not connected** (existing but not connected), **Enhance** (existing but
requires enhancement), **Missing**.

## 1. Facts that change the plan

1. **The Scrapling worker source exists only in OHB** (`services/scrapling-worker/`, Beam pod `smartvideo-personalization-discovery`).
   RNE has no worker source and no Beam client for it. OHB's own port guide says "the shared worker is deployed from
   OpenHiggsBolt". The brief says the shared backend is deployed from RNE. These two statements disagree and need a decision
   before any worker work (see section 7).
2. **RNE's deep scan has no server behind it.** The research card sends `depth` and a cancel call, but RNE's
   `discover-assets` route ignores `depth` and has no cancel route. A deep scan quietly falls back to the quick engine, and the card says so.
3. **No sync mechanism exists between the repos.** OHB's `apps/video-outreach` is a hand-ported snapshot of RNE's studio. It lacks 12 newer RNE
   outreach modules (face, hand, pose, gesture, live coach, reframe, speech pauses, web fonts, vision, prospect retry).
4. **Both apps share one Supabase project.** Migrations and edge functions must be applied once. OHB calls RNE's `lead-capture`
   function, so changing that contract can break OHB.
5. **Research data is browser-only in RNE.** Profiles, approvals and testimonial permissions live in localStorage with an IndexedDB
   backup. No Supabase table holds business profiles, prospects or campaign approvals. The research cache key excludes the user.
6. **Landing-page analytics skip consent.** Landing-page events and heatmaps ignore Do-Not-Track and consent mode, which the `/watch` analytics do apply.
7. **Video Pages does not read the research profile.** Nothing in `src/lib/landingPages` imports it.

## 2. Shared discovery, business, asset and brand intelligence (phases 2 to 5, 26)

| Item | Status | Evidence |
|---|---|---|
| Saved profile and cached discovery | Working (browser only) | `src/lib/outreach/research/store.js`, `profile.js` (`cacheSatisfies`); server `discovery_jobs.cached` |
| Fetch, Cheerio, JSON-LD, Open Graph, sitemap, Crawlee, browser render | Working | `netlify/functions/_personalization/src/server/{fastDiscovery,staticDiscovery,sitemapDiscovery,crawleeProvider,pageSignals,browserDiscovery}.ts` |
| Scrapling in RNE | Not connected | RNE only borrows ideas (`robots.ts`); no provider, no Beam client |
| Quick, deep and complete modes | Enhance | picker exists; server ignores depth |
| Progress, partial results, retry | Working on the client | `research/client.js`, `runner.js`, `state.js` |
| Server cancel and checkpoints in RNE | Missing | OHB's worker has them; RNE has no route |
| Limits, throttling, robots.txt | Working for the enrichment engine; not seen on the discover-assets crawl path | `businessEnrichment/*` |
| SSRF and redirect protection | Working | `discoverAssets.ts`, `createSsrfGuard`, client `safeUrl` |
| Worker version check | Missing | worker reports `version="1.0.0"` and no build id; deploy script only checks `/health` |
| Worker usage, quota, ratings, events | Missing | not in `services/scrapling-worker` (only a `faqs` field and `structured_facts.py`) |
| Profile model with source and provenance per fact | Working | `research/profile.js` (`vo-public-profile/1`, `sourced()`) |
| Profile fields: industry, description, history, differentiators, team, reviews, ratings, events, CTA, booking and purchase links | Missing | not in the profile schema |
| Per-fact "verified" or "stale" status | Missing | only provenance, `inferred` flag and freshness |
| Profile shared by Pages and Outreach | Missing | no import from landingPages |
| Account-scoped profile storage in Supabase | Missing | browser storage only |
| Asset discovery and classification | Working on the server | `discoveryAssetFilter.ts`, `autoPlacementEngine.ts` |
| Asset ranking, hashing, transparency by pixels, BG0 cut-out | Missing in RNE | `hash-wasm` is not an RNE dependency; transparency is guessed from the file extension |
| Rights and approval before public use | Enhance | browser-only `approved`/`overrides` and testimonial permission |
| Brand Kit, Fontsource, font loading | Working | `research/brand.js`, `webFonts.js`, `thumbnail.js` |
| Matching a discovered font to an available family | Enhance | allow-list only |

## 3. SmartVideo Pages (phases 6 to 12, 23, 24)

| Item | Status | Evidence |
|---|---|---|
| page editor, templates, picker, My Pages | Working | `src/lib/landingPages/editor/*` (alias `@page-editor/core`), 76 designs, 49 test files |
| Create from existing video, from Outreach prospect | Working | `sourceRegistry.js`, `ingest.js`, `lib/outreach/landingPage.js` |
| Create from business profile, brand kit | Enhance | `customerProfile.js` patches only name, logo, accent, links |
| Create from website | Enhance | only already-scraped data; no paste-a-URL flow |
| Create from product, service, published offer | Missing | no product or service entity; `offer` is only a token |
| Generate sections from a business record | Missing | no product gallery, hours or locations components |
| Template recommendation and industry fallback | Missing | no scoring; `pc-*`/`pd-*` names are an informal grouping |
| Automatic branding and asset assignment | Enhance | accent and logo only; fonts, hero and galleries are manual |
| Desktop, tablet, mobile preview; undo and redo; section duplication | Not verified | probably editor defaults; no custom code |
| Autosave, draft recovery, version history | Implemented and tested (jsdom, real studio code) | a draft page saves itself 2.5 s after the last edit, with retry; a live page never autosaves (its edits stay a local draft until Save/Publish); unsaved edits are offered back after a refresh; the last 20 saves are kept in this browser's IndexedDB with Restore. **Per browser, not synced**; a server-side history needs a table and migration that is not written. `pageDrafts.js`, `autosave.js`, `LandingPagesStudio.js`; 16 tests |
| Reusable sections and user templates, conditional sections, image cropping | Missing | |
| Pre-publish quality checks | Missing | only a sample-content confirm |
| Per-contact personalization with whitelisted tokens | Working | `landing_page_contact_tokens` RPC; no leakage between contacts |
| Business variants and a master design | Missing | same page with different token values |
| Interactive video on `/watch` (timed CTAs, hotspots, chapters, clickable transcript, path choices, fullscreen) | Working | `publish/interactivePlayer.js`, `viewerOverlays.js`, `WatchPage.jsx` |
| Interactive video inside a landing page | Enhance | the editor `VideoPlayer` has none of it |
| Picture-in-picture, playlists, end screens, branching beyond path choices, WebVTT `<track>` | Missing | |
| Lead forms, webhooks, MailerLite and Kit handoff, spam checks | Working | `lead-capture`, `leadPipeline.js` |
| Lead scoring from owner-written rules (score + reasons in Leads, sort/filter, CSV column; never a prediction) | Implemented, tested (unit + jsdom), not run in a real browser | `leadScoring.js`, rules stored in `landing_page_form_settings`, `leadsPanel.js` |
| Form abandonment (started / completed / abandoned, counters only) and headline/CTA A/B test (stable hash assignment, per-version views and clicks, no winner before 500 views each) | Code and tests done; **needs the unapplied migration `20261216100000_page_form_funnel_ab_events.sql`** (new event kinds + `page_funnel_stats`), until then the Analytics cards say unavailable | `formFunnel.js`, `pageAbTest.js`, `funnelAbPanel.js`, `VideoPage.jsx` |
| Multi-step and conditional forms, qualification questions, calculators, proposal acknowledgement | Missing | |
| Page events, heatmap, scroll depth | Working | `record_page_event`, `heat.js` |
| Consent gating on landing-page analytics | Missing | |
| Draft, publish, unpublish, share previews, embeds | Working | `page-meta.js`, `LandingPagesStudio.js` |
| Scheduled publish and expiry (go-live time, expiry time, message or https redirect after expiry) | **Built, migration not yet applied.** Enforced in the database: an RLS policy plus `landing_page_is_live()` stop serving the page row outside the window (also for views, heat, interactions, personal-link tokens and lead capture), and `landing_page_availability()` tells a visitor only scheduled / expired and the owner's fallback. Editor: Schedule box with a visible status (Live, Goes live Tue 3pm, Expired). Tested in a scratch Postgres 16 (policy, functions, constraints, re-run, down migration) and by 8+14+7 vitest cases; **not** tested against the live project | `supabase/migrations/20261216090000_landing_page_schedule_expiry.sql`, `availability.js`, `LandingPagesStudio.js`, `VideoPage.jsx` |
| Descriptive slugs, JSON-LD, private access | Missing | |

## 4. SmartVideo Outreach (phases 13 to 23)

| Item | Status | Evidence |
|---|---|---|
| Prospect table, duplicate detection, Business Finder link, refresh and diff | Working | `ProspectTable.js`, `contactQa.js`, `research/diff.js` |
| Reusable prospect profile in the database | Missing | browser cache only |
| Opportunity suggestions with source URLs | Working | `research/opportunities.js` |
| Recording (screen, camera, both), devices, teleprompter, blur, virtual background, pause, trim | Working | `RecorderModal.jsx`, `recorder/effects.js` |
| Background removal as a separate cut-out | Not confirmed | blur and replace only |
| Presenter check, follow my face, gestures, live coaching | Working (this session's branch) | `PresenterCheck.js`, `presenterAssist.js` |
| Script, subject, CTA, closing and follow-up templates | Working | `research/personalize.js`, `followup.js` |
| Website backgrounds, presenter-over-website | Working | `/api/outreach/site-shot`, `draft.js` timeline |
| Thumbnails: name, logo, screenshot, frame, GIF, play styles, fitting, crop, bulk | Working | `thumbnail.js`, `ThumbnailDesigner.js`, `gifEncode.js` |
| Thumbnail quality check beyond GIF size, product image as background, thumbnail-to-page link | Missing or not confirmed | |
| Personalized video from one source (tokens, intro, background) | Working | `draft.js` `buildTimeline` |
| Messaging: subject lines, openings, drafts; copy and export; no auto-send | Working | `research/messages.js`, `email.js` |
| Create a Video Page from a prospect and return the link | Enhance | one campaign page is published; nothing saved in Video Pages; the link is not written to a prospect record |
| Campaign limit | Implemented, tested (jsdom and real Chromium at 30 contacts) | tier card (30, 100, 250, 500) with a safety plan from the limits in the code; a list over 500 is held aside and offered as a CSV, never cut; `src/lib/outreach/campaignReview.js`, `CampaignReviewPanel.js`. 500 contacts have not been run end to end |
| Campaign review, approval, exceptions, overrides, recovery (campaign tiers and campaign-wide review) | Implemented, tested (jsdom and real Chromium at 30 contacts) | review table with filters, approve, approve all ready, needs-an-asset, overrides, approved-only CSV and ZIP; a second batch run starts nothing and finished prospects are untouched; `campaignReview.js`, `research/state.js` `planBatch` |
| Approvals and drafts in Supabase, cross-device, revision-aware, account-scoped | Research approvals and campaign-review decisions: done (see section 8); campaign drafts: still device-local | localStorage and IndexedDB for the draft; research approvals and review decisions sync through `research/cloudSync.js` |
| Prospect engagement scoring | Working in the backend | migration `20261209100000_prospect_engagement_scores.sql`; not shown in the Outreach UI |

## 5. Dependencies (phase 25)

Already present in RNE: page editor, Remotion, Mediabunny, Fontsource, Transformers.js, onnxruntime-web, Kokoro, Whisper wrappers, MediaPipe,
idb-keyval, Supabase, Cheerio, Crawlee, Playwright, qrcode, gifenc, axe-core (test only).
Not present anywhere: web-vitals, Fuse.js, MiniSearch, Culori, Color Thief, Papa Parse. `hash-wasm` is in OHB only.
No new dependency is justified yet. Each addition needs the written case the brief asks for first.

## 6. Existing inventories

- Outreach: `docs/outreach-browser-api-audit.md` (browser API requirements). The 104-item matrix and manifest live in OHB under
  `docs/video-outreach/` and `docs/marketing/video-outreach/`.
- Video Pages: no feature matrix or manifest exists. This document is the first inventory.

## 7. Decision needed before shared-backend work

Where the Scrapling worker source lives. The brief says to deploy once, from RNE. Today the source is only in OHB.
Options: copy `services/scrapling-worker/` into RNE as the single source and delete OHB's copy later, or keep OHB as the deploy home and
only add the Beam client to RNE. Neither deploys anything; deploying needs your authorization and Beam credentials.

## 8. Progress since this audit (checked in code and tests; nothing here has run against a live worker, Netlify or Supabase)

| Item | State | Evidence |
|---|---|---|
| Create a Video Page from a website (profile, recommended design, approvals, checks, draft) | Implemented, tested in jsdom, not run in a real browser | `src/lib/landingPages/businessPage.js`, `templateMatch.js`, `pageChecks.js`, `businessPageModal.js`; 24 + 7 tests |
| Consent and Do-Not-Track for page views and heat data | Implemented, tested | `src/pages/VideoPage.jsx`; `render.test.js` |
| A Video Page for one prospect, link returned only after you publish it | Implemented, tested in jsdom | `src/lib/outreach/prospectPage.js`, Research card; 8 tests |
| Research saved to the account (profiles and approvals, conflict-aware revisions) | **Migration applied to the live Supabase project** (`outreach_research_profiles`, `outreach_research_approvals`; renamed from the first draft because `outreach_business_profiles` already exists live with a different shape). Checked in the database: row-level security on, 8 owner-only policies, a second account sees 0 rows of another's, a revision that skips a number is rejected. **The app's sync has not been exercised against it with a real signed-in session** | `supabase/migrations/20261211100000_outreach_research_sync.sql`, `research/cloudSync.js`; 12 tests against an in-memory stand-in |
| One Scrapling worker, deployed from this repo | Source and Beam client merged here (Deep and Complete profile scans, status sync, cancel); **not deployed**, needs Beam credentials; with no Beam settings every scan stays on the free quick path | `services/scrapling-worker`, `src/server/discoveryBeam*.ts`, `discover-assets/cancel`; 11 route tests, 43 of 45 worker tests (2 need real DNS) |
| Campaign tiers (30, 100, 250, 500) and campaign-wide review | Implemented and tested; the review decision is stored in each prospect's research record and travels through the same account sync (tested against a stand-in table, not a live signed-in session) | `src/lib/outreach/campaignReview.js`, `src/components/outreach/CampaignReviewPanel.js`; 45 + 5 + 15 tests and a 30-contact real-Chromium run (`outreach-campaign-review.spec.js`) |
| Still open | A server-side (cross-device) version history; interactive video inside pages; multi-step forms; (QR codes: a live page now has Download QR, an SVG made in the browser with the existing `qrcode` package, https links only; the "Download QR" button is covered by one jsdom test); a 500-contact campaign run end to end; the worker's usage, FAQ, event and rating routes. Built in the slices merged here and described in their own rows: scheduled publish and expiry, lead scoring, form funnel, A/B test, campaign tiers and review | |

## 9. Task 01: Video Outreach integration (one step at a time)

The tracker file named in the brief (`SMARTVIDEO_OUTREACH_PAGES_IMPLEMENTATION_TRACKER.md`) does not exist in this repository, so this section is where Task 01 is tracked. Each step below says what was found in the code, what changed (if anything), and which test proves it. Statuses: Already working and proven, Fixed and proven, Partly done, Blocked.

| Step | Assignment | State |
|---|---|---|
| 01A | Fix the Pages button and modal loading | **Done: verified in a real browser; no source change was needed** (see below) |
| 01B | Connect the existing Video Pages template library | **Already working and proven** (test `01B`) |
| 01C | Connect the existing page editor | **Already working and proven** (test `01C`) |
| 01D | Connect the selected outreach video to Video Pages | **Already working and proven** (test `01D/01F/01H/01J`) |
| 01E | Fix Personalized Image Designer integration | **Blocked** (product question below) |
| 01F | Fix Personalized Thumbnail Designer integration | **Already working and proven** (tests `01D/01F/01H/01J`, `outreach-layouts-studio`, `outreach-layouts`) |
| 01G | Connect the existing Personalization Modal | **Blocked** (product question below) |
| 01H | Connect approved prospect assets and variables | **Fixed and proven** (tests `01D/01F/01H/01J`, `landingPage.test.js`, `prospectpage.test.ts`) |
| 01I | Complete saving and reopening projects | **Already working and proven** (test `01I`) |
| 01J | Complete the publishing workflow | **Partly done** (campaign and prospect pages: proven by `01D/01F/01H/01J` and `prospectpage.test.ts`; Video Pages button write-back: open question) |

### 01A: the Pages button

- **The button:** the "Video Pages" button in the Outreach step bar (`src/components/OutreachStudio.js`, built by `createStudioVideoPagesButton` in `src/components/studio/studioVideoPagesButton.js`). It opens the existing Video Pages window (`openLandingPagePicker`, `src/lib/landingPages/pickerModal.js`). No second window exists.
- **What was found:** the button was already repaired by the earlier change that makes it open with this campaign's recording and contacts (pull request 565). On the current code it opens the one existing window, shows the campaign's recording and contacts, and closing it leaves the campaign unchanged. No source change was needed.
- **Evidence:** `tests/e2e/outreach-scale/outreach-pages-button.spec.js`, run in real Chromium against the real studio with the stand-in backend (nothing paid, nothing leaves localhost). A new test opens and closes the window three times in a row and checks that exactly one window shows each time, the saved draft and the visible step are identical after each close, and the console has no errors other than refused stand-in network calls.
- **Not verified:** a signed-in session on smartvid.app (no account is available here), and browsers other than Chromium.

### 01B: the template library

- **Finding: already connected.** Outreach's "Choose landing page" (`chooseLandingPage`, `src/components/OutreachStudio.js:3505`, on the Page step) opens the Video Pages chooser (`src/components/landing/TemplateChooser.js`) with `TEMPLATES.filter((t) => t.editable)` from `src/lib/landingPages/templates.js` (`OutreachStudio.js:3451`). The Video Pages window's own design grid uses the same list (`src/lib/landingPages/pickerModal.js:252`). There is no second library. No source change was needed.
- **Proof:** `tests/e2e/outreach-scale/outreach-task01.spec.js`, test `01B`, in real Chromium against the real studio (stand-in backend, nothing paid, nothing leaves localhost): the chooser shows exactly the 77 editable designs Video Pages offers (none added, none missing) plus the plain video page card; picking one saves it on the campaign draft; picking the plain card drops it; neither saves anything in Video Pages.

### 01C: the page editor

- **Finding: already connected.** "Edit page" (`openPageEditor`, `src/components/OutreachStudio.js:3523`) calls the Video Pages window's edit-only mode, `openLandingPagePicker({ template, data, onEdit })` (`OutreachStudio.js:3526`), which mounts the one existing page editor (`mountPageEditor`, `src/lib/landingPages/editor/mount.jsx`, loaded at `pickerModal.js:538`). "Save page" hands the edited page back through `onEdit` (`pickerModal.js:564`) into `draft.page.editor`. There is no second editor. No source change was needed.
- **Proof:** test `01C` in `outreach-task01.spec.js` (real Chromium): choose a design, click Edit page, exactly one Video Pages window opens and the editor fills in, Save page closes it, and the edited page (same sections) is on the campaign draft; nothing was saved in Video Pages and the browser console stayed clean (apart from refused font files in this sandbox).
- **Not proven by a test:** typing a change inside the editor and seeing that exact change come back (the editor was opened and saved unchanged, which shows the round trip, not a particular edit).

### 01D: the outreach video on the page

- **Finding: already connected, in two places.** (1) The Video Pages button in the step bar passes the campaign's recording (`getResult: () => draft.video?.url`, `OutreachStudio.js:254`), so the Video Pages window opens with it as the main video (proven for 01A). (2) The campaign's own page (Page step, "Edit page", Generate): `publishCampaignPage` creates the page with `videoUrl: draft.campaign.url` (`OutreachStudio.js:3629`), the campaign's personal player, so each prospect sees their own video in the chosen design. No source change was needed.
- **Proof:** test `01D/01F/01H/01J` in `outreach-task01.spec.js` (real Chromium, studio served from an https address because Video Pages refuses a video that is not https): after Generate, the stand-in `landing_pages` table holds one row whose `video_url` is the campaign's `/watch/<id>` player, `source.kind` is `outreach`, the design is the chosen one, and nothing was published before Generate was pressed.
- **Not covered:** the Pages button saves a page in Video Pages with the plain recording, not the per-prospect player; that is by design (the personal video exists only after Generate). Whether the page it saves should be written back to the campaign is the open question under 01J.

### 01E: the Personalized Image Designer

- **Blocked on one product question; nothing was changed.** "Personalized Image" exists in this repository as a Timeline add-on (the "Personalized Image" overlay: one picture per contact, with a crop focus and a logo backing plate; `src/lib/personalization/imageStyle.js`, `src/lib/editor/addons/overlayAddons.js`, `overlayRender.js`; settings screen in `TimelineEditorPage.jsx`). There is no standalone "Personalized Image Designer" screen, and the Outreach studio does not use that add-on today: its editor can place a fixed picture, logo or sticker for everyone (`src/lib/outreach/editTools.js:190-227`), and a per-prospect website picture (`{{websiteShotUrl}}`, `editTools.js:240`), but not a different picture per prospect. The two designers Outreach does reach are the thumbnail designer (see 01F) and the Video Pages editor's picture slots (01C).
- **The question for you:** which of these is meant by "Outreach opens the existing designer and gets the result back"?
  1. the Timeline "Personalized Image" overlay, so an Outreach video can show a different picture per prospect (their logo, a photo of their business) inside the video; the result would come back as an overlay track on the campaign (`personalTracks`), or
  2. a per-prospect picture for the landing page (a hero or section picture that differs per prospect), which would come back as a picture on that prospect's page, or
  3. the thumbnail designer's picture and text overlay editor, which is already connected (01F)?
  The answer decides which existing code is reused; a second designer is not needed in any case.

### 01F: the Personalized Thumbnail Designer

- **Finding: already connected.** The Thumbnail tool and the Email card's "Design thumbnail" open the Outreach thumbnail designer (`openThumbnails`, `OutreachStudio.js:3839`; `src/components/outreach/ThumbnailDesigner.js`). It draws with the 30 layouts of `src/lib/outreach/thumbnailLayouts.js` through the bridge into the shared designer code (`src/lib/outreach/thumbnail.js:403` loads `.../social-publishing/thumbnail/designer/personalized/index.ts`), and the result comes back into the campaign: the chosen layout and words are saved on `draft.email.thumb`, "Make thumbnails" writes each prospect's `thumbnailUrl` / `stillUrl` on the campaign links, and those pictures become each prospect's page cover (`syncPagePosters`). There is no second designer. No source change was needed.
- **Proof (all run in real Chromium, stand-in backend, nothing paid):** `outreach-layouts-studio.spec.js` (2 tests: 31 layout buttons, a layout refused with its reason, the chosen layout saved on the campaign, a different picture per prospect, own text and a layout for one prospect), `outreach-layouts.spec.js` (all 30 layouts draw with real assets: 30 draw, 19 refused when only a headline and presenter exist), and the `01D/01F/01H/01J` test in `outreach-task01.spec.js` (each prospect's thumbnail and still are on the campaign links and each still is the cover on that prospect's own page-contact row; the thumbnails survive a reopen, test `01I`). Unit: `thumbnailLayouts`, `thumbnailTemplate`, `thumbnailTrack`, `thumbnailOverlay` tests, 84 passed.
- **Observed, not changed:** with animated (GIF) thumbnails the page's single shared cover (`landing_pages.poster_url`) stays empty, because the studio sets it only from a still thumbnail; each prospect's own cover is set. Setting a shared cover from one prospect's picture would show that prospect's name to everyone, so it was left as it is.

### 01G: the Personalization Modal

- **Blocked on one product question; nothing was changed.** The Personalization Modal is one shared React window opened with `openPersonalization()` (`src/features/personalization/mount.jsx:291`); other studios add its "Personalize" button with `mountPersonalizeTrigger` (`src/components/personalize/personalizePopover.js:151`). The Outreach studio has no such button and is not a known origin studio there (`ORIGIN_STUDIO`, `mount.jsx:89`). What Outreach does take from the same personalization system today: the saved leads from Lead Finder ("Add from Lead Finder", `OutreachStudio.js:2594-2834`, `/api/personalization/leads`), the discovery service for the Research card (see 01H), and the logo and website-picture capture. The modal's result type (`PersonalizationCompletion`, `src/features/personalization/shared/personalization/types.ts:392`) is generated images and videos plus a project id; nothing in it is a per-prospect value Outreach can use directly.
- **The question for you:** what should "Connect the Personalization Modal" do inside Outreach?
  1. a "Personalize" button in the step bar that opens the modal on the campaign recording (the result is saved in your Videos and Library, and Outreach would not take it back), or
  2. open the modal for one prospect to find and approve that business's assets, with the approved values written to that prospect's Research record (this overlaps the Research card, which already does it with the same discovery service), or
  3. nothing more: the Research card and Lead Finder import are the connection.
  Adding a menu-visible button also requires the Outreach guide (`src/data/askKb/outreach.json`) and `npm run docs:studios` to be updated in the same change.

### 01H: approved prospect data and variables on the page

- **Finding: mostly connected, one real gap, now fixed.** Only what you approved or typed on the Research card is used: `researchValues` (`src/lib/outreach/research/personalize.js:33`) reads the contact's `approved` and `overrides` values, never the raw profile. The landing page can read two of them, city and industry (`RESEARCH_PAGE_TOKENS`, `src/lib/outreach/landingPage.js:43`); the prospect's own advertised offer is deliberately never passed. Each contact's page link is built from that contact's own record: `landingLink(..., research.landingTokensFor(contact))` for the campaign page (`OutreachStudio.js:3195`, `3641`), and the Video Pages button lists the contacts with the same values (`OutreachStudio.js:254-262`). A value fills a token only when the contact record does not already carry it.
- **The gap:** a prospect's own page (Research card, "Check if published") built its personal link with an empty research object, so that link lacked the city and industry the campaign page's links carry. `src/components/outreach/ResearchPanel.js` now passes `landingTokensFor(c)`. One line.
- **Proof:** (1) unit, `landingPage.test.js` (a contact's link carries only that contact's approved city and industry, never the offer, and a contact with nothing approved gets nothing of anyone else's) and `research/prospectpage.test.ts` (the prospect-page link now carries that prospect's city and industry and not another's; this test fails without the one-line fix); (2) real Chromium, test `01D/01F/01H/01J`: with approved city and industry for one of two contacts and an unconfirmed researched offer, the two links on the published page carry each contact's own name and company, only the first carries a city and industry, no link carries the offer, and neither mentions the other contact.
- **Not verified:** profile data from a live Scrapling worker (it is not deployed); the research values in these tests come from the fixture the existing research tests use and from approvals given directly.

### 01I: saving and reopening

- **Finding: already working.** The studio saves the whole draft on every change (`persist`, `OutreachStudio.js:277-279`: `saveDraft` to the browser, a second copy in IndexedDB through `draftBackup.js`, and, once a campaign exists, an entry in your Videos library through `saveToLibrary`). The draft holds the recording, the chosen page and its edits (`draft.page`), the contacts and variables, the thumbnails and the campaign's links with each prospect's page link. On opening, the studio restores it (`loadDraft`, `src/lib/outreach/draft.js:154`). No source change was needed.
- **Proof:** test `01I` in `outreach-task01.spec.js` (real Chromium): choose a design, Edit page and Save page, Generate (page published, thumbnails made); then open the studio again in a fresh tab of the same browser profile. The page choice and its edits, the video, the name and header, the contacts, the campaign's page reference and every prospect's link, page link and thumbnail are identical, the Page step offers "Edit page" on "Your edited page", and the Generate step links the live page. Unit: `library.test.js`, `draft.test.js`, `retryBackup.test.js`, `outreach-studio-restore.test.js`, 53 passed.
- **Not verified:** reopening on another device or after clearing the browser (needs a signed-in account; the cloud copy covers only the research approvals and prospect pages, not the whole draft), and a real Supabase library.

### 01J: publishing

- **Finding: connected for the pages Outreach itself makes; one open question for the Video Pages window.**
  1. *The campaign's page.* Choosing a design and editing it publishes nothing. Pressing "Generate campaign" is what publishes the page (`publishCampaignPage`, `OutreachStudio.js:3593`, called as the last step of a run), and every prospect's record then gets its own page link on that one page (`pageLink` on each campaign link, `OutreachStudio.js:3641`). Later page edits update the same page.
  2. *A page for one prospect.* The Research card makes a draft only; the app never publishes it. You publish it in Video Pages, press "Check if published", and the prospect's own link is saved on that prospect (`ResearchPanel.js:108-139`, `prospectPageLink`, `src/lib/outreach/prospectPage.js`; now with their approved city and industry, see 01H).
  3. *Nothing is sent.* Generating copies links and builds email text; sending is a click on Copy, Gmail, Outlook, mail or LinkedIn on a prospect's row, and only that click marks the prospect as sent (`markSent`).
- **Proof:** test `01D/01F/01H/01J` (real Chromium): nothing in Video Pages before Generate; after Generate one published page, two different page links for two prospects, and every request that would leave the machine (mail, messaging, any other site) is blocked and recorded, with none recorded. Unit: `research/prospectpage.test.ts` (a draft is never published by the app, the link comes back only after it is published, a failed save keeps nothing).
- **Open question (Partly done):** the Video Pages button in the step bar saves a page in Video Pages, with this campaign's recording and personal links for the listed contacts, but nothing is written back to the campaign: Outreach does not pass an `onPick` to the window, so the saved page's address and links are not on the prospect records. Should a page saved from that window be recorded on the campaign (one page for all listed prospects, each prospect's link kept on their row), or is that window only a way to start a page in Video Pages? Writing it back needs a rule for matching the window's personal links to Outreach's prospects, and the answer decides it.
- **Not verified:** publishing with a real signed-in account and the real database, and a real prospect opening the live link.

### Task 01: questions waiting for you

| Step | Question |
|---|---|
| 01E | Which designer is the "Personalized Image Designer": the Timeline "Personalized Image" overlay (a different picture per prospect inside the video), a per-prospect picture on the landing page, or the thumbnail designer (already connected)? |
| 01G | What should the Personalization Modal do inside Outreach: a Personalize button that opens it on the recording (result stays in your Library), a per-prospect open that writes approved values to the Research record, or nothing beyond the Research card and Lead Finder import that exist? |
| 01J | Should a page saved from the Video Pages button be written back to the campaign (and how are its personal links matched to prospects), or is that window only a way to start a page in Video Pages? |

Ran and passed for Task 01 (real Chromium unless stated): `outreach-task01.spec.js` 4 tests, `outreach-pages-button.spec.js` (01A), `outreach-layouts-studio.spec.js` 2, `outreach-layouts.spec.js` 1; unit: `src/lib/outreach` research and landing page tests 302, thumbnail tests 84, save and reopen tests 53. Not run: the full build, the full lint of `src`, other browsers, a signed-in account.
