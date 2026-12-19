# UI and UX parity report: SmartSocial (patched Postmill) against pristine upstream Postmill

Run date 2026-12-19. Pinned upstream: `postmill-ai/postmill-app` commit `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). Repository branch `claude/stoic-ramanujan-5qq1d1`. This file is identical in remix-new-editor and OpenHiggsBolt, and so is `docs/postmill/evidence/ui-parity/`.

**Result in one paragraph.** The frontend we ship (all nine patches plus the brand layer applied to a copy of `vendor/postmill`) was built and rendered in a real Chromium next to the pristine upstream frontend, against the same backend and database, in 364 states per build (361 rendered on both builds, 3 not rendered on either, see below). Every rendered state is either pixel-identical to upstream, or differs only by the intended changes (brand, Bulk Create "Output" choice, Bluesky provider text). After the brand text is made neutral and the logos are hidden, 353 of 361 compared screenshots are pixel-identical, 4 differ because of the added Bulk Create "Output" choice (intended, item 3), and 4 more differ by 2 to 8 millionths of the pixels, which is the same size as the difference between two runs of the same upstream build. **No UNEXPECTED difference was found among the 361 rendered states.** That statement is limited to what was rendered; the "Not verified" section lists what was not, and it is long. The upstream frontend vitest suite passes on both trees (4012 of 4012 upstream, 4099 of 4099 patched); no test that passes upstream fails on the patched tree.

## 1. Method

**Rig (all local, nothing deployed, no production data, no network database).**

| Piece | Version / detail |
| --- | --- |
| Node, package manager | Node v24.22.3 (`/opt/node24`), pnpm 10.34.4, `pnpm install --frozen-lockfile` on both scratch trees |
| Web framework | Next.js 16.4.2 production build (Turbopack), identical env and flags for both frontends (`dotenv -e ../../.env -- next build`, same `.env`) |
| Backend | ONE backend, built with `nest build` from the PATCHED tree, run for both frontends on :3000 (the current patches change a few API endpoints). The upstream frontend was therefore paired with the patched backend, not with an upstream backend |
| Data stores | local throwaway PostgreSQL 16.15 (database `postmill`, pgvector) and Redis 7.0.15 on :6390 |
| Browser | Playwright 1.63.0, Chromium 158.0.8127.88 headless (`--no-sandbox --no-proxy-server`), viewports 1440x900 and 390x844 (mobile emulation, touch), `en-US`, UTC, device scale 1 |
| Test runner | vitest 4.1.11 (the frontend package's own `vitest run`) |
| Image diff | Pillow 13.0.0, NumPy 2.5.3 |

**A/B pair.** `upstream/` is `git archive` of the pinned commit (equal to `vendor/postmill` apart from `.github`, `.gitattributes`, `SMARTVIDEO_PROVENANCE.md`). `patched/` is `vendor/postmill` after `services/postmill/apply-patches.sh` (patches 0001 to 0009) and `services/postmill/brand/apply-brand.mjs`. Both were built, then served ONE AT A TIME on the same port :4200 against the same backend. `vendor/`, the patch files and the brand layer were not touched.

**Auth and data.** A development-only fixture: a session JWT for the existing local fixture user, signed with the local throwaway `JWT_SECRET` (never printed or committed), set as the `auth` cookie. Public and auth pages were rendered without the cookie. The `mode` cookie selects dark (default) or light. Fixture rows were inserted into the throwaway database so the screens have something to show (`scripts/seed.sql`, `scripts/seed2.sql`; removed at the end by `scripts/unseed.sql`): one Bluesky channel, seven posts (published, scheduled, draft, error), a campaign with a share token, a design share token and an analytics share token. Nothing was published anywhere.

**Making screenshots comparable.** Date frozen with `page.clock.setFixedTime(2026-12-17T12:00Z)`, `reducedMotion: reduce`, a style tag that disables animations, transitions and the caret, wait for network idle plus 1 s, full-page screenshots, nothing masked. External hosts (gravatar, stripe.js, ui-avatars) are unreachable in the sandbox and so fail the same way on both builds.

**Comparison per state (`scripts/compare.py`, `scripts/classify.py`).**
1. Visible text: `document.body.innerText` lines, with `SmartSocial` mapped to `Postmill` (case variants too) in the patched text, compared as multisets.
2. Controls: every visible button, link, input, select, tab, switch and option, matched by tag, role and accessible name (brand-normalised), compared on bounding box (differences over 2 px reported), `href` and `type`.
3. Pixels: a changed pixel is one where any RGB channel differs by more than 12 of 255. Differing regions are found on a 24 px grid.
4. **Brand-neutral pixel diff (what makes "intended" provable).** After the normal screenshot the page is modified in place on both builds: every text node containing Postmill or SmartSocial becomes `BRANDNAME`, the provider initials `PO`/`SM` become `XX`, and the logo and wordmark elements are hidden with `visibility:hidden` (their layout boxes stay). A second screenshot is taken and diffed. Whatever still differs after that is not explained by the brand, and is either an intended non-brand change or UNEXPECTED. The neutralised capture hid nothing else: the selectors that could also match ordinary images (`img[src*=logo]`, `img[src*=postmill]`) matched no element in any of the 128 route URLs on the patched build.
5. Backend calls: the set of backend URLs each page called (3346 calls on upstream, 3348 on patched; the set of distinct `METHOD path` pairs is identical in every state; the 2 extra calls are timing).

**Noise floor.** The whole upstream capture was run twice (before the final run; `compare-noise` in the results data). Between two runs of the same upstream build: 335 states compared, 7 with any pixel difference, largest 0.0021 % of the pixels (2.1e-5); two states had a text difference (`/media/kling` and `/media/wan` rendered their provider page in one run and not in the other, a loading-timing flake). Any state whose brand-neutral difference is at or under 3e-5 is therefore recorded as noise.

**Classification.** INTENDED means it maps to one of the five groups in the task brief: (1) brand, (2) seamless login, (3) Bulk Create dialog, (4) publishing UX, (5) invisible plumbing. UNEXPECTED means a visible difference that maps to none of them. Each INTENDED difference below names the source file.

## 2. Counts

| Item | Count |
| --- | --- |
| Page routes under `apps/frontend/src/app` (`page.tsx`, both route groups plus `share/` and `(extension)`/`(provider)`) | 127 |
| Route handlers (`route.ts`, API-only, not screens: uploads, Apple callback, two Meta callbacks) | 4, not screenshotted |
| Route states per build (127 page routes + the logged-out `/`), desktop 1440x900 and mobile 390x844, dark, plus light on 12 representative routes | 280 screenshots (128 URLs x 2 viewports = 256, plus 24 light) |
| Interaction states per build (30 scripted interactions x 2 viewports, plus 4 light) | 64 |
| Seeded-data route states per build (10 states x 2 viewports) | 20 |
| **Total attempted, per build** | **364** (728 browser sessions across the two builds, plus 10 more for the SMARTVIDEO_SSO login, see 4.9) |
| Rendered on both builds | **361** |
| Not rendered (same on both builds) | **3**: `i-settings-tab-team` (mobile), `i-settings-tab-webhooks` (mobile), `i-designer-browse-templates` (mobile). In the 390 px layout the scripted click target was not clickable within 30 s on either build (the settings side menu and the "Browse templates" button are not reachable the same way on a phone). The screenshots of the failed attempts are kept in the scratch run only. The desktop versions of the same three interactions rendered |
| Matched controls | 10,936 visible controls on upstream, all matched on patched; 0 differ in `href` or `type`; 110 position/size deltas over 2 px in 63 states (all explained in 4.6 and 4.7); the patched build has 8 extra controls (the 2 Output radio inputs in 4 Bulk Create states) |
| Visible text lines compared | 17,868 on upstream |
| Page title differences | 329 of 361 states differ in `<title>` only by Postmill/SmartSocial; 0 after normalising |
| Final URL (redirect) differences | 0: both builds redirect identically (16 URLs redirect, for example `/` to `/dashboard`, `/agents` to `/agents/new`, `/brands/<id>` to `/brands`, `/settings/ai` to `/settings/ai/llm-providers`) |
| Raw pixel difference (before neutralising) | 333 of 361 states (329 brand/logo only, 4 Bulk Create), 28 are pixel-identical |
| Brand-neutral pixel difference | 8 of 361: 4 Bulk Create (intended), 4 at noise level (2e-6 to 8e-6) |

What "rendered" means here: the page loaded and drew. 127 page routes were loaded, but not all of them show a data screen. By route: 16 redirect to another screen; several were loaded with a placeholder id or token and show the app's own empty or error state (`/p/<id>` "Post not found", `/campaigns/<placeholder>` "Campaign not found", `/profile/<placeholder>`, `/share/analytics|campaign/<placeholder>` "Report unavailable", `/integrations/social/x` "Could not add provider", `/oauth/authorize` "Authorization Error", `/err`); `/agents` and `/agents/<id>` show "AI is not configured" (no LLM provider in the rig); `/provider/x` is an empty page. The campaign detail, campaign report, public campaign report, public analytics report and public design share pages were additionally rendered with real fixture data (seeded states). The Postmill upstream backend at this commit has no `/public/posts/:id` route, so `/p/<id>` can only ever show "Post not found" on either build, which means the preview page header change (brand item 1) was NOT visible in any render.

## 3. Differences found, classified

All differences found between the two builds, grouped by cause. Class INTENDED cites the group of the brief; the source column names the file that causes it. "States" counts the screenshots (of 361 compared) where it shows.

| # | Difference | Where | Class | Source (patch and file) | States |
| --- | --- | --- | --- | --- | --- |
| D1 | Product mark: upstream inline SVG mark (viewBox 60x60) replaced by the SmartSocial app icon `<img src="/smartsocial/<set>/icon-192.png">`, rounded; default (lime) icon set rendered | sidebar top-left, auth pages, setup wizard, designer/media shells | INTENDED, item 1 | patch 0007: `apps/frontend/src/components/new-layout/logo.tsx` (`Logo`), new `use-brand.ts`, `smartsocial-brand.ts`, `public/smartsocial/*` | every state that draws the logo (150 have the logo region as a diff region) |
| D2 | Wordmark: upstream inline SVG lettering "postmill" replaced by HTML text "Smart" + "Social" (accent colour, or gradient on one icon set); the text is now selectable and appears in the visible-text diff as one extra line `SmartSocial`. The header "Home" link is 63.3 px (compact) or 82.8 px (wide) wider | dashboard and app header, auth pages, setup, billing | INTENDED, item 1 | patch 0007: `new-layout/wordmark.tsx`, `ui/logo-text.component.tsx` (now `<Wordmark height={33}/>`) | 14 states with a moved "Home" link; 38 states list the extra text line |
| D3 | Product name in UI strings: `Postmill` to `SmartSocial` (sidebar "Logout from SmartSocial", settings card descriptions, setup wizard, billing and marketing text kept, headings such as "WELCOME TO SMARTSOCIAL", page `<title>`s such as "SmartSocial Login") | everywhere | INTENDED, item 1 | brand layer `services/postmill/brand/apply-brand.mjs` (about 318 strings, all 16 locales; English rendered) and patch 0007 titles | 329 titles; all text differences are exactly this token |
| D4 | Provider initials follow the provider name: card "Postmill Storage" shows `PO`, "SmartSocial Storage" shows `SM` | Settings, File Storage, Storage Providers | INTENDED, item 1 (derived from D3) | `components/shared/provider-icon.tsx` unchanged; input string changed by the brand layer | 4 (2 URLs, desktop and mobile) |
| D5 | Layout shifts caused by the longer name "SmartSocial" (11 characters, "Postmill" 8): "Logout from SmartSocial" button 32.2 px wider (41 states); on the 390 px Settings page two card descriptions wrap onto an extra line, so the page is 39 px taller (390x2622 to 390x2661) and the cards below move 19.5 or 39 px; the "Create Key" button on the mobile Developers page moves 3.5 px | settings screens | INTENDED, item 1 (consequence of D3). Proof: with the brand text replaced by an equal-width token and the logos hidden, these pages are pixel-identical | same files as D3 | 41 + 3 + 1 |
| D6 | Bulk Create dialog: new "Output" fieldset with two radio inputs, "Static PNG (original)" (checked by default) and "Personalized video (SmartVideo)"; everything below it moves down 61.1 px on desktop and 95.7 px on mobile. With PNG selected the original controls are all present with the same names and `href`/`type`; the original "Choose CSV or TSV file", "Preview first row" and "Create N variations" buttons are unchanged apart from the shift | Designer, File, Bulk Create (with and without a CSV loaded) | INTENDED, item 3 | patch 0002 (bulk-create video output): `media-tools/designer/bulk-create-dialog.tsx`, new `bulk-video/*` | 4 states (desktop and mobile, empty and with a 3-row CSV loaded) |
| D7 | Bluesky provider description string returned by the backend for the Add Channel tile: "Connect with your Bluesky handle and an app password (not your main password) ... SmartVideo does not register a Bluesky developer app." exists in the page text; no pixel difference (it is not drawn) | Add Channel, after clicking Bluesky (desktop) | INTENDED, item 4 | patch 0009: `libraries/providers/bluesky/src/v1/social.adapter.ts` (description) | 1 |
| D8 | Login: with `SMARTVIDEO_SSO=1` on the patched frontend, `/auth` and `/auth/login` show no login or registration form; they start the SmartVideo sign-in ("Signing you in..." and, when the broker is not reachable as here, "Sign-in did not finish / Could not start the sign-in. Please try again. / Try again"). Upstream shows its Sign In / Sign Up forms | `/auth`, `/auth/login`, logged-out `/` | INTENDED, item 2 | patch 0006: `app/(app)/auth/page.tsx`, `auth/login/page.tsx`, new `components/auth/smartvideo-sign-in.tsx` | 10 states, captured on a patched server started with `SMARTVIDEO_SSO=1`; without that variable the patched pages are identical to upstream apart from D1 to D3 |

**UNEXPECTED differences: none found among the 361 rendered states.**

Things that were looked for and are NOT different: every route redirects the same way; the same backend URLs are called; links and input types are the same; light mode and dark mode differ only by D1 to D3; the composer (empty, with a channel selected and text typed, and with the "Add to Calendar" menu open showing "Post now"), the Add Channel dialog, the week/month/day/list calendar, the post details modal, the notifications, account and create-new menus, the settings shell and tabs, the designer canvas, File menu, Browse templates, the files page, all 49 `/media/*` page routes and the setup wizard are pixel-identical after the brand-neutral step (the calendar views at noise level, 2e-6 to 8e-6).

## 4. State table

Pixel columns are "raw / brand-neutral" as a share of changed pixels: raw is the straight comparison, brand-neutral is after replacing brand text and hiding logos (0 means pixel-identical). Class: `identical` (also raw 0), INTENDED with the cause and group number. A cell reading NOT RENDERED means the attempt failed on both builds. Mobile is 390x844 dark. Light-mode states (12 routes on desktop and mobile, 4 interactions on desktop) are in the results data; they behave like their dark counterparts. The interaction ids are described under the table.

| State | URL | Desktop 1440 | Mobile 390 | Class |
| --- | --- | --- | --- | --- |
| `r-agents-cparity0post0000000000002` | /agents/cparity0post0000000000002 | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-agents` | /agents -> /agents/new | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-analytics-v2` | /analytics/v2 -> /analytics | 0.24% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-analytics` | /analytics | 0.24% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-auth-activate-parity-code` | /auth/activate/parity-code | 0.50% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `r-auth-activate` | /auth/activate | 0.50% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `r-auth-forgot-parity-token` | /auth/forgot/parity-token | 0.50% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `r-auth-forgot` | /auth/forgot | 0.50% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `r-auth-login-required` | /auth/login-required | 0 / 0 | 0 / 0 | identical |
| `r-auth-login` | /auth/login | 0.50% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `r-auth` | /auth | 0.50% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `r-billing-lifetime` | /billing/lifetime -> /billing | 0.20% / 0 | 0.15% / 0 | INTENDED: brand (1) |
| `r-billing` | /billing | 0.20% / 0 | 0.15% / 0 | INTENDED: brand (1) |
| `r-brands-cparity0placeholder00000001-kit` | /brands/cparity0placeholder00000001/kit -> /brands | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-brands-cparity0placeholder00000001-knowledge` | /brands/cparity0placeholder00000001/knowledge -> /brands | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-brands-cparity0placeholder00000001-voice` | /brands/cparity0placeholder00000001/voice -> /brands | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-brands-cparity0placeholder00000001` | /brands/cparity0placeholder00000001 -> /brands | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-brands-knowledge` | /brands/knowledge | 0.27% / 0 | 0.30% / 0 | INTENDED: brand (1) |
| `r-brands` | /brands | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-campaigns-cparity0placeholder00000001-report` | /campaigns/cparity0placeholder00000001/report | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-campaigns-cparity0placeholder00000001` | /campaigns/cparity0placeholder00000001 | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-campaigns` | /campaigns | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-comments` | /comments -> /replies | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-dashboard` | /dashboard | 0.21% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-err` | /err | 0.24% / 0 | 0.29% / 0 | INTENDED: brand (1) |
| `r-files` | /files | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-integrations-social-x` | /integrations/social/x | 0 / 0 | 0 / 0 | identical |
| `r-media-ai-designer` | /media/ai-designer | 0.30% / 0 | 0.12% / 0 | INTENDED: brand (1) |
| `r-media-azure` | /media/azure | 0.27% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `r-media-bedrock` | /media/bedrock | 0.27% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `r-media-black-forest-labs` | /media/black-forest-labs | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-deepgram` | /media/deepgram | 0.27% / 0 | 0.26% / 0 | INTENDED: brand (1) |
| `r-media-deepinfra` | /media/deepinfra | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-designer-view_id_cmxppm20b000d7d1m57v8dohn` | /media/designer/view?id=cmxppm20b000d7d1m57v8dohn | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-media-designer` | /media/designer | 0.32% / 0 | 0.37% / 0 | INTENDED: brand (1) |
| `r-media-did` | /media/did | 0.27% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `r-media-elevenlabs` | /media/elevenlabs | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-fal` | /media/fal | 0.27% / 0 | 0.27% / 0 | INTENDED: brand (1) |
| `r-media-fireworks` | /media/fireworks | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-gateway` | /media/gateway | 0.27% / 0 | 0.26% / 0 | INTENDED: brand (1) |
| `r-media-genviral` | /media/genviral | 0.27% / 0 | 0.27% / 0 | INTENDED: brand (1) |
| `r-media-google-ai` | /media/google-ai | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-groq` | /media/groq | 0.27% / 0 | 0.26% / 0 | INTENDED: brand (1) |
| `r-media-hedra` | /media/hedra | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-heygen` | /media/heygen | 0.27% / 0 | 0.26% / 0 | INTENDED: brand (1) |
| `r-media-higgsfield` | /media/higgsfield | 0.27% / 0 | 0.26% / 0 | INTENDED: brand (1) |
| `r-media-ideogram` | /media/ideogram | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-kling-ai` | /media/kling-ai | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-kling` | /media/kling -> /media/fal | 0.27% / 0 | 0.27% / 0 | INTENDED: brand (1) |
| `r-media-leonardo` | /media/leonardo | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-ltx` | /media/ltx | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-luma` | /media/luma | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-minimax` | /media/minimax | 0.27% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `r-media-openai` | /media/openai | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-openrouter` | /media/openrouter | 0.27% / 0 | 0.26% / 0 | INTENDED: brand (1) |
| `r-media-pika` | /media/pika | 0.27% / 0 | 0.27% / 0 | INTENDED: brand (1) |
| `r-media-queue` | /media/queue | 0.27% / 0 | 0.19% / 0 | INTENDED: brand (1) |
| `r-media-qwen` | /media/qwen | 0.27% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `r-media-recraft` | /media/recraft | 0.27% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `r-media-reelfarm` | /media/reelfarm | 0.27% / 0 | 0.23% / 0 | INTENDED: brand (1) |
| `r-media-replicate` | /media/replicate | 0.27% / 0 | 0.26% / 0 | INTENDED: brand (1) |
| `r-media-runway` | /media/runway | 0.27% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `r-media-siliconflow` | /media/siliconflow | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-stability-ai` | /media/stability-ai | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-stock-audio` | /media/stock-audio | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-media-stock-icons` | /media/stock-icons | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-media-stock-photos` | /media/stock-photos | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-media-stock-stickers` | /media/stock-stickers | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-media-stock-vectors` | /media/stock-vectors | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-media-stock-videos` | /media/stock-videos | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-media-suno` | /media/suno | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-tavus` | /media/tavus | 0.27% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `r-media-togetherai` | /media/togetherai | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-vertex` | /media/vertex | 0.27% / 0 | 0.26% / 0 | INTENDED: brand (1) |
| `r-media-wan` | /media/wan | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media-xai` | /media/xai | 0.27% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-media` | /media | 0.27% / 0 | 0.10% / 0 | INTENDED: brand (1) |
| `r-modal-normal-x` | /modal/normal/x | 0 / 0 | 0 / 0 | identical |
| `r-no-workspace` | /no-workspace | 0.11% / 0 | 0.41% / 0 | INTENDED: brand (1) |
| `r-notifications` | /notifications | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-oauth-authorize` | /oauth/authorize | 0.27% / 0 | 1.02% / 0 | INTENDED: brand (1) |
| `r-p-cparity0post0000000000002` | /p/cparity0post0000000000002 | 0 / 0 | 0 / 0 | identical |
| `r-posts-post-cparity0post0000000000002` | /posts/post/cparity0post0000000000002 | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-posts-post` | /posts/post | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-posts` | /posts | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-profile-cparity0placeholder00000001` | /profile/cparity0placeholder00000001 | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-provider-add` | /provider/add | 0 / 0 | 0 / 0 | identical |
| `r-provider-x` | /provider/x | 0 / 0 | 0 / 0 | identical |
| `r-replies` | /replies | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-root-loggedout` | / -> /auth | 0.50% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `r-root` | / -> /dashboard | 0.21% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `r-settings-ai-brands-cparity0placeholder00000001` | /settings/ai/brands/cparity0placeholder00000001 -> /brands | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-ai-brands` | /settings/ai/brands -> /brands | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-ai-llm-providers` | /settings/ai/llm-providers | 0.31% / 0 | 0.07% / 0 | INTENDED: brand (1) |
| `r-settings-ai-model-defaults` | /settings/ai/model-defaults | 0.31% / 0 | 0.23% / 0 | INTENDED: brand (1) |
| `r-settings-ai-prompt-library` | /settings/ai/prompt-library | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-ai-prompt-templates` | /settings/ai/prompt-templates | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-ai` | /settings/ai -> /settings/ai/llm-providers | 0.31% / 0 | 0.07% / 0 | INTENDED: brand (1) |
| `r-settings-approved-apps` | /settings/approved-apps | 0.43% / 0 | 0.45% / 0 | INTENDED: brand (1) |
| `r-settings-autopost` | /settings/autopost | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-broadcast` | /settings/broadcast | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-channels` | /settings/channels | 0.50% / 0 | 1.11% / 0 | INTENDED: brand (1) |
| `r-settings-comms` | /settings/comms | 0.49% / 0 | 1.06% / 0 | INTENDED: brand (1) |
| `r-settings-content-ai-media` | /settings/content/ai-media | 0.31% / 0 | 0.07% / 0 | INTENDED: brand (1) |
| `r-settings-content-content-packs` | /settings/content/content-packs | 0.41% / 0 | 0.52% / 0 | INTENDED: brand (1) |
| `r-settings-content-media-defaults` | /settings/content/media-defaults | 0.31% / 0 | 0.03% / 0 | INTENDED: brand (1) |
| `r-settings-content-sets` | /settings/content/sets | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-content-signatures` | /settings/content/signatures | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-content` | /settings/content -> /settings/content/ai-media | 0.31% / 0 | 0.07% / 0 | INTENDED: brand (1) |
| `r-settings-data` | /settings/data | 0.31% / 0 | 0.33% / 0 | INTENDED: brand (1) |
| `r-settings-developers` | /settings/developers | 0.55% / 0 | 1.04% / 0 | INTENDED: brand (1) |
| `r-settings-shortlinks` | /settings/shortlinks | 0.31% / 0 | 0.11% / 0 | INTENDED: brand (1) |
| `r-settings-storage-audit` | /settings/storage/audit | 0.67% / 0 | 1.25% / 0 | INTENDED: brand (1) |
| `r-settings-storage-providers` | /settings/storage/providers | 0.77% / 0 | 0.78% / 0 | INTENDED: brand (1) |
| `r-settings-storage-usage` | /settings/storage/usage | 0.67% / 0 | 1.21% / 0 | INTENDED: brand (1) |
| `r-settings-storage` | /settings/storage -> /settings/storage/providers | 0.77% / 0 | 0.78% / 0 | INTENDED: brand (1) |
| `r-settings-subscription` | /settings/subscription | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-team` | /settings/team | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-templates-callback` | /settings/templates/callback | 0.31% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `r-settings-templates` | /settings/templates | 0.31% / 0 | 0.22% / 0 | INTENDED: brand (1) |
| `r-settings-vpn` | /settings/vpn | 0.31% / 0 | 0.13% / 0 | INTENDED: brand (1) |
| `r-settings-webhooks` | /settings/webhooks | 0.34% / 0 | 0.45% / 0 | INTENDED: brand (1) |
| `r-settings` | /settings | 1.05% / 0 | 8.78% / 0 | INTENDED: brand (1) |
| `r-setup` | /setup | 0.78% / 0 | 3.07% / 0 | INTENDED: brand (1) |
| `r-share-analytics-parity-token` | /share/analytics/parity-token | 0 / 0 | 0 / 0 | identical |
| `r-share-campaign-parity-token` | /share/campaign/parity-token | 0 / 0 | 0 / 0 | identical |
| `r-share-design-parity-share-token` | /share/design/parity-share-token | 0 / 0 | 0 / 0 | identical |
| `r-user-me` | /user/me | 0.20% / 0 | 0.22% / 0 | INTENDED: brand (1) |
| `x-analytics-seeded` | /analytics | 0.24% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `x-campaign-detail` | /campaigns/cparity0campaign0000000001 | 0.15% / 0 | 0.13% / 0 | INTENDED: brand (1) |
| `x-campaign-report` | /campaigns/cparity0campaign0000000001/report | 0.23% / 0 | 0.20% / 0 | INTENDED: brand (1) |
| `x-campaigns` | /campaigns | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `x-dashboard-seeded` | /dashboard | 0.23% / 0 | 0.27% / 0 | INTENDED: brand (1) |
| `x-posts-seeded` | /posts | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `x-preview-post-loggedin` | /p/parity-g2 | 0 / 0 | 0 / 0 | identical |
| `x-preview-post` | /p/parity-g2 | 0 / 0 | 0 / 0 | identical |
| `x-share-analytics` | /share/analytics/parity-analytics-token | 0 / 0 | 0 / 0 | identical |
| `x-share-campaign` | /share/campaign/parity-campaign-token | 0 / 0 | 0 / 0 | identical |
| `i-account-menu` | (steps in interactions.cjs) | 0.21% / 0 | 0.21% / 0 | INTENDED: brand (1) |
| `i-add-channel-click-bluesky` | (steps in interactions.cjs) | 0.38% / 0 | 0.21% / 0 | INTENDED: Bluesky text (4); INTENDED: brand (1) |
| `i-add-channel` | (steps in interactions.cjs) | 0.37% / 0 | 0.28% / 0 | INTENDED: brand (1) |
| `i-agent-chat-typed` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-agent-chat` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-cal-day` | (steps in interactions.cjs) | 0.27% / 0.0003% | 0.34% / 0 | INTENDED: brand (1) |
| `i-cal-list-month` | (steps in interactions.cjs) | 0.27% / 0.0008% | 0.34% / 0 | INTENDED: brand (1) |
| `i-cal-list` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-cal-month` | (steps in interactions.cjs) | 0.27% / 0.0002% | 0.34% / 0 | INTENDED: brand (1) |
| `i-cal-open-post` | (steps in interactions.cjs) | 0.37% / 0 | 0.37% / 0 | INTENDED: brand (1) |
| `i-cal-week` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-composer-channel-selected` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-composer-from-dashboard` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-composer-publish-menu` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-composer` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-create-new-menu` | (steps in interactions.cjs) | 0.21% / 0 | 0.24% / 0 | INTENDED: brand (1) |
| `i-designer-blank` | (steps in interactions.cjs) | 0.32% / 0 | 0.37% / 0 | INTENDED: brand (1) |
| `i-designer-browse-templates` | (steps in interactions.cjs) | 0.37% / 0 | NOT RENDERED | INTENDED: brand (1) |
| `i-designer-bulk-create-csv` | (steps in interactions.cjs) | 6.14% / 5.78% | 23.28% / 23.00% | INTENDED: Output choice (3) |
| `i-designer-bulk-create` | (steps in interactions.cjs) | 8.34% / 7.98% | 18.19% / 17.91% | INTENDED: Output choice (3) |
| `i-designer-canvas` | (steps in interactions.cjs) | 0.32% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `i-designer-file-menu` | (steps in interactions.cjs) | 0.32% / 0 | 0.54% / 0 | INTENDED: brand (1) |
| `i-designer-new-photo` | (steps in interactions.cjs) | 0.32% / 0 | 0.42% / 0 | INTENDED: brand (1) |
| `i-files-root` | (steps in interactions.cjs) | 0.27% / 0 | 0.34% / 0 | INTENDED: brand (1) |
| `i-notifications` | (steps in interactions.cjs) | 0.21% / 0 | 0.25% / 0 | INTENDED: brand (1) |
| `i-settings-index` | (steps in interactions.cjs) | 1.05% / 0 | 8.78% / 0 | INTENDED: brand (1) |
| `i-settings-tab-channels` | (steps in interactions.cjs) | 0.50% / 0 | 1.11% / 0 | INTENDED: brand (1) |
| `i-settings-tab-team` | (steps in interactions.cjs) | 0.31% / 0 | NOT RENDERED | INTENDED: brand (1) |
| `i-settings-tab-webhooks` | (steps in interactions.cjs) | 0.34% / 0 | NOT RENDERED | INTENDED: brand (1) |
| `w-setup-llm-step` | (steps in interactions.cjs) | 1.33% / 0 | 3.85% / 0 | INTENDED: brand (1) |
Interaction states (all on a signed-in session, desktop and mobile): `i-cal-week`, `i-cal-month`, `i-cal-day`, `i-cal-list`, `i-cal-list-month` (Posts calendar in each view, via the `calendar-display` and `calendar-list-range` cookies); `i-cal-open-post` (click a calendar post to open its details); `i-composer` (Create new, New Post); `i-composer-from-dashboard` (Dashboard "New post"); `i-composer-channel-selected` (select the channel and type text); `i-composer-publish-menu` (open the "Add to Calendar" menu showing "Post now"; not clicked); `i-add-channel` (Create new, New Channel); `i-add-channel-click-bluesky` (click Bluesky tile, opens "Add Provider" with handle and app password fields; nothing submitted); `i-create-new-menu`, `i-account-menu`, `i-notifications`; `i-agent-chat`, `i-agent-chat-typed` (Agent page: shows "AI is not configured", see Not verified); `i-settings-index`, `i-settings-tab-team`, `i-settings-tab-webhooks`, `i-settings-tab-channels`; `i-designer-blank`, `i-designer-new-photo`, `i-designer-canvas` (new Instagram Post), `i-designer-file-menu`, `i-designer-bulk-create` (File, Bulk Create), `i-designer-bulk-create-csv` (with `scripts/bulk-sample.csv` chosen through the dialog's own button), `i-designer-browse-templates`; `i-files-root`; `w-setup-llm-step` (setup wizard, onboarding mode, then Skip to the LLM step). Seeded-data route states (`x-*`) were rendered with the fixture rows present: campaigns, campaign detail and report, public campaign and analytics reports, post preview, dashboard, posts calendar and analytics.

Setup wizard: `/setup` (step 1, Import) and the LLM step were rendered with `Organization.setupCompletedAt` temporarily cleared (restored afterwards, value checked). Steps 3 to 8 of the wizard are gated on configuring an LLM provider first and were not reachable without saving a provider.

## 5. UX behaviour

**Scripted interactions.** The 30 interactions above ran on both builds (desktop and mobile) with the same clicks and typing; each landed in the same state (same final URL, same controls, same visible text apart from D1 to D8). Navigation targets, redirects and the same backend calls were identical.

**Upstream vitest suite on both trees** (`pnpm exec vitest run` in `apps/frontend`, vitest 4.1.11, JSON reporter; per-test table in `data/vitest-per-test.json.gz`):

| | Test files | Tests | Passed | Failed |
| --- | --- | --- | --- | --- |
| upstream (pristine) | 451 | 4012 | 4012 | 0 |
| patched | 460 | 4099 | 4099 | 0 |

Compared by spec file and full test name: 3994 tests exist in both; **0 pass upstream and fail patched**. One upstream test exists only upstream (its name contains "Postmill Storage" and the patch renamed it to "SmartSocial Storage"); 88 tests exist only in the patched tree (9 spec files added by the patches). Six upstream spec files are modified by the patches (`dashboard.component.spec.tsx`, `dashboard.setup.spec.tsx`, `continue.integration.spec.tsx`, `launches.component.spec.tsx`, `comms-config.modal.spec.tsx`, `storage.tab.spec.tsx`). To check those edits are only the brand text, the six ORIGINAL upstream versions were run against the patched source: 69 of 77 tests pass, 8 fail, and every failure is a lookup of upstream brand text ("Welcome to Postmill", "Use the Postmill app", "Uses the Postmill app - no setup needed", "Postmill Storage"); the two files touching publishing UX (`continue.integration.spec.tsx`, `launches.component.spec.tsx`) pass unmodified.

**`designer/export-format.spec.ts`:** the known sandbox-only failure did NOT reproduce. It passed on the pristine tree and on the patched tree (all its tests, in a 3 min 15 s run). So it was not confirmed to fail on pristine; it appears to be intermittent (it retries a transient 504 once).

The suite runs in jsdom. It is recorded here as the upstream project's own behavioural tests, not as browser verification.

## 6. Other findings (present in BOTH builds, so not parity differences)

1. **Add Channel offers only Bluesky on both builds.** The rig has no provider credentials, so upstream also lists only Bluesky. The provider restriction of patch 0001/0009 is therefore not exercised by this comparison: the dialog list cannot differ here.
2. **The composer still shows scheduling and repeat controls.** "Add to Calendar", the date picker and "Repeat Post Every..." are identical to upstream. Item 4 says there is no automatic or scheduled publishing; here that is not visible in the UI (it is a server-side rule, not tested by this check). The Settings cards "Auto Post" and "Webhooks" are likewise present, and the Auto Post card text still reads "...and Postmill will publish new items for you".
3. **16 distinct visible strings still say Postmill in the patched build** (listed in section 8). Some are deliberate according to the tracker entry for the rename (billing and marketing copy, Postmill Templates/ID, Reel.Farm text stay); which of the others are deliberate is not decided here.
4. **`/p/<id>` preview page is a dead end on both builds.** The frontend page calls `/public/posts/:id`, which this backend does not have, so it always says "Post not found".
5. The backend's global limit of 600 API calls per hour per client IP was exceeded by the capture volume; the first capture runs hit HTTP 429 and were discarded and rerun with `API_LIMIT` raised for the local backend only. `/settings/content/media-defaults` on mobile still sees HTTP 429 on its per-route catalog limit, on both builds, so that screen can render partially.
6. The Next.js build printed a security advisory for the pinned Next.js 16.4.2 ("affected by a known security vulnerability", with a suggested upgrade) and stopped the first build attempt of each tree; re-running the same command finished the build. The upgrade was not performed, because that is a dependency change outside this check; it applies to upstream as well as to us.

## 7. Not verified

Do not read the result above as parity beyond what was rendered.

* **No live backends or providers.** No social network, LLM, media provider, Stripe, Clerk, SmartVideo or Supabase was contacted. Provider screens show their unconfigured state. The calendar shows fixture rows only.
* **The upstream frontend ran against the patched backend**, not an upstream backend. Differences that exist only between the two backends are not visible here.
* **Agent chat.** `/agents` shows "AI is not configured" on both builds, so the chat itself, including the changed agent welcome text ("I can plan posts on your content calendar ... Nothing is published until you approve it."), was not rendered. Configuring an LLM provider needs a working provider flow that was not set up.
* **Seamless login success path.** Only the SmartVideo sign-in start and its failure state were rendered; there was no broker, no Clerk, no signed-in SmartVideo host page. The cookie hand-off, the redirect back and the host pages are not covered.
* **Publishing UX (item 4).** The provider list could not differ (finding 1). "Post now" for a native Bluesky channel (explicit approval dialog through the host bridge), the channel connect submit, and the blocking of other providers were not exercised in the UI; "Post now" was deliberately not clicked because it would create a post and, on upstream, try to publish it.
* **Iframe embedding.** Upstream's default `frame-ancestors 'none'` blocks embedding; the patched `frame-ancestors.ts`/`next.config.ts` (item 5) and the response headers were not compared, and no embedded render was made.
* **Billing and Stripe screens.** `/billing`, `/billing/lifetime` and Settings, Subscription rendered their page shells, but `js.stripe.com` is unreachable in the sandbox, so the payment widgets are not drawn on either build.
* **Icon sets and favicons.** Only the default (lime) icon set was rendered; the second set chosen by the `ss_brand` cookie, favicons, apple-touch icons and the browser tab were not compared (screenshots do not include them).
* **Other locales.** Only English was rendered; the other 15 locales (brand layer renames strings in all 16) were not.
* **Preview and public pages.** `/p/<id>` cannot render a post on either build (finding 4), so the changed share/preview header was never visible.
* **Setup wizard** steps 3 to 8 (gated behind saving an LLM provider).
* **Mobile subset limits.** Mobile is Chromium emulation (390x844, touch), not a real device or Safari. 3 of the 64 interaction states (all mobile) failed to click on both builds (see section 2). Light mode was captured for 12 route states (desktop and mobile) and 4 interactions (desktop only) only.
* **Chromium only.** No Firefox or WebKit. Hover, focus, keyboard navigation, drag and drop, the designer canvas tools, scrolling inside panels, and animations were not compared (animations were disabled).
* **Creative Suite and the video editor** are SmartVideo host features, not part of the Postmill frontend, so they are not in this A/B; the Postmill Designer and the 49 `/media/*` page routes were rendered.
* **Nothing was deployed or built with Docker.** This is a local `next build` / `nest build` of scratch copies.
* The vitest suite runs in jsdom and does not count as browser verification.

## 8. Evidence and reproduction

`docs/postmill/evidence/ui-parity/` (identical in both repositories):

* `screenshots/`: upstream and patched WebP pairs, `<state>__<viewport>__<mode>__upstream.webp` and `...__patched.webp` for every desktop dark state (168), nine mobile states and six light states, plus the two patched `SMARTVIDEO_SSO=1` login captures. Because no UNEXPECTED difference was found there are no extra pairs to keep for that.
* `diff-overlays/`: changed pixels in red over the patched screenshot for seven intended-difference states (dashboard, mobile settings, composer, login, the Bulk Create dialog in three variants).
* `data/ui-parity-results.json`: per state result for all 364 states (rendered, final URL, titles, pixel ratios raw and brand-neutral, top diff regions, text lines only on one side, control counts and moved controls, class and cause) and the summary counts.
* `data/vitest-comparison.json`, `data/vitest-per-test.json.gz`: vitest results.
* `data/routes-upstream-page-and-route-files.txt`: the route file inventory (identical in both trees).
* `scripts/`: `capture.cjs`, `lib.cjs`, `states.cjs`, `interactions.cjs` (Playwright capture), `compare.py`, `classify.py`, `pack.py`, `selcheck.cjs`, `serve.sh`, `stop.sh`, `seed.sql`, `seed2.sql`, `unseed.sql`, `bulk-sample.csv`. Paths default to the scratch directory used for this run; set `PARITY_ROOT` to move them. The auth fixture reads the local throwaway JWT secret from the scratch `.env` and prints nothing.

Reproduce: build `upstream/` and `patched/` as above; start Postgres, Redis (:6390) and the patched backend (`API_LIMIT` raised); run `scripts/serve.sh upstream`, `node scripts/capture.cjs upstream`, `scripts/stop.sh`, then the same for `patched`; run `python3 scripts/compare.py upstream patched compare.json` and `python3 scripts/classify.py`.

The 16 visible strings that still say Postmill in the patched build (finding 3): "Automatically create posts from an RSS feed. Add a feed, pick channels, and Postmill will publish new items for you."; "Am I going to be charged by Postmill?"; "To confirm credit card information Postmill will hold $2 ..."; "Can I trust Postmill?"; "Postmill is proudly open-source! ..."; "Postmill allows you to schedule your posts between different channels ..."; "Reel.Farm turns a single prompt into an ordered TikTok-style slideshow ..."; "Postmill locally converts slides to a silent MP4"; the Content Packs description ("A content pack is the stock media library that powers searches ..."); "Create and manage API keys to connect Postmill to your own tools and scripts."; "If you are building a product that schedules posts on behalf of other Postmill users,"; "Postmill Templates"; "templates.postmill.ai"; "The store must reach ... /.well-known/postmill-identity. A private install cannot pair with ..."; "Connect Postmill Templates"; "Import a Postmill organization export into this empty workspace ...".

## 9. Commands run (summary)

`pnpm install --frozen-lockfile` (both trees), `pnpm --filter ./apps/backend run build` (patched, about 1 min), `pnpm run build:sentry` in `apps/frontend` (both trees; first attempt of each stopped on the Next.js advisory, second attempt completed), `pnpm run start` on :4200 (one tree at a time), `node scripts/capture.cjs <tree>` (upstream twice, patched once, plus the extra seeded and setup runs and the `SMARTVIDEO_SSO=1` login run), `pnpm exec vitest run` in both `apps/frontend` directories, and the six upstream specs on the patched source. Postgres, Redis, the backend and the Next servers were started for this run and stopped at the end; the fixture rows were removed and `setupCompletedAt` restored; `node_modules` and `.next` of both scratch trees were deleted.
