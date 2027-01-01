# OpenHiggsBolt real Next route `/social`: browser proof of three product defects and their fixes

Local rig only, not live. Date 2026-12-30. Same evidence folder in both repositories (parity); everything here was run on the OpenHiggsBolt tree (branch `claude/stoic-ramanujan-5qq1d1`), remix-new-editor is a Vite app and has no `app/social/page.tsx`.

## What ran, and what is a stand-in

The REAL Next 15.5.15 route `app/social/page.tsx` with the real `app/layout.js`, real `ClerkProvider` and `clerkMiddleware`, real `SocialBridge` / `PostmillBulkBridgeHost` / `BulkBatchPanel`, real `/api/personalization/*`, `/api/postmill/*`, `/api/v1/*` handlers and the real `netlify/functions/postmill-session.mjs`, under `next dev --turbopack` (dev mode, not a production build), in headless Chrome for Testing 158. The patched Postmill (all `services/postmill/patches`, built from `vendor/postmill`) ran as the framed service.

Disclosed stand-ins (no source changed for any of them): a fake clerk-js, Clerk Backend API and JWKS at the network boundary (`NEXT_PUBLIC_CLERK_JS_URL`, `CLERK_API_URL`, `CLERK_JWKS_URL`; session JWTs minted locally, `fea` claim for the paid users); an edge proxy standing in for Netlify (rewrites Origin for the dev server); a function host that serves the real `postmill-session.mjs`; a PostgREST-style mock over a throwaway Postgres 16 that has the repo's own Supabase migrations applied (those that need Supabase-only schemas, `storage`, `cron`, `auth.users`, did not apply; the saved-project table, its RPCs, its CHECK constraints and `user_entitlements` are the real ones); seeded entitlement rows for two paid fake users, none for the unpaid one; a MuAPI upload mock (any other MuAPI path answers 501 and would be logged); synthetic media. Fake credentials only, nothing live was contacted. The rig's `node_modules` is a copy of the repo's with the declared-but-missing packages installed (a few resolved to newer versions than the stale lock, for example `@clerk/nextjs` 7.5.13).

## Defect 1: "Unlock Social" and the preview tiles did nothing

Cause: `openUpgradeModal` only sets state and `<UpgradeModal/>` was mounted only in `components/StandaloneShell.js`, which `/social` does not render. Fix: `app/social/page.tsx` renders `<UpgradeModal/>`; `UpgradeModal` names the `social` source "Social" (heading "Unlock Social"; the button still goes to the existing `/#pricing` checkout, no new product, no change to who can use Social).

Browser result (`browser-d1-unlock.json`): unpaid user, locked preview shown, 0 iframes; clicking "Unlock Social" opens the dialog (`01-...jpg`), 0 requests after the click; closing it and clicking a preview tile opens it again (`02-...jpg`), 0 requests; URL unchanged; the Postmill user table holds no row for the unpaid user (only the paid user's). Paid user: the Postmill frame opens at `/dashboard` through the real handoff with no login screen (`03-...jpg`).

## Defect 2: `params.slug` read synchronously in `app/api/v1/[...slug]/route.ts`

Fix: `params` is a Promise and is awaited in GET, POST and the shared DELETE/PATCH helper. The other dynamic `app/**/route.*` files already await `params` (checked by grep). Result (`dev-log-params.txt`): 12 "params should be awaited" errors in the earlier run on the unfixed tree, 0 in the whole dev log of this run, which loaded `/social` several times and called GET, POST, DELETE and PATCH on `/api/v1/*` (501 from the MuAPI mock, 405 for the refused DELETE; behaviour unchanged).

## Defect 3: "Open project" landed on an empty step 1

The saved rows were never the problem: the row (`guidedStep` 4, business name, offer, phone, website in `client`, logo and product in `assets`) is saved correctly and opens correctly when `/social?openBulkProject=<id>` is a fresh page load (the dialog's "Open project" link). From the history panel's "Open project" button (the page is already loaded) it opened an empty step 1 (`00-BEFORE-...jpg`, `00b-BEFORE-...jpg`; reproduced again in this run).

Cause (found with console logging in the rig copy, since removed): the personalization modal is lazy (`lazyModal.tsx`) and its mount effect calls `setMode(null)`, which the provider counted as the person starting work (`markSessionStarted`). The provider's restore effect sets the "fresh start" and then loads the saved project; when the modal chunk is already cached the modal mounts before the load answers, the fresh start is ended, and the load result was dropped (`!freshStartRef.current`), so `resume: true` was skipped (the same race hid the "Continue with ..." offer). On a fresh page load the chunk was still downloading, which is why the link path worked. Fix in `DemoPersonalizeProvider.tsx`: clearing the mode (`setMode(null)`) no longer counts as starting work, and an open that asked to resume is honoured whatever ran meanwhile. remix mounts its modal in the same commit as the open (child effects run before the provider's), so it has no such race and was not changed.

Second defect found while proving the edit persists (this one is in both repositories): every save of a restored project was refused with HTTP 500 by the table's CHECK constraint, because the editor autosaves a project with no finished video as status `draft`, which `personalization_saved_projects_status_check` (`idle`, `generating`, `complete`, `failed`, `error`) does not allow. The remix proof (`bulk-fix-remix`) used a stand-in project route without the constraint and could not see it. Fix: `app/api/personalization/project/route.ts` (and the remix copy in `netlify/functions/_personalization/...`) saves anything outside that set as `idle`.

Browser result (`browser-d3d-open-project.log`, `browser-d3f-edit-persist.log`): 3 projects created and rendered from a 3-row CSV (`04-...jpg`). "Open project" from the dialog link opens a new tab on step 4 with the saved row (`05-...jpg`); from the history panel button it opens step 4 (`06-...jpg`). Step 3 shows the business name, headline, offer, call to action, phone, brand colours and the imported logo and product picture (`07-...jpg`; the logo is "in the video", the product picture is imported but "not used"). Editing the headline (`08-...jpg`), reloading the page and opening the project again shows the edit on the saved row (`09-...jpg`, database row `ctaHeadline` = the edited text). The saves answer 200 after the fix (9 earlier 500s in the same dev log are the unfixed run).

## Short regression (render 3, reload resumes, no paid calls)

`browser-s3g-reload-resume.log`: "render all" on 3 rows, page reloaded after the first video; the batch resumed by itself one video at a time to 3 of 3, exactly 3 uploads for rows 1, 2, 3. `ffprobe-3-videos.txt`: each file h264 1920x1080 30 fps plus a stereo 48 kHz audio stream, 5.0 s, 0 decode errors (`ffmpeg -v error -xerror`). The audio codec is opus in this run, not aac as in the earlier rig run: this Chrome reports `AudioEncoder` aac unsupported (probed), so the export falls back; the difference was not investigated further. `network-audit.txt`: 0 browser requests to MuAPI, OpenAI, Beam, Anthropic or ElevenLabs hosts; the only non-rig hosts the page tried were Google Fonts, Stripe.js, Gravatar and remotion.pro (all unreachable here, nothing reached).

## Not changed, reported only

Free mode still reads `GET /api/v1/social/ext/accounts` server-side on load (a read of the connected-account list, the product decision about MuAPI listing accounts); the dev-only "1 Issue" badge; the generic host `<title>`.

## Not proven

A production `next build` / `next start`; real Clerk, Supabase, Netlify, Stripe checkout, MuAPI; Hybrid and Full (paid generation) modes; the `/#pricing` checkout itself; the remix host for any of this (its status fix is unit-tested only); AAC output (see above).
