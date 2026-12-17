# Slice: analytics (checklist section 19) and production testing (section 24)

Branch `claude/slice-analytics-testing`, written 2026-12-16. Nothing was applied to a live database and nothing was run at smartvid.app.
The checklist and the audit document were not edited; the last section lists the lines whose status should change.

## What was added

| Area | Files |
|---|---|
| Database (migration FILE, not applied) | `supabase/migrations/20261216130000_outreach_engagement_thumbnail_clicks.sql` (down SQL in its header) |
| SQL tests (scratch Postgres 16, shim tables) | `supabase/tests/80_outreach_engagement_assertions.sql`, `supabase/tests/run-outreach-engagement-assertions.sh` |
| Thumbnail click tracking | `src/lib/outreach/thumbnailTrack.js`, `email.js` (picture link carries `tv`), `ShareModal.js`, `OutreachStudio.js`, `src/pages/WatchPage.jsx` |
| Calendar booking tracking | `src/lib/outreach/bookingTrack.js`, `WatchPage.jsx` |
| Engagement report (range, filters, comparisons, CSV) | `src/lib/outreach/engagementReport.js`, `src/components/outreach/EngagementReport.js`, `publishClient.js` (`fetchContactEngagement`, `fetchThumbnailPerformance`) |
| Capability detector and warnings | `src/lib/outreach/capabilities.js` (SIMD, cross-origin isolation, OffscreenCanvas, recording formats, `compatWarnings`, `lookupStorage`), banner and Checks list in `OutreachStudio.js` |
| Browser tests | `tests/e2e/outreach-scale/outreach-production.spec.js`, `playwright.outreach-production.config.js` |
| Docs | `BROWSER_COMPATIBILITY_MATRIX.md` (repo root), this file, `src/data/askKb/outreach.json` |

The migration must be applied before the report and thumbnail comparison show numbers; until then the report card says so instead of showing zeros, and the page's click call is ignored by the server (it calls a function that does not exist yet, which fails quietly).

## Section 19: every line that was not "Complete and verified"

| Line | Finding | Evidence |
|---|---|---|
| Unique visitor estimation | **Already existed for a single video, now also per prospect.** A random 24-character id kept in the viewer's `localStorage` (never when consent is anonymous or off), hashed again on the server; exact distinct counts per day. No fingerprinting. Added `unique_viewers` per prospect and in the CSV | `analyticsClient.js` (STORAGE_KEY `sv_viewer`, `consentMode`), `video_analytics_summary.unique_viewers` over `video_daily_viewers` (migration 20261112020000), new `video_contact_engagement`; SQL test "acme: 2 sessions, 1 unique viewer" |
| Video pause tracking | **Existed as raw events, never reported. Now reported.** `pause` events were stored (`video_events.type='pause'`, foreground only, not on tab hide or at the end); added per-prospect `pauses` | `analyticsClient.js` `onPlayerChange`; `video_contact_engagement.pauses`; SQL test "pauses 2" |
| Video replay tracking | **Same.** `replay` event (play again after finishing, from before the half-way point); now `replays` per prospect | same; SQL test "replays 1" |
| Thumbnail click tracking | **Built.** Email picture link carries `?tv=<design>`; the page records one click per viewing session through `record_thumbnail_click` (anon-callable, validated, de-duplicated, 5000 per video per hour cap). Nothing is sent when the viewer opted out. Verified in real Chromium: 1 request with exactly 4 fields with consent, 0 requests and 0 analytics batches with `?consent=off` | `thumbnailTrack.js`, tests `thumbnailTrack`, `thumbnailClickWatch`, Playwright "public video page" |
| Campaign comparison | **Built** (client side) from the existing per-campaign summaries: opened, watched, finished, clicks, leads with rates that need a denominator; a leader only when two campaigns each have 10 or more opened prospects | `engagementReport.compareCampaigns`, tests `engagementReport`, `EngagementReport` |
| Thumbnail performance comparison | **Built.** Per design: clicks, what those sessions did (played, finished, button click), rates, same 10-click rule. Only for links made after this change (older links have no tag) | `video_thumbnail_performance`; SQL tests "layoutB clicks played 1 of 2"; `compareThumbnails` |
| Date filtering | **Existed for the single-video Analytics tab** (`periodRange`). **Built for the Outreach report**: 7, 30, 90 days and all time, applied inside the new functions (UTC days) | `analyticsData.periodRange`; `rangeFor`, SQL test "a range with no days returns nothing". A custom date range picker was not built for Outreach |
| Business filtering | **Built**: filter by prospect name, business or email text. Business names exist for the campaign open in this browser only; other campaigns show "Contact <id>" | `filterReport`; limit noted in the UI |
| Campaign filtering | **Built**: the report is per campaign (a selector); the comparison table lists all campaigns | `EngagementReport.js` |
| Export analytics reports | **Built**: CSV of exactly the rows on screen, cells starting with `= + - @` neutralised | `reportCsv`, tests |

| Partial line | Finding | Evidence |
|---|---|---|
| Video engagement heatmaps | Exists for published videos in Projects > Analytics (click heatmap, scroll and per-second watch buckets, retention bars, CSV and printable report). Not shown inside the Outreach studio. Left PARTIAL: not re-run in a browser here | `HeatmapsSection.jsx`, `heatBuckets.js`, `retentionPoints` |
| Lead conversion tracking | Leads are counted and `lead_conversion_rate` (leads per session) exists. Conversions are form leads, not sales; there is no sales signal to count. Stays PARTIAL by definition | `video_analytics_summary` |
| Calendar booking tracking where supported | **Built for Calendly** (the only common calendar that tells its parent page): a booking counts as a button click labelled "Booked a time", once per session, payload never read. Cal.com, Google and Microsoft calendars cannot be detected from the page | `bookingTrack.js`, test `bookingTrack` (jsdom). Not run against the real Calendly widget (no network) |

Also checked and unchanged: the "Complete and verified" 19 line (views, plays, watch duration, drop-off, CTA clicks, leads, per-prospect and campaign analytics, scoring, hot prospects, notifications, consent). Scoring was reused as is: rule-based, reasons shown, no probabilities. The report only reads.

## Section 24: every line that was not "Complete and verified"

| Line | Finding | Evidence |
|---|---|---|
| Chrome compatibility | **Verified in Chrome for Testing 158 on Linux (headless).** Same engine in two builds (Playwright's and `/usr/bin/google-chrome`; both report 158). Stays honest: that is one engine | Playwright run, 4 of 4 tests, both builds |
| WASM fallback where supported | Detector reports WebAssembly, SIMD, cross-origin isolation; warnings say models fall back from WebGPU to WebAssembly and from threads to one thread. The fallback path itself (running a model on WASM without WebGPU) was not run | `capabilities.js` tests; matrix |
| Slow-device performance | **Smoke-tested** with CPU at 4x and 6x slower (CDP), 100 contacts: usable in about 6 s, 3 long tasks. Not a real device | `throttle-chromium.json` numbers in the matrix |
| Local storage limits | Quota read (`lookupStorage`: 10240 MB in this profile) and a 200 MB free-space warning exists in preflight (unit-tested). Behaviour when the quota is actually exhausted was not run | `preflight.test.js`, matrix |
| Failed export recovery | Retry exists for uploads, single prospects and campaign resume (56 targeted tests pass). No test fails a whole export in a browser | `retryBackup`, `prospectRetry`, `campaignRunner`, `recorder` tests |
| Cross-user data isolation | **Verified for the new table and functions** on scratch Postgres 16 (plain and with the hardening preamble): user B sees none of A's clicks or numbers, cannot insert, anon cannot read or call the reports, DOWN removes everything. Existing tables: covered by `50_assertions.sql` in the repo, not re-run | `run-outreach-engagement-assertions.sh`: 21 assertions pass |
| Existing entitlement compatibility | Not touched and not tested here | none |
| Published video page functionality | **Verified in real Chromium with a stand-in service**: page mounts, analytics batch sent, thumbnail click recorded once, silent when opted out, no paid host contacted. Real media playback and the real database were not used | Playwright "public video page" |
| Edge, Safari, Firefox, Android, iPhone compatibility | **Not run.** `npx playwright install firefox webkit` is refused here (HTTP 403 for `playwright.download.prss.microsoft.com` and `cdn.playwright.dev`). No device. Marked "Not run" per browser in the matrix, not guessed | `BROWSER_COMPATIBILITY_MATRIX.md` |
| Long recording performance | **Partly**: the real recording engine ran 30 s at 4x slower CPU with a fake camera (about 1.2 to 1.6 MB, no stall). A long (hours) take and memory growth were not measured | `recording-chromium.json` numbers in the matrix |
| Interrupted recording recovery | **No recovery code exists.** The engine writes a chunk to OPFS every 10 s, so a partial file survives a crash, but nothing lists or restores it. Buildable later (list orphan files at studio open and offer them); not built here | `startRecorder.js`, `fileStorage.js` |
| Interrupted model download recovery | **No code of our own** (the library caches each model file separately). Not testable here without a model host | `modelManager.js` |
| Preview and export consistency | Not tested | none |
| Verify production at smartvid.app | Blocked, unchanged | checklist |

Also for the complete 24 line: the detector gained SIMD, cross-origin isolation, OffscreenCanvas, recording formats and a storage lookup, and the studio shows a banner at the top of the editor (blockers and warnings only) plus the full list with a fallback sentence under Browser check. "No unexpected paid API calls": a listener on every request attempted in the studio walk and the public page found 0 requests to paid hosts and 0 requests blocked by the stand-in; the stand-in's own counters for voice, lip-sync and screenshot calls were 0. The listener starts after the studio loads, so the stand-in's blocked-request counter (whole run) is the stronger check.

## Not done, and why

- Firefox, WebKit: blocked by the network policy (above).
- Custom date range picker for the Outreach report (presets only).
- Names for campaigns other than the one open in this browser.
- Orphan recording recovery and model download recovery (no code to test; building them was out of this slice's size).
- A thumbnail click is a page open from a tagged link. A mail client that opens links in advance can add one. The report says so.

## Lines whose status should change

Section 19 checklist (`Missing or not verified` row of 10): split it.
- "Complete and verified" (new code plus unit tests, SQL tests on scratch Postgres, real-Chromium run for the click; **after the lead applies the migration**): Video pause tracking; Video replay tracking; Thumbnail click tracking; Thumbnail performance comparison; Date filtering; Business filtering; Campaign filtering; Export analytics reports; Campaign comparison. Suggested wording for Notes: "lib/outreach/engagementReport.js, EngagementReport.js, thumbnailTrack.js; migration 20261216110000 (unapplied); tests engagementReport, EngagementReport, thumbnailTrack, thumbnailClickWatch, 80_outreach_engagement_assertions. Date presets only; business names only for the campaign open in this browser."
- Unique visitor estimation: "Complete and verified" (random consented id, exact distinct counts; single video from before, per prospect now).
- "PARTIAL" row (3): keep "Video engagement heatmaps" and "Lead conversion tracking" PARTIAL; change "Calendar booking tracking where supported" to PARTIAL with note "Calendly booking detected via its message (bookingTrack.js, unit-tested); other calendars cannot be detected; not run against the live widget".

Section 24:
- Move to "Complete and verified": nothing fully; the capability, warning and permission line was already complete (extend its Notes with SIMD, isolation, OffscreenCanvas, recording formats, banner).
- "Chrome compatibility" and "Published video page functionality": keep PARTIAL, add "real Chromium 158 run, 4 of 4 (outreach-production.spec.js)".
- "Slow-device performance": keep PARTIAL, add the CDP numbers.
- "Cross-user data isolation": keep PARTIAL; add "new table and functions verified on scratch Postgres (21 assertions); the unapplied migration for the other tables is unchanged".
- "Long recording performance": move from Missing to PARTIAL ("30 s at 4x slower CPU only").
- Edge, Safari, Firefox, Android, iPhone, Interrupted recording recovery, Interrupted model download recovery, Preview and export consistency: stay Missing; add "Firefox and WebKit install refused by the network policy" and "no recovery code".
- The checklist counts (section totals) change with the rows above.
