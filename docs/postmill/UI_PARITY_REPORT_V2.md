# UI and UX parity report v2: SmartSocial (patched and branded Postmill v2.0.0) against pristine upstream v2.0.0

Run date 2026-12-23 (slice 4b of the v2.0.0 move). Upstream: `postmill-ai/postmill-app` v2.0.0 (`28dbf3bc`, equal to `vendor/postmill`). Patched: the same tree after `services/postmill/patches/0001..0012*.patch` and `services/postmill/brand/apply-brand.mjs`. Branch `claude/stoic-ramanujan-5qq1d1`. This file and `docs/postmill/evidence/ui-parity-v2/` are identical in remix-new-editor and OpenHiggsBolt. History: the same check against the old pin v1.6.0 is [UI_PARITY_REPORT.md](UI_PARITY_REPORT.md) (evidence `evidence/ui-parity/`); the backend/runtime side of v2.0.0 is [FEATURE_PARITY_REPORT_V2.md](FEATURE_PARITY_REPORT_V2.md). Nothing was edited in `vendor/`, the patches, the brand script or app code; defects are reported, not fixed.

**Result in one paragraph.** 455 states per tree were driven in Chromium (444 rendered on both, 11 not rendered on either). 399 differ only in ways that map to the allow-list, 16 are pixel-identical, 29 carry an UNEXPECTED finding, and the remaining 11 did not render. There are **four UNEXPECTED findings**: (U1) the agent thread list is broken on the patched backend (`GET /copilot/list` answers 500 because Mastra's storage cannot initialise with the restricted runtime role), (U2) the calendar "Share with client" button and modal are still shown on patched although the feature is off and the backend answers 404, with the misleading text "unavailable for your plan or role", (U3) the known composer problem: "Repeat (planning only): Never" wraps to 3 lines at 1440 px (upstream's own label already wraps to 2), and (U4) the five SSO sign-in strings are English in all 15 other locales, which in Arabic (RTL) puts punctuation on the wrong side. No raw translation key is visible, no layout overflow exists that upstream does not also have, and no console or network error exists on patched that is not U1, U2 (expected 404s) or timing noise seen on upstream too. Axe finds the same violations on both trees except one extra `region` node on the non-SSO login page. This was driven in a local rig with forged sessions: real Clerk, real providers, real data volumes, Firefox, WebKit and iOS Safari are not verified (section 9).

## 1. Method (what is new compared with the v1.6.0 run)

| Piece | Detail |
| --- | --- |
| Trees | `v2parity/upstream` (pristine v2.0.0) and `v2parity/patched`, both built; upstream backend :3100 + frontend :4100, patched backend :3200 + frontend :4200 (`.next` symlink on `.next-local`, no SSO, calendar share OFF). Each tree has its OWN backend (the v1.6.0 run shared one). Node 24.22.3, Next production mode, Playwright 1.63.0 with Chromium 158.0.8127.88, DSF 1, viewports 1440x900 and 390x844 (mobile emulation, touch), en-US, UTC, `page.clock.setFixedTime(2026-12-17T12:00Z)`, reduced motion, animations off. |
| Data | Scratch DBs `pm_upstream_run` / `pm_patched_run` created from the `*_base` templates, plus the same fixture SQL on both (`scripts/seed-v2.sql`, `seed-sess.sql`): org + 2 users, **integrations `int-bluesky` ("Parity Bluesky") and `int-x` ("Parity X") on BOTH trees**, 8 posts (published, scheduled, draft, failed, one on X), a campaign with share token, a design with share token, analytics share token, a calendar share row (scope ALL), a brand profile, 2 file rows, a notification, an agent thread row, 2 session rows. No AI provider, no storage provider, no payment provider (billing is off in both: "No payment provider configured"). |
| Auth | Forged session JWT of the local fixture user (dev-only, `JWT_SECRET` read from the scratch `.env`, never printed or committed). The first-load `POST /user/preferred-language` answered 403 on both trees in the first run; the preference was saved once through curl so the toast does not cover screenshots (same on both). Guided tours are disabled through `localStorage` except in `i-cal-tour`. |
| Network | The browser context aborts every non-localhost request (stripe.js, jsdelivr flags, ui-avatars, gravatar fail identically on both trees). Nothing external was contacted; no secret left the machine. |
| Comparison | Per state: visible text lines (multiset, brand-normalised), controls by tag + role + accessible name (bounding boxes, `href`, `type`), full-page pixel diff (changed pixel = any channel differs by more than 12/255) raw and after the brand-neutral pass (brand text becomes `BRANDNAME`, logos hidden), console and failed-request capture, `<title>`, final URL. |
| Classification | `scripts/classify2.py` matches each text/control difference to a changed catalog value (`data/catalog-diff.json`: 164 changed English keys = 116 planning/brand, 40 `designer_bulk_*`, 5 `smartvideo_sso_*`, 3 new) or to the Bluesky-only rule; `scripts/final-classify.py` assigns the class. A pixel difference is attributed to the allow-list only when the same state also has an explained text or control difference; 0 states were attributed on pixels alone. 19 overlays were then inspected by eye (`diff-overlays/`). |
| Noise floor | Two complete runs of each tree (run 1 with 3 workers per tree, run 2 with 2). Upstream run 1 vs run 2: 31 of 435 states differ at all, 13 above 3e-5, all caused by the run-2 DB fix of the calendar-share row, a toast that appears in one run only (`/media/ai-designer`: socket 400 then "Security check failed"), the composer default time (real clock) and rate-limit toasts (429). Patched run 1 vs run 2: 43 differ, 8 above 3e-5, same causes plus one calendar loading flicker (`/posts` desktop in run 1, fine in run 2) and one canvas repaint. Run 2 is the reported set. |

## 2. State matrix (per tree, identical on both)

| Group | Desktop 1440 dark | Desktop light | Mobile 390 dark | Mobile light | Total |
| --- | --- | --- | --- | --- | --- |
| Route states (133 page routes from the built route manifest, 129 distinct URLs after placeholders, logged-out `/`) | 130 | 17 | 130 | 17 | 294 |
| Seeded-data route states (campaign, shares, preview, analytics) | 12 | 0 | 12 | 0 | 24 |
| Scripted interactions (63 ids) | 63 | 11 | 63 | 0 | 137 |
| **Total attempted** | **205** | **28** | **205** | **17** | **455** |

444 states rendered on both trees; **11 did not render on either**: `i-org-selector` (mobile: the selector is not in the mobile layout), `i-analytics-insights` (mobile), four Designer states on mobile (`i-designer-file-menu`, `-bulk-create`, `-bulk-create-csv`, `-browse-templates`: the editor is not usable at 390 px), `w-setup-skip` (both viewports: `/setup` redirects to `/dashboard` for a completed org), `i-files-sort-menu` (both) and `i-files-new-folder` (mobile). Route manifests of the two builds are identical (137 entries, 0 differ). New in v2.0.0 (routes): `/share/calendar/[token]`, `/auth/verify-email/[code]`, `/auth/native/invite-outcome` (page), `/auth/native/login` and `/register` (route handlers, not screens), `/user/me/security` and `/notifications` tabs; removed: `/(preview)/p/[id]` (renders "not found" on both).

Totals compared on run 2: 16,442 controls and 29,299 text lines on upstream; 0 `href` or `type` changes; 0 redirect (final URL) differences; 0 `<title>` differences after brand normalisation; 594 controls moved by more than 2 px (all in states with an explained label or X-channel difference); 17 states have a different page height (all explained: mobile dashboard 69 px shorter because the X channel is not listed and labels are shorter, mobile settings 58 px taller because two card descriptions wrap, see D5).

### Coverage of what is new in v2.0.0

| New in v2.0.0 | Driven in the browser | Notes |
| --- | --- | --- |
| Calendar views week/month/day/list, filter panel, time-zone selector, undated draft tray, pause-all dialog, guided tour | yes (`i-cal-*`) | tour overlay on both |
| Client calendar share (modal, public page) | yes (`i-cal-share-with-client`, `r-share-calendar-*`) | upstream version recorded; patched is OFF (D8, U2) |
| Composer rewrite (text styles, hashtags, AI menu, Best time, Post now/Schedule, Repeat, media picker) | yes (`i-composer-*`, 13 desktop states) | D3, U3 |
| Post import (Create new, "Bulk import posts") | yes (`i-bulk-import-posts`) | text differs only by planning labels |
| Email verification page | yes (`/auth/verify-email/<code>`) | identical outside SSO; under SSO it redirects to the sign-in panel |
| Sessions list / revocation (`/user/me/security`, 2 seeded sessions) | rendered, revocation not clicked | no difference |
| Notification preferences (`/user/me/notifications`), organisation "Leave organization", "Organization export" | yes | no difference |
| Inbox Needs reply, Analytics tabs (Channels, Insights), campaign dashboard tabs, Brand Studio, File Library list view / open item | yes | X channel hidden on patched (D2) |
| Agent tool approval card (`tool-permissions`) | **no** | needs a model-driven tool call; no LLM in the rig |
| Media settings per item, saved replies, setup guide / "Turn on AI", billing renewal reminders, billing contact, cancellation feedback, Designer Vertical Type | **no** | needs an uploaded asset, inbox threads, an unconfigured org, a payment provider or Designer text editing; see section 9 |

## 3. Differences found, classified

"States" counts the 455 captures (both viewports and modes). Overlays: left upstream, middle patched, right changed pixels in red (`docs/postmill/evidence/ui-parity-v2/diff-overlays/`).

### 3.1 Intended (allow-list)

| # | Difference | Where | Allow-list item | States | Overlay |
| --- | --- | --- | --- | --- | --- |
| D1 | Logo (SmartSocial icon image) and text wordmark replace the inline SVG mark and lettering; "Postmill" becomes "SmartSocial" in `<title>`, headings, sidebar logout, settings text, provider initials PO to SM | everywhere | brand (0007 + brand script) | 424 of 444 | any |
| D2 | Bluesky-only provider list: Add Channel shows one tile (Bluesky) instead of the provider grid; the fixture channel "Parity X" is NOT listed on patched in the calendar channel filter, composer channel picker, analytics, agents avatars, dashboard (settings Channels shows "Unavailable platform" in its place); Bluesky tile description string differs; `Not reported by Bluesky, X` becomes `Not reported by Bluesky`; the X-channel post is absent from the calendar | calendar, composer, `/analytics`, `/agents`, `/settings/channels`, `/provider/add`, dashboard | 0009 / 0001 | 85 + 5 | `D-add-channel-bluesky-only`, `D-settings-channels-bluesky-only`, `D-analytics-x-channel-hidden`, `D-posts-calendar-week` |
| D3 | Planning-only labels: Scheduled becomes Planned, Schedule becomes Plan, Post now becomes Plan for now, Schedule post becomes Add to calendar, "Repeat: Never" becomes "Repeat (planning only): Never", "Autopost" becomes "Autopost (planning only)", tour and empty-state texts, pause-all "Draft added to calendar", etc. (116 keys, 0011) | composer, calendar, post detail, dashboard, settings, campaigns, notifications | planning-only labels (0011) | 147 | `D-composer-schedule-menu`, `D-post-detail-mobile-planned-pill`, `D-autopost-mobile` |
| D4 | Provider initials/branding strings follow the product name where the brand script changed them | Settings | brand | included in D1 | none (text only) |
| D5 | Layout consequences of D1 and D3: mobile dashboard 69 px shorter (X channel and shorter labels), mobile settings 58 px taller (Channels and Auto Post card descriptions wrap), planned pill narrower than scheduled pill so post-detail controls shift 2.5 to 8.6 px, "Logout from SmartSocial" 32 px wider | mobile `/dashboard`, `/settings`, post detail | derived from brand, 0011, 0009 | 17 height differences, 594 moved controls | `D-dashboard-mobile-height-69px`, `D-settings-mobile-wrap` |
| D6 | Bulk Create dialog: new "Output" fieldset with two radios (Static PNG default, Personalized video); everything below moves down | Designer File menu, Bulk Create, CSV step | 0002 | 6 (desktop only; mobile does not render the editor) | `D-bulk-create-output` |
| D7 | SSO sign-in replaces login, signup, forgot, activate (and verify-email, invite-outcome) when `SMARTVIDEO_SSO=1`; not rendered in the main run (SSO off) and tested separately in section 5 | `/auth*` | 0006 | section 5 | `login-panel/` |
| D8 | Calendar share is OFF: backend answers 404 for `/calendar-share` and `/public/calendar-share/*`; the public page `/share/calendar/<token>` shows "This calendar is unavailable or has expired" instead of the read-only calendar; the modal shows the "unavailable" text instead of the link form | `/share/calendar/*`, calendar header | 0010 | 7 | `D-calendar-share-public-page-0010`, `U2-share-with-client-modal` |
| D9 | Remote-delete messaging and Bluesky wording (0009) | post delete dialogs | 0009 + brand | catalog only; not reached in these states | none |

Intended differences that were looked for and are NOT present: no difference in routes (0 redirects differ), no missing control other than the X channel and the share form, no `href`/`type` change, no raw key.

### 3.2 Not differences but noise (tagged, 6 states)

Port number inside a campaign share URL (4 states), rate-limit toast "Too many requests" hit by one run only (`/settings/content/media-defaults` desktop), canvas repaint (`i-designer-canvas` desktop: raw 0.3 percent, brand-neutral pass 15 percent because the canvas repainted after the first screenshot; differs between two runs of the same tree too).

## 4. UNEXPECTED findings

| # | Finding | Route and viewport | Evidence | Suggested fix (not applied) |
| --- | --- | --- | --- | --- |
| **U1** | **Agent thread list is empty/broken on patched.** `GET /copilot/list` answers **500** on patched and 200 `{threads:[...]}` on upstream. The backend log shows `MASTRA_STORAGE_PG_CREATE_TABLE_FAILED ... permission denied for schema public` (24 times). v2.0.0's Mastra needs about 45 `mastra_*` tables that it creates itself in schema `public`; our migrations `0001..0003` only create the 6 old ones in schema `postmill`, and the restricted `postmill_runtime` role cannot CREATE in `public`, so storage init fails on every call. This is a backend/DB defect (not in 4a's list) that shows in the UI: the thread "Fixture agent thread" is missing from the Agent page; chat memory and thread history are likely affected the same way (not exercised, no LLM). | `/agents`, `/agents/<id>`, `/agents/new` (12 states: desktop, mobile, light), `GET /copilot/list` | `diff-overlays/U1-agents-thread-list-missing.webp`, `data/console-network-summary.txt`, `data/console-network-diff.json`; rig log `v2parity/out/backend-patched.log` | Add a migration (`0004`) that creates the Mastra v2 tables in schema `postmill` and configure `PostgresStore` with `schemaName: 'postmill'` (patch 0003 or a new one), or grant the runtime role CREATE on the schema Mastra uses; then re-run slice 4a's agent probe against a restricted role. |
| **U2** | **"Share with client" is still shown while calendar share is off.** The button in the calendar header opens a modal that says "Client sharing is unavailable for your plan or role." (backend 404 on `GET /calendar-share?scope=ALL`, patch 0010 is backend only). Upstream's modal (same fixture) shows the link form: "Client link", "Copy Link", "Expiry date", approval switch. The message blames "plan or role", which is wrong for a deployment switch. | `/posts` all views, button in header; modal on desktop and mobile | `diff-overlays/U2-share-with-client-modal.webp`, screenshots `screenshots/i-cal-share-with-client__*` | Hide the button (frontend flag from the same switch) or relabel the unavailable text. `components/launches/calendar-share` (button) in `apps/frontend`; recommendation only. |
| **U3** | **Composer Repeat label wraps to 3 lines at 1440 px** (known issue). Measured with a channel selected, button box fixed at 42 px high: patched "Repeat (planning only): Never" = **3 lines, 156 px wide, 69.8 px of text in a 42 px box (text spills outside the button)**; upstream "Repeat: Never" = **2 lines, 146 px, 46.5 px in 42 px** (upstream already wraps, and so does "Color on the calendar" with 3 lines in both). Width sweep (lines: patched / upstream): 1440 to 1536 px: 3 / 2; 1600 to 1760: 2 / 2 (1760: 2 / 1); 1850 and 1920: 1 / 1. Below about 1400 px the bar collapses into a "More" menu, so the problem exists between about 1400 and 1850 px. At 390 px it is 1 line. "Plan for now" also overlaps the Repeat box at 1440 (as "Post now" does on upstream). | composer `/posts/post` and the New post modal, desktop 1440 (14 states) | `composer-wrap/wrap-compare-1440.webp` (upstream above, patched below), `data/wrap3-patched.json`, `data/wrap3-upstream.json`, `diff-overlays/U3-*.webp` | Shortest fix that gets back to upstream's 2 lines: set `repeat_post_every` to the upstream text **"Repeat: Never"** (and `repeat_post_every_label_value` to "Repeat: {{interval}}") and keep the planning-only qualifier where space exists, in the popover heading `repeat_post_every_label` ("Repeat calendar entry every (planning only)", already there) and `aria-label`. If the qualifier must stay on the button: **"Repeat*: Never"** (2 lines at 1440, same as upstream) with the footnote in the popover. Measured candidates at 1440: "Repeat: Never" 2 lines, "Repeat*: Never" 2, "Repeat ⓘ: Never" 2, "Repeat (plan): Never" 3, "Repeat (info): Never" 3, "Plan repeat: Never" 3, "Repeat: Never (plan)" 3, "Repeat (plan only): Never" 4. A real fix of the cramped bar is upstream layout, not label. |
| **U4** | **SSO sign-in strings are English in all 15 other locales (by design of 0012) and break in Arabic (RTL).** In `ar` the heading, error and stopped sentences are English inside a `dir=rtl` page: the final period moves to the start of the line (".your SmartVideo app, or try again"), and the marketing list shows "+45 social & chat channels". No locale overflows (see section 5); all 16 render the same text. | sign-in panel (SSO mode) `/auth`, `/auth/login`, ar, desktop, 390 and 320 px | `login-panel/ar-*-stopped.webp`, `login-panel/ar-mobile-error.webp`, `data/login-locales.json` | Translate the five `smartvideo_sso_*` strings in at least `ar` (and de, fr, es, pt, ja, ru), or render the panel with `dir="auto"` on the sentence elements. |

### Resolution (after this report; findings above are kept as found)

Fixed by new carried patches, re-driven in Chromium against pristine upstream. Evidence and measurements: [evidence/v2-patch-0013/README.md](evidence/v2-patch-0013/README.md).

- **U1: fixed in code, migration NOT applied.** Patch `0013` (`SMARTVIDEO_MASTRA_SCHEMA=postmill`: store in schema `postmill`, init disabled, no runtime DDL) and reviewed migration `0004` (38 tables, 6 columns, 38 constraints, 58 indexes, derived from the library's own `init()`). Locally, with 0004 applied to a scratch database and the runtime role: `/copilot/list` 200, the `/agents` page lists the thread, 0 DDL statements sent. Production needs the owner to apply 0004 first ([DATABASE_MIGRATIONS.md](DATABASE_MIGRATIONS.md)).
- **U2: fixed.** Patch `0014`: the same `SMARTVIDEO_CALENDAR_SHARE` switch now also hides the button on the frontend and gives `/share/calendar/<token>` a clean "unavailable" state without Retry or a request; with the switch on, the form, save and public calendar work as upstream. Both sides need the same value.
- **U3: fixed.** Patch `0015`: visible label back to `Repeat: Never` (2 lines, button 146x42 at 1440 and 1536, 164x42 at 1600, 1 line at 390, no text overflow), planning-only meaning kept in the trigger's `aria-label` and `title` (new keys in 16 catalogs).
- **U4: see the second resolution note below** (fixed by patch 0018 after this one).
- **New finding U5 (same on pristine upstream):** an organization with no calendar-share row yet gets a 200 with an empty body, and the share modal then says "unavailable for your plan or role", so the first link cannot be created from it. Fixed later by patch 0019, see below.

### Resolution of U4, U5 and observation O1 / finding F7 (patches 0018 and 0019)

Evidence: [evidence/v2-patch-0016/README.md](evidence/v2-patch-0016/README.md) (Chromium 158, DSF 1, outbound blocked, forged fixture session, patched tree 0001 to 0019 + brand).

- **U4: fixed.** The five `smartvideo_sso_*` strings are translated into the 15 non-English catalogs (patch 0018). Re-driven: 16 locales x 3 viewports (1440, 390, 320) x 4 states = 192 captures, 0 errors, no clipped or off-screen element, no raw key, every non-English locale renders its own text (0 identical to English). The 7 px horizontal scroll at 390 and 320 px is the inherited upstream one (unchanged). In `ar` the page is `dir=rtl`, the panel is right-aligned, and the full stop of each sentence sits at the left end of the line (measured with text ranges, 6 of 6; English in LTR: right end). The Arabic strings use ASCII `.` like the other Arabic strings.
- **O1 / F7: fixed in SSO mode.** The `/` and `/auth` tab title is `Sign in | SmartSocial` (non-SSO mode keeps `SmartSocial Register`). The auth shell's panel says "Plan, create and review your social content" (no final full stop, so it cannot land on the wrong side in an RTL page) and "Your connected channels in one composer" instead of "Create. Post. Track. Engage." and "45+ social & chat channels, one composer"; non-SSO mode keeps upstream's text. **Not fixed, upstream limitation:** the server-rendered shell text uses the server's single i18next instance, so it is English in every locale (also upstream's own tagline and feature lines in `de` or `ar`), including the two new keys, which are translated in the 16 catalogs but render in English until that is fixed.
- **U5: fixed.** Patch 0019 (frontend): an empty 200 body from `GET /calendar-share` is read as "no link yet". Chromium, switch on, no share row: before the patch the modal says "Client sharing is unavailable for your plan or role." with no form; after, it shows Expiry date, the approvals checkbox and "Enable client link"; Enable sends `PUT` 200 and the modal shows a `/share/calendar/<64 hex>` link with Save settings and Disable link; reopening reads the row (`GET` 200, 202 bytes). With the switch off: no button and no request, as before.


## 5. Sign-in panel (patch 0006): states in 16 locales

Built the SSO frontend (`.next-sso`) and drove `/auth/login` with the backend call `GET /auth/oauth/GENERIC` mocked in the browser (never contacted): 16 locales x 3 viewports (1440, 390, 320) x 4 states = **192 captures, 0 errors**.
- States: arrival "Signing you in..." (`role=status`, call held open), error "Sign-in did not finish / Could not start the sign-in. Please try again. / Try again" (`role=alert`, 500 mocked), retry (click "Try again": second call, same error), stopped (session counter preset to 2: "We could not sign you in automatically. Open Social again from your SmartVideo app, or try again." plus the link, no call made).
- Result: identical text in every locale (English, see U4); panel box 440 px wide at 1440 and the text never overflows its box (no clipped or off-screen element in any locale or viewport); `dir=rtl` set for `ar` only. The app does not ship Hebrew (16 locales: en ru zh fr es pt de it ja ko ar tr vi nl id pl), so `he` is not applicable; `ar` is the only RTL locale.
- Document width is 397 at 390 px and 327 at 320 px in all 192 captures (7 px horizontal scroll). It is inherited: upstream's `/auth`, `/auth/login` and 14 other auth pages have the same 397 px width on mobile.
- Under SSO the pages `/auth`, `/auth/forgot*`, `/auth/activate*`, `/auth/verify-email/<code>`, `/auth/native/invite-outcome` all end on the same panel (verify-email and invite-outcome redirect to `/auth/login`: the email-verification screen is not reachable in SSO mode, by design of 0006). `/auth/login-required` keeps upstream's text. Observation O1: the tab title on `/` and `/auth` in SSO mode is "SmartSocial Register" although the page is the sign-in panel.
- Screenshots: `login-panel/` (en, ru, de, ja, ar, pl: all states and viewports; `sso-route-*` for the route sweep).

## 6. "Postmill" still visible in the UI (patched, 455 states)

13 distinct strings, **all on the brand audit's intentional-left list** ([BRAND_AUDIT_V2.md](BRAND_AUDIT_V2.md)); none is new. Full list with routes in `data/postmill-sweep.json`.

| String | Route | On the left list |
| --- | --- | --- |
| "Can I trust Postmill?" (text and button), "Postmill is proudly open-source! ...", "Postmill allows you to schedule your posts ..." | `/billing` | yes (table A: `faq_*`) |
| "See the power of Postmill (click here)" link to `github.com/postmill-ai/postmill-app` | `/billing` | yes (`billing_see_the_power_of_postmill`) |
| "Postmill Templates", "Connect Postmill Templates", `templates.postmill.ai` | `/settings/templates` | yes (`template_store_*`, `sell-design-dialog.tsx:248`) |
| "The store must reach .../.well-known/postmill-identity ..." (backend-delivered protocol path) | `/settings/templates` | not named as a line, but it is the upstream identity-file path used by the template store; renaming it would break pairing |
| "Terms of Service", "Privacy Policy" links (`postmill.ai/terms`, `/privacy`) | `/auth`, signup | yes (`register.tsx:461,470`, open item O4: SmartSocial legal URLs) |
| "Documentation" link (`docs.postmill.ai`) | account menu | yes (`user-avatar-menu.tsx:185`) |

No "Postmill" in headings, sidebar, tab titles, composer, calendar, agent, files, designer, media, analytics, campaigns, settings (except Templates), notifications or any dialog that was opened. Not covered by this sweep: backend-sent emails, OpenAPI, MCP `serverInfo` ("Postmill MCP", known from 4a).

## 7. Console and network audit (all 444 rendered states)

Totals per tree: console error/warning lines 873 upstream / 896 patched, failed requests 408 / 411, HTTP >= 400 81 / 104. Common to both: stripe.js blocked, flag/avatar CDNs blocked, 404s for fixture files and placeholder ids, throttling 429s, socket.io 400 polling. Patched only (full list `data/console-network-summary.txt`):

| Patched-only | States | Class |
| --- | --- | --- |
| `500 GET /copilot/list` | 12 | UNEXPECTED, U1 |
| `404 GET /calendar-share?scope=ALL`, `404 GET /public/calendar-share/<token>` | 3 + 4 | intended, 0010 (U2 for the UI) |
| `ERR_ABORTED /uploads/parity-video.mp4` (5 patched, 1 upstream), `400 POST socket.io` (2), `429` (1; upstream has one on another URL) | 8 | noise, seen on both trees across the two runs |

No other new error. The 403 on the first `preferred-language` POST (fixture user without a saved preference) occurred on both trees.

## 8. Accessibility sanity (axe-core 4.11.1, offline copy, 28 page states x desktop and mobile x 2 trees)

Pages: a sample of 28 key routes and states (dashboard, calendar views, composer, settings, channels, agents, analytics, user security, files, campaigns, Add Channel modal, login; list in `data/axe-patched.json`). Both trees: 70 violation rule-instances in total (almost all `region` and one `landmark-one-main` per page, `aria-required-children` once in the composer); identical per page. **One regression**: the non-SSO login page has 10 `region` nodes on patched against 9 on upstream on desktop (5 against 4 on mobile): the text wordmark `div.gap-[10px]` sits outside a landmark where upstream's logo was an SVG. Moderate impact, no new rule. The SSO panel (`/auth/login`, `/auth/forgot` in SSO mode) has `landmark-one-main` 1 and `region` 6, the same rules as upstream's login form, and uses `role=status`/`role=alert` correctly. Focus order, labels and landmarks were not inspected beyond axe. Data: `data/axe-upstream.json`, `data/axe-patched.json`, `data/sso-sweep.json`.

## 9. Not verified

- Real Clerk, the real broker and host iframes: SSO panel driven with a mocked `GET /auth/oauth/GENERIC` only; no successful sign-in was rendered in this run (4a covered the combined smoke).
- Real providers: no Bluesky account, no OAuth flow, no publish; no MuAPI, no LLM (so agent chat replies, **tool-permission approval card**, AI Designer, generators, best-time analysis results are not seen); no Stripe (renewal reminders, billing contact, cancellation feedback, upgrade/downgrade at renewal not drivable); no storage provider.
- Real data volumes: 8 posts, 2 files, 1 campaign; no pagination, long lists or virtualised scroll states.
- Not driven: Media Settings on an uploaded item, Inbox saved replies and thread actions, setup guide / "Turn on AI", Designer Vertical Type and immersive editor, session revocation click, Leave organization confirm, calendar share with approvals ON (upstream version only recorded as the open modal and public page), light mode on all routes (45 light states), RTL (only the sign-in panel), non-English locales outside the sign-in panel.
- Browsers: Chromium 158 headless only. Not run: Firefox, WebKit, iOS Safari, real touch devices, high-DPI.
- Comparison limits: 11 states did not render on either tree (section 2); the classifier attributes pixel diffs to explained text diffs, spot-checked on 19 overlays, not on all 151 states that keep a brand-neutral pixel difference above 3e-5; accessibility was axe plus the SSO panel roles only; the `i-designer-canvas` and `/media/ai-designer` pixel differences are timing (they differ between two runs of the same tree).
- Observations that are not differences (same on both trees, left as they are): the auth shell says "45+ social & chat channels, one composer" and "Create. Post. Track. Engage." on a Bluesky-only product (O2); publish/schedule wording that 0011 did not cover remains in the pause-all dialog ("Nothing will be published from <org> until you resume"), "Published (7d)", "Recent publish failures need action", webhooks and notification text (O3); the composer bottom bar overlaps "Plan for now" / "Post now" with the Repeat box at 1440 px on both trees (O4).

## 10. Reproduce

`docs/postmill/evidence/ui-parity-v2/README.md` lists the scripts and the order. Rig and trees live under the scratch `v2parity/` (see its `START.md`); nothing in this report needs a network database or a real credential.

## PM-03 update (patches 0025 and 0026, Chromium re-run on the final tree)

The state matrix was re-run on the final tree (130 route states at 1440x900 and 390x844, plus 63 interaction flows and 13 creative-suite flows, upstream against patched, external requests blocked, fixture user). All 260 route captures rendered in both trees; 194 are identical and the 66 that differ are explained by planning wording, provider gating, the brand letters (`PO` to `SM`), a port in a URL, or a fixture toast race; none is unexplained. With `SMARTVIDEO_SSO=1 SMARTVIDEO_SCALE_TO_ZERO=1` on the patched tree the same route states give 109 identical-and-working, 18 intentionally-different (the SSO sign-in shell replaces the Postmill login, register and forgot pages) and 3 modified-by-patch. New control: Matrix "Sync now" on Settings, Comms (driven; see the evidence README). The interaction flows were not repeated under the deployment env. Details: [FEATURE_PARITY_REPORT_V2.md](FEATURE_PARITY_REPORT_V2.md) section v3.5.

