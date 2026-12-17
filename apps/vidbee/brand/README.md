# SmartVidDownloader brand layer

The vendored VidBee app (`apps/vidbee`, MIT, see `../LICENSE` and `../UPSTREAM.md`) is shown in SmartVid's Media Hub as
**SmartVidDownloader**. Like `apps/smartwarmupai-brand`, the rebrand happens **at build time**: the upstream sources stay
exactly as upstream wrote them, and `rebrand.mjs` rewrites user-facing text as the builds read the files.

This folder lives inside `apps/vidbee` (not next to it) because the Docker image (`apps/desktop/host/docker/Dockerfile`) is
built with `apps/vidbee` as its context.

## How it is hooked in

`npm run vidbee:build` (root) → `apps/vidbee` `npm run build` → `apps/desktop`:

- `host/vite.web.config.ts` registers `vitePlugin()` (renderer, workspace packages, locales, `index.html` title, `web-shim.js`).
- `host/build-host.mjs` registers `esbuildPlugin()` (main process and workers) and brands the inlined built-in `SKILL.md` files.

`VIDBEE_BRAND=off` builds pristine upstream text.

## What changes

- **Name**: every `VidBee` in renderer/main/package sources, built-in skills and all 14 locale files becomes `brand.json` → `name`
  (window title, title bar, sidebar logo text, About, Settings, notifications, agent identity, export footers, the optional
  "via …" filename suffix; files saved with the old "via VidBee" suffix are still found).
- **Kept on purpose**: the About-page attribution to the upstream repo (MIT), HTTP headers and user agents,
  on-disk folder names (`Downloads/VidBee`, the CLI/extension `VidBee` config folder), the MCP auth realm, internal labels,
  code identifiers/package names/env vars. The About text ends with "Based on the open-source VidBee project (MIT License)".
- **Cloud / GitHub sign-in hidden** (no cloud account in the hosted embed): the Settings → Account tab (and `?tab=account`
  links), the cloud transcription block, the "VidBee Cloud" provider card, the "Sign in with GitHub" button in Ask AI guidance.
  The composer's cloud placeholder is removed (it reads "AI is not configured on this server" only when no key is set).
- **AI runs on SmartVid's OpenAI key**: set `SMARTVID_OPENAI_API_KEY` (falls back to `OPENAI_API_KEY`) on the VidBee
  server, and optionally `SMARTVID_OPENAI_MODEL` (default `gpt-6.1-sol`). The AI store then reports a single
  "OpenAI (SmartVid)" provider, always in use; providers users saved earlier are ignored (left in storage, never shown or
  used, also when no key is set), and the key is never written to disk or sent to the browser. The Settings → Providers page and the "Open provider settings" button are removed (`?tab=providers` opens
  General), and AI error help says to try again or contact support. With no key set the app still runs, AI features
  just report that AI is not set up. The VidBee server is separate from Netlify: Netlify's `OPENAI_API_KEY` does not
  reach it, so set the key where the VidBee container runs.
- **Wording**: strings saying downloads/transcripts run "on this computer"/"locally" now say they run on SmartVid's servers
  (`locale-overrides.json` → `en`). Non-English locales use their own server-side wording where upstream ships one
  (`fromWebKey`) and otherwise fall back to the corrected English text; add `"de": { … }` maps to translate.

Patches are exact-match and fail the build if upstream moves the code, so a sync cannot silently bring the removed UI back.

## Site content, icons and both editions

The brand layer covers the **desktop-host edition** and the **web edition** (`apps/web`, BYOK, deployed by `Dockerfile.beam`, including its Tools page).

- **vidbee.org links** (`SITE_MAP` in `rebrand.mjs`): docs (download, transcribe, ai-prompts, rss, formats, cookies, faq), tools, supported sites,
  download page, share target, export URL and feedback mail map to `/smartviddownloader-help/...` or `brand.json` (`siteUrl`, `supportEmail`).
  Exact-match like the patches; a miss fails the build.
- **Help site**: `help/*.md` (original text, front matter `title`, `description`, `order`) → `build-help.mjs` →
  `public/smartviddownloader-help/<slug>/index.html` (gitignored, part of the root `npm run build`; `npm run build:vidbee-help` alone).
  `build-help.nodetest.mjs` checks pages, internal links, and that no page mentions vidbee.org (run by `npm run test:vidbee-gate`).
  The path is reserved in `src/lib/__tests__/routeReserved.test.js` and is public static (the access gate covers only `/vidbee/*`).
- **Promos removed** from both About pages: other-products cards, share card, GitHub / check-updates / download buttons, changelog link
  (desktop: yt-dlp releases), GitHub issues button, and the kernel-preparation GitHub link (now a mailto to support).
- **Icons**: `icons/` are copies of SmartVid's own favicon set from the site's `public/` (`favicon.svg`, `favicon.ico`, `icon-192.png`, `icon-512.png`); refresh them from there if the favicon changes. The Vite plugin inlines `app-icon.png`;
  `brandPublicFiles()` writes icons, `favicon.ico`/`favicon.svg` and `manifest.json` into the built output (desktop `out-web`, web `dist/client`).
- **Screenshots** (`docs/media-hub-screenshots/`): `capture-set.cjs` (desktop host, with `host/demo/demo.sh`) and `capture-web.cjs` (web edition).
- **Packaging icons** (edited in place, binary files only): the extension's toolbar icons (`apps/extension/public/icon/*`, plain, loading and success variants), the desktop `resources/icon.png` and `tray-icon.png` use SmartVid's logo, and the extension's store name reads "SmartVidDownloader". Neither is built into the hosted editions, so `rebrand.mjs` does not touch them; re-apply them after an upstream sync.

## Checking

`node apps/vidbee/brand/check.mjs [--out <dir>]` runs the rebrand over the sources without building, confirms every patch
still applies and lists every line that still contains "VidBee" (expected: the kept items above).

## Behaviour patches for the hosted editions (in `PATCHES`)
- **Cookies are hidden everywhere** (the server forces `cookiesPath` empty and `browserForCookies` to `none`, see `UPSTREAM.md`): the Home tip, the Settings -> Cookies tab (desktop and web), the "Set up cookies" dialog, and the failed-download button now opens the Help page `/cookies/` ("What can I do?").
- **YouTube `@name` subscriptions**: `upgradeYouTubeHandleFeed` is added to `subscriptions-core/feed-resolver.ts` and called from `SubscriptionsApi.add`, so an `@name` link is stored as the channel's `channel_id` feed (upstream's `?user=name` feed is empty for handles).

## Extension and tray (not shipped)
`apps/extension` (the upstream browser extension that hands cookies to the local desktop app) is not part of the hosted editions: nothing in the built apps links to it any more (the only reference was the Cookies setup UI, now hidden), and a server has no tray. Both it and the tray icon carry SmartVid's logo anyway (see "Packaging icons" above).
