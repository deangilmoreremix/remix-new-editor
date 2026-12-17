# Media Hub (SmartVidDownloader: the VidBee desktop app, run as a web app)

Media Hub is **upstream's VidBee desktop app** ([nexmoe/VidBee](https://github.com/nexmoe/VidBee), MIT) vendored in `apps/vidbee` and served to the browser, with upstream's layout and features, re-branded as SmartVidDownloader. Every screen and feature is upstream's own code: downloads queue, transcript viewer with speaker labels, the AI skills
(Overview, Bullet Points, Mindmap, FAQ, translate, …), the AI Chat agent, RSS subscriptions and Settings.

**Fidelity check** (byte-for-byte against the upstream repo at commit `6542ebd`): 520 of the 521 source files in the desktop app's `main`, `renderer` and `shared` folders are identical,
and `packages/`, `skills/` and `patches/` have zero differences. The one changed file is `src/renderer/src/lib/local-file-src.ts` (browsers can't load `file://` URLs, so media goes through the host's `/media` route).
Everything else added is in `apps/vidbee/apps/desktop/host/` (see `apps/vidbee/UPSTREAM.md`). Mounted at `#/media-hub` (Video menu), as an iframe of `/vidbee/`.


## Branding: SmartVidDownloader (build-time rebrand)
Users see **SmartVidDownloader**, not "VidBee". The vendored upstream sources are never edited for this: `apps/vidbee/brand/` rewrites names, links, icons and About-page promos while the app is built
(`rebrand.mjs`, `brand.json`, `locale-overrides.json`; `VIDBEE_BRAND=off` builds pristine upstream; `node apps/vidbee/brand/check.mjs` fails if an upstream patch no longer applies). Both editions get it:
the desktop-host edition (this page, embedded in the Media Hub) and the web edition (`apps/web`, the BYOK build that `Dockerfile.beam` deploys, including its **Tools** page "Video and audio tools").
- **Help site:** every link that pointed at vidbee.org (docs, RSS guide, tools, supported sites, download page) now opens an original SmartVidDownloader page under `/smartviddownloader-help/`
  (sources: `apps/vidbee/brand/help/*.md`, built by `apps/vidbee/brand/build-help.mjs` into the gitignored `public/smartviddownloader-help/`, part of `npm run build`; `npm run build:vidbee-help` builds only this). The text states the hosted limits and that sign-in-only downloads and cookie files are not supported.
- **Icons and manifest:** SmartVid's own favicon (the site's `public/favicon.svg`, `.ico` and 192/512 PNGs, copied to `brand/icons/`) replaces upstream's icon in the sidebar, About page, tab favicon and install manifest.
- **Removed for the hosted app:** upstream's product promos, share card, GitHub / update buttons. Support goes to support@smartvid.app. The About page keeps the MIT attribution to nexmoe/VidBee on purpose.
- **Not rebranded:** the browser extension (`apps/extension`) and the Electron tray icon, which are not shipped in the hosted app.

## Screenshots
Both folders are retaken from the rebranded builds (invented demo data: seeded downloads and transcript, a throttled local download, local RSS feeds, a stand-in AI provider; server paths are masked).
- `docs/media-hub-screenshots/media-hub/` desktop-host edition, dark and light: `{dark,light}-{home,transcript,subscribe,chat,settings,about}.png`, plus `downloads-live.png` (live progress row).
  Regenerate with `apps/vidbee/apps/desktop/host/demo/demo.sh` then `capture-set.cjs`.
- `docs/media-hub-screenshots/web-edition/` web edition: `web-{home,transcripts,subscribe,tools,guide,settings,about}.png`. Regenerate with `apps/vidbee/brand/capture-web.cjs`.
Both scripts need a browser: set `PLAYWRIGHT_MODULE` to a Playwright install that matches it.

## Run it
Needs yt-dlp, ffmpeg/ffprobe and node on the server, and pnpm 11.
```bash
npm run vidbee:install     # pnpm install (Electron binary download skipped)
npm run vidbee:setup       # links the server's yt-dlp / ffmpeg / ffprobe / node into apps/vidbee/apps/desktop/resources
npm run vidbee:build       # esbuild (main process + workers) + Vite (renderer), base path /vidbee
npm run vidbee:start       # VIDBEE_PORT=3300 VIDBEE_DATA_DIR=… VIDBEE_DOWNLOAD_DIR=…  (optional: VIDBEE_HOST, VIDBEE_BASE_PATH)
# Express backend: VIDBEE_WEB_URL=https://<pod stub id>-3000.app.beam.cloud VIDBEE_PER_USER=1   (the per-user Beam pod, see backend/beam-gate/README.md)
```
With `VIDBEE_PER_USER=1`, `VIDBEE_WEB_URL` must point at the per-user Beam pod, **never** at the desktop host started above on port 3300:
that host has one shared library and ignores the per-user id, so every user would share one library. Without `VIDBEE_PER_USER`, the local host
on port 3300 stays closed to everyone (see below).

## Access control (important)
Upstream VidBee is single-user and has no login; it can browse server folders, change its download directory and run an AI agent with tools.
The host server is therefore only reachable through `backend/services/vidbeeProxy.js` (Supabase JWT + cookie session). Everything except the built static assets requires a signed-in user
(every SmartVid account, free, never a guest, and only when `VIDBEE_PER_USER=1` is set on the backend too; nobody otherwise). The Media Hub
page shows guests a preview with "Sign in to download, free"; nothing is started on the server until a signed-in person clicks "Open downloader". The shared desktop host below has one library for everyone, so it stays closed there.
The Beam web edition can instead give **each user a private library** (`VIDBEE_PER_USER=1`, see `docs/BEAM_DEPLOY.md`): the gate sends an opaque per-user id (`x-smartvid-user`) and each user gets their own API with their own downloads, queue, history and settings.
The bridge binds to 127.0.0.1 by default; expose it only through the gate.

## What differs from the Electron app
No window chrome, tray, dock, auto-update or OS protocol handlers; local-path drag-and-drop becomes browser file drop (uploaded to the server); VidBee Cloud sign-in, analytics and crash reporting are removed.
Upstream's custom `vidbee://` / `agent-artifact://` URLs (cached thumbnails, chat artifacts) are served through the host's `/protocol/…` route using the handlers upstream registered.
Upstream's Content-Security-Policy is kept as shipped (`VIDBEE_CSP_IMG_SRC` can extend its image sources, used only for the demo). Needs a long-running Node host (not serverless).
Transcription models and yt-dlp updates download from the internet on first use.

## Tested
In a real browser through the access gate: add URL → download → transcript with speakers → AI skill via upstream's runner; Chat, Subscribe, Settings and About load without errors.
Real speech models and a real AI provider were not available in the sandbox (upstream's fake transcription backend and a stand-in provider were used). `npm run test:vidbee-gate` covers the gate.

## Everything upstream ships is vendored
`apps/vidbee/apps/` now holds all of upstream's apps, unmodified: `desktop` (served here), `api` (REST/Nitro), `web` (the upstream web edition), `cli` and `extension` (browser extension), plus
upstream's `docker-compose.yml` and `biome.json`. Root scripts: `build:api|web|cli|extension`, `start:api|web`. All of them build with zero errors. The `dist/`, `.output/`, `.wxt/` build folders are gitignored.

## Browser backend (round trips the desktop app does natively)
The host bridges Electron-only calls to the browser instead of stubbing them:
- **File / folder pickers**: `dialog.showOpenDialog` opens a browser file picker; the file is uploaded and the server path is returned to upstream's code. Folder picking uses a server-side folder browser.
- **Drag and drop**: dropped `File`s are uploaded when an IPC call uses them.
- **Exports** (transcripts, subtitles, …): `showSaveDialog` writes under the data dir and the browser downloads the file.
- **Open file/URL, clipboard, notifications, message boxes**: routed to browser equivalents (new tab, Clipboard API, Notification API, modal).
- **CLI**: upstream's CLI connects to the host through upstream's automation descriptor and creates tasks.

## Standalone use and Docker
`VIDBEE_ACCESS_TOKEN` gates the bridge when it is run without the Next/Express gate (`?token=` once, then a cookie; Bearer also works). The server refuses to listen on a non-loopback address
without a token (or `VIDBEE_ALLOW_OPEN=1`). `apps/desktop/host/docker/` has a Dockerfile and compose file; **they have not been built or run**.

## Not ported
**PDF export** of chat responses (printing a document to PDF needs a real browser engine on the server, which the host does not ship): choosing it fails with a clear message; export Markdown instead, or use the browser's Print, then Save as PDF.
Share-image / diagram capture (`main/lib/share-capture-window.ts`) needs Electron's offscreen rendering and is not available. Not exercised here (no internet in the sandbox): real speech models, a real AI provider,
real video sites, Docker.

## Colour scheme and light / dark mode
Upstream's layout and components are unchanged; only its design tokens are re-coloured with this app's palette (neon yellow-green #d9ff00 on dark, a deeper olive #6b7d00 on light), in **both** a light and a dark mode, and its buttons are outlined like the rest of this app's studios
(`host-theme.css`, the button patches and the title-bar toggle `host-theme-toggle.tsx`, all listed in `apps/vidbee/UPSTREAM.md`). Modes follow upstream's own *Settings → Theme* (Light / Dark / System), and VidBee's own title bar has a button that cycles Light → Dark → System (top right, next to the page's actions; it saves the same `theme` setting, which is shared by everyone using the same library). Default: dark. The host pages (Media Hub tab) carry no theme controls of their own.
Screenshots: `docs/media-hub-screenshots/media-hub/{dark,light}-*.png`. Regenerate the vendored copy with: `HOST_THEME=1 python3 vendor.py apps/vidbee`

## Guide reel and footer link
The studio guide page `/studios/smartviddownloader/` carries a 54-second step-by-step reel (`public/guide-reels/smartviddownloader.mp4`, poster `.poster.webp`, registered in `src/data/guideVideos.json`). It is narrated (ElevenLabs, voice "Professor Helen"; the lines and timings are in `apps/vidbee/apps/desktop/host/demo/narration.md`) and is a real run, with no seeded data: the app downloads a 24 s sample clip of English speech, the real speech model (Whisper tiny) transcribes it and tells the two speakers apart, and every screen is live (progress, transcript search, Adjust speakers, Subscribe, Settings). It does not show AI output, because that needs the managed key. Server folder paths are drawn as `/downloads`.

Re-record: start the host without `VIDBEE_TRANSCRIPTION_BACKEND=fake` (the speech models download on first use, or copy them into the data dir), serve a sample clip over http, run `apps/vidbee/apps/desktop/host/demo/record-demo.cjs <app url> <media url> <out dir>`, and encode the webm with ffmpeg (h264, 1280x720, 30 fps, `-an`), then add the voice-over with `narrate-mux.py` (see `narration.md`). Update the seconds in `guideVideos.json`.

The app has a link in the site footer ("SmartVidDownloader", `FOOTER_LINKS` in `src/components/landing/studioGuidesFooterHtml.js`) and sits under **Edit** in the app dropdown.

## Subscribing to YouTube channels
Tested with a real channel (in the sandbox, through its proxy): the feed address `https://www.youtube.com/feeds/videos.xml?channel_id=UC…` works, and `youtube.com/channel/UC…` is turned into it by upstream's `feed-resolver.ts`. Upstream turns `@name` links into `?user=name`, which YouTube does not accept for handles, so those subscriptions stayed empty. The rebrand layer patches this (`upgradeYouTubeHandleFeed` in `rebrand.mjs`): when a subscription is added from an `@name` link, `SubscriptionsApi.add` looks the channel up on youtube.com once and stores the `channel_id` feed instead (falling back to the handle feed if the lookup fails). Checked with `@Menace_Sports` -> `UCOO3enk-E3sOUrsKU3td7tA`. Subscriptions created before the fix stay empty: remove and add them again. Downloading a listed YouTube video can still be refused with "Sign in to confirm you're not a bot" from a server address, and the hosted edition has no cookies option.
