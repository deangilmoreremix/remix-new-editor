# Vendored: VidBee desktop app (https://github.com/nexmoe/VidBee)

MIT-licensed upstream code (see `LICENSE`) from commit `6542ebd`, **run as a web app**:
- the **unmodified desktop renderer** (`apps/desktop/src/renderer`) built with plain Vite and served to the browser;
- the **unmodified desktop main process** (`apps/desktop/src/main`, including `index.ts` and every IPC service) running in Node
  behind an HTTP/SSE bridge, with `electron` replaced by a small shim;
- the workspace packages it depends on (`db`, `downloader-core`, `i18n`, `logger`, `subscriptions-core`, `task-queue`, `transcription`, `ui`) and `skills/`;
- upstream's other apps, **unmodified**: `apps/api` + `apps/web` (standalone browser edition), `apps/cli` and `apps/extension`, plus its `docker-compose.yml`. They build with `npm run build:api|build:web|build:cli|build:extension` from this folder.
  The CLI and the extension talk to the desktop host through upstream's local extension API (port 27100, `automation.json`), which the host server starts like the desktop does.

So the screens, features, downloads, transcripts with speaker labels, AI prompts/chat/agent, RSS subscriptions and settings are upstream's own code.

## Host layer (new files, `apps/desktop/host/`)
| File | Purpose |
|---|---|
| `server.ts` | Imports upstream's `main/index.ts`; HTTP bridge: `POST /ipc/invoke`, `POST /ipc/send`, `GET /ipc/events` (SSE), `GET /media` (Range, download folders only), `GET /protocol/<scheme>/…` (calls the `vidbee://` / `agent-artifact://` handlers upstream registered), static renderer, optional `VIDBEE_BASE_PATH`, optional `VIDBEE_CSP_IMG_SRC`, `POST /upload` (picked/dropped files → server), `GET /host/list` (server folder picker), `GET /exports/…` (saved files → browser download), optional `VIDBEE_ACCESS_TOKEN` (refuses non-loopback binds without it) |
| `electron-stub.mjs` | `electron` stand-in: `ipcMain` handler map, fake window whose `webContents.send` feeds SSE, and browser-backed `dialog` (open → picker + upload, save → download, message → modal), `shell` (open in new tab), `clipboard`, `Notification`, `nativeImage`, `protocol` |
| `web-shim.js` | Replaces the Electron preload in the browser: `window.electron.ipcRenderer` + `window.api` over HTTP/SSE; rewrites `vidbee://` / `agent-artifact://` URLs to the host's `/protocol/…` route |
| `electron-log-stub.mjs`, `electron-toolkit-stub.mjs`, `electron-updater-stub.mjs`, `better-auth-electron-stub.mjs`, `ga4-renderer-stub.js` | Inert stand-ins for Electron-only/telemetry modules (no analytics, crash reporting, auto-update or cloud sign-in) |
| `build-host.mjs`, `vite.web.config.ts` | esbuild bundle of the main process + workers; Vite build of the renderer (mirrors upstream's electron-vite renderer config) |
| `docker/` | Dockerfile + compose for the browser host (**not tested**: no Docker in the build sandbox) |
| `demo/` | Optional demo tooling for feature screenshots (seed data, throttled live downloads, local RSS feeds, a stand-in AI provider, `capture.cjs`); not used in normal operation |
| `setup-binaries.mjs` | Links the server's yt-dlp / ffmpeg / ffprobe / node into `resources/` (upstream bundles them for Electron) |

## Rebrand (`brand/`, not upstream)
Shown in SmartVid as **SmartVidDownloader**. `brand/rebrand.mjs` rewrites user-facing text at build time (hooked into `host/vite.web.config.ts` and `host/build-host.mjs`; `VIDBEE_BRAND=off` disables it) and hides the VidBee Cloud / GitHub sign-in UI, so the upstream files below stay untouched. See `brand/README.md`.

## `[host patch]` edits to upstream files
- `src/renderer/src/lib/local-file-src.ts`: media URLs use the host `/media` route instead of `file://`.
- (only with `HOST_THEME=1`) `src/renderer/src/assets/global.css` + new `host-theme.css`: remix neon palette (light + dark).
- (only with `HOST_THEME=1`) `packages/ui/src/components/ui/{button,sonner}.tsx`, `agent-chat-composer.css`: outlined, transparent buttons.
- (only with `HOST_THEME=1`) `packages/ui/src/components/ui/title-bar.tsx` (+`extra` slot), `src/renderer/src/components/ui/title-bar.tsx` and new `host-theme-toggle.tsx`: Light/Dark/System switch in VidBee's own title bar.
- (only with `HOST_THEME=1`) `host/web-shim.js` syncs upstream's theme setting (default dark; `?theme=` / postMessage from the embedding page).
- `package.json` (desktop): `electron-ga4-telemetry` removed (telemetry), scripts replaced; workspace files trimmed.

- `packages/downloader-core/src/types.ts`: `DownloadRuntimeSettings` gains the optional `downloadWithoutChannelSubfolders` and `downloadMirror` fields that
  `DownloadRuntimeSettingsSchema` already defines (upstream's web client did not type-check without them).
- `apps/web/server.mjs`: `/export` and `/stream` are added to the paths proxied to the API (needed by video export and live AI streaming).
- `apps/web/server.mjs` + new `apps/web/user-apis.mjs`: with `VIDBEE_PER_USER=1` the web server routes each request to that user's own API (chosen by the gate's `x-smartvid-user` header, 400 without it) and `user-apis.mjs` starts/stops those APIs with separate data and download folders. `beam/start.sh`, `Dockerfile.beam` and `apps/web/Dockerfile` ship the new file.
- `pnpm-workspace.yaml`: `onnxruntime-node: false` (the Node binding is not used; browser Whisper uses onnxruntime-web).
- **Hosted lock-down** (SmartVid server, every user gets their own API). New `apps/api/src/lib/host-lockdown.ts` holds the rules; tests in
  `apps/api/tests/host-lockdown.nodetest.mjs` and `managed-files.nodetest.mjs` (run by `npm run test:vidbee-gate` at the repo root,
  with `apps/api/tests/ts-resolve.mjs` so plain Node runs the `.ts` sources). Edits:
  - `web-settings-store.ts`: `downloadPath` is always the server's download folder; `configPath`, `cookiesPath`, `proxy` are always
    empty and `browserForCookies` is `none`, on read and on write.
  - `rpc-router.ts`: client settings are replaced by the locked ones for video info, playlists and downloads; a custom download folder
    stays inside the user's download folder (realpath); `files.exists`, `files.listDirectories` and `engines.update` answer FORBIDDEN;
    `uploadSettingsFile` refuses `config` and `cookies`; `files.delete` only removes a regular file inside the user's download folder.
  - `managed-files.ts`: `/files`, delete, export and transcripts serve only a regular file whose real path is inside the user's download
    folder and outside its data / settings-files folders (symlinks and `..` cannot reach another user's folder).
  - `task-queue-host.ts`: every task runs through `lockTaskInput` (no raw argv, locked folder and settings, also for tasks stored before
    the patch); the URL must reach a public http(s) host before every attempt; yt-dlp gets `--max-filesize` (`VIDBEE_MAX_FILE_MB`,
    default 2048) and `--match-filter duration<=N` (`VIDBEE_MAX_DURATION_S`, default 7200); `VIDBEE_MAX_CONCURRENT` defaults to 2.
  - `yt-dlp-info.ts`, `subscriptions-host.ts`, `server.ts` (`/images/proxy`): same public-host check before yt-dlp, feed fetches and
    image fetches (refuses non-http(s), credentials, odd ports, loopback / private / link-local / CGNAT / metadata addresses, including
    IPv4-mapped IPv6 and names that resolve to them). Feed fetches and the image proxy go through `fetchPublicHttp`: every redirect
    hop is checked, and each connection uses a lookup that refuses private answers, so DNS rebinding cannot reach an internal
    address (`feed-parser.ts` takes the GET as `new RssParserFeedFetcher({ httpGet })`). yt-dlp is only checked on the link it is
    given (it follows redirects itself); see backend/beam-gate/README.md, "Known limits".
  - `task-queue-host.ts` + `host-lockdown.ts` `assertDownloadSpace`: no attempt starts once the user's download folder holds
    `VIDBEE_MAX_USER_MB` (default 4096) or the disk has less than `VIDBEE_MIN_FREE_MB` (default 2048) free; the task fails as
    `disk-full` (not retried). `downloader-core/yt-dlp-executor.ts`: an attempt cancelled or paused before yt-dlp starts now
    finishes as `cancelled`, so the queue frees its slot; a `prepareSettings` error carrying `category: 'disk-full'` keeps it.
  - `transcripts-host.ts`: the transcriber reads only a file inside the user's own download folder.
  - `apps/web/user-apis.mjs`: per-user APIs start without the gate's secrets in their environment; downloads older than
    `VIDBEE_RETENTION_DAYS` (default 3) are deleted when a user's API starts and hourly for every user;
    `VIDBEE_MAX_CONCURRENT_PER_USER` (default 2) is passed on. TODO: run each per-user API as an unprivileged user (needs a
    container change; today they run as the container user).
  - `apps/web/src/lib/host-idle.ts` (new), `hooks/use-host-awake.ts` (new), `components/pages/download-page.tsx`,
    `subscriptions-page.tsx`, `lib/use-live-stream.ts`: after 10 minutes without pointer / key / scroll / focus, or in a hidden
    tab, or when the gate ends a stream with `smartvid-idle`, the page stops polling and closes its live streams (queued,
    running and retry-scheduled downloads keep polling; paused ones do not); it refreshes and reconnects on the next activity,
    including the AI `/stream` of `use-live-stream.ts`. Test: `apps/web/tests/host-idle.nodetest.mjs`.

## Changed in the web client
- `apps/web/src/lib/byok-key.ts` + `components/pages/ai-summary-panel.tsx`: SmartVid has one place to enter an OpenAI key (Settings → API keys in the embedding app). The embedding page
  posts that key into this frame (`smartviddownloader:openai-key`, to the frame's own origin only; `src/lib/vidbeeOpenAiKey.js` + `MediaHubPage.js`). The frame believes it only from `window.parent` and the
  origin named in `?parent=`, keeps it in memory (not localStorage), sends it with each AI request, and lets it win over a key typed into its own AI settings. The AI panel re-reads its settings when the key arrives. Inside the frame (`?parent=` set, BYOK mode) `ai-settings-form.tsx` shows a short notice instead of the key / model / base URL form.
  Tests: `apps/web/tests/byok-parent-key.nodetest.mjs`, `src/lib/__tests__/vidbeeOpenAiKey.test.js`.
- `apps/web/src/components/pages/download-page.tsx`: the cookies banner button asked for `history.cookiesTipAction`, which no locale defines (they define `history.cookiesTipCta`), so it showed the raw key. It now uses `history.cookiesTipCta`.

## Added for the web edition (not upstream)
Transcripts, AI summaries, chat, translation and `GET /stream` in `apps/api` and `apps/web` (see `docs/VIDBEE_WEB_TRANSCRIPTS_AI.md`),
plus `packages/transcription/src/web-contract.ts`.

## Not available in the web port
Native window/tray/dock/auto-update/protocol handlers and VidBee Cloud sign-in (removed). **Share-image / diagram-image rendering** (`main/lib/share-capture-window.ts`) screenshots a hidden Electron window via offscreen paint events and raw bitmaps; it needs a headless Chromium on the server and is not ported.
File pickers, drag-and-drop, exports, open/show-in-folder, clipboard and notifications are implemented by the browser (see the host table).
Transcription models and yt-dlp updates download from the internet on first use.

## Updating
Re-run the vendor script against a newer upstream checkout and re-test; `git diff` shows exactly what changed.
