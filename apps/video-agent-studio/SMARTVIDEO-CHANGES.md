# SmartVideo changes to the vendored OpenChatCut app (SmartChat)

`apps/video-agent-studio/` is the OpenChatCut app (AGPL-3.0-or-later), imported as a git subtree and shown in
SmartVideo as **SmartChat**. It is otherwise upstream. Every file SmartVideo edited or added is listed here, so a
`git subtree pull` conflict can be resolved by re-applying these changes. Edited lines carry a `[smartvideo]` marker.

## Look and feel (colors, buttons, branding)

| File | Change |
|---|---|
| `src/skins.ts` | New `smartchat` skin (SmartVideo palette: near-black surfaces, zinc text, lime `#d9ff00` accent with black text). It is now `DEFAULT_SKIN`; Graphite and the other skins stay selectable. Passes `src/skins.verify.ts` (contrast gate). |
| `src/smartchat-buttons.css` (new) | SmartVideo button design for the default skin only (`html:not([data-cc-skin])`): outline-only, the same design as the studios on smartvid.app. Buttons are never filled: transparent surface, thin border, accent text and a 2px accent left edge on primary, neutral border that brightens on hover, 10px radius, faint glow, 0.98 press, 2px+4px focus ring, reduced-motion safe. Covers modal, export, inspector, transcript, caption, proposal, widget and send buttons and the ~23 inline-styled primaries (attribute selector + `!important`, marked `shortcut:`). |
| `src/main.tsx` | One line: imports `smartchat-buttons.css`. |
| `src/components/icons.tsx` | `BrandMark` and `OpenChatCutWordmark` are inline SVGs in skin colors (the old `<img src="/openchatcut-icon.png">` pointed at a file that was never in the tree). Wordmark reads "SmartChat". |
| `index.html`, `public/smartchat-icon.svg` (new) | Page title "SmartChat" and an SVG favicon (replaces the missing `/openchatcut-icon.png`). |
| `src/i18n/dict/en/settings.ts`, `src/i18n/dict/ru/index.ts` | Name of the new skin (`智聊` = SmartChat). |

## Completeness fixes (things that were broken in the imported tree)

| File | Change |
|---|---|
| `assets/vendor-icons/codex-color.svg` (new), `src/components/chat/ComposerToolbar.tsx`, `src/components/chat/ComposerModelPicker.tsx`, `src/components/settings/McpGuide.tsx` | `codex-color.png` was imported but missing, which failed `vite build` for the whole app. A neutral prompt-glyph icon replaces it. |
| `public/models/silero-vad/{silero_vad.onnx, ort-wasm-simd-threaded.wasm, LICENSE-silero-vad.txt, NOTICE.txt}`, root `.gitignore` | The voice-activity model and its runtime were missing (silence detection could not load). Same files as the repo's root `public/models/silero-vad/` (MIT); `.gitignore` exceptions added for this path. |

## Behavior

| File | Change |
|---|---|
| `src/components/Dashboard.tsx` | The upstream-release banner ("OpenChatCut vX is available… visit the project repository") is no longer mounted. SmartChat updates ship with SmartVideo. |
| `src/i18n/locale.ts` | SmartChat opens in English for everyone. The default no longer follows the browser language (upstream switched to Chinese, Italian or Russian from `navigator.language`); a language chosen in Settings is still remembered. The agent replies in the UI language, so it answers in English by default. |
| `src/i18n/dict/en/chat.ts` | English summaries for four built-in skills (Livestream to Clips, News Rough Cut, Skill Creator, Cut Review) that showed Chinese in the Skills tab. |
| `src/app/appShell.ts`, `src/app/appShell.verify.ts` | The seeded demo project is named "Sample Project" (was `示例工程`). |
| Product name "OpenChatCut" → "SmartChat" | Every user-facing occurrence in `src/`, `server/` and `shared/` (UI strings, i18n dictionary keys and values in en/it/ru/zh, the agent system prompt, the bundled skills' text, the Codex/MCP runtime prompts and error messages, the mobile-upload page, FCPXML event/title names) and in `assets/agent/openchatcut-tool-schemas.json` (the generated server tool catalog, still passes `npm run verify:server-tool-catalog`). The matching `*.verify.ts` assertions were updated with it. |
| `src/persist/projectStore.ts` | New projects get English names ("Quiet Prism", "Light Dome") from English word lists; upstream's lists were Chinese, so every new project was named in Chinese. |
| `src/components/DashboardHeaderLinks.tsx` | The upstream "Contact author" button and popover (it showed the upstream author's personal email address) are removed. The GitHub link stays, as the link to the project's source. |
| `src/export/ExportDestinationBar.tsx`, `src/export/useExportDialogModel.ts` | Two Chinese strings in the export dialog: the "Browser downloads" tooltip now uses the translated label, and the JianYing Draft subtitle reads "CapCut / JianYing". |
| `server/media-acceleration.ts` | `resolveHwDecodeArgs` only returns VA-API decode args when the VA-API device node exists. Linux ffmpeg builds list `vaapi` even on hosts with no GPU (CPU-only containers, CI), and the poster and frame-extraction callers have no software fallback, so those endpoints failed with 500/422 there. Behavior on hosts with a GPU is unchanged. |
| `server/render-crash-guard.ts` (new), `server/render-crash-guard.verify.ts` (new), `server/plugins/index.ts` | A failed server-side Remotion render (still previews, agent frame views) used to kill the whole Node server: closing the headless browser makes `@remotion/renderer` reject an internal `Target.closeTarget` call that nothing catches, and Node exits on an unhandled rejection. `installRenderCrashGuard()` (called from `serverPlugins()`, so the dev server and the desktop server both get it) ignores only that exact browser-teardown `ProtocolError` and re-throws every other unhandled rejection, so real bugs still crash. Verified live: the same failing `/render-still` now logs `[render] ignored browser-teardown rejection` and the server keeps serving. |
| `server/media-binaries.ts` | `ffmpegBin()` and `ffprobeBin()` only use the bundled `ffmpeg-static` / `@ffprobe-installer` binary when the file exists and is executable. Installs that skip package install scripts (`--ignore-scripts`, some CI and container builds) leave the path set but the file missing (ENOENT) or non-executable (EACCES), which made every media endpoint fail although `ffmpeg` was on PATH; it now falls back to PATH. `FFMPEG_PATH` / `FFPROBE_PATH` / `OPENCHATCUT_*` overrides are unchanged. |
| `src/agent/tools/font-tools.verify.ts` | Two assertions expected the old "ChatCut Export" names in the exported project files; they now expect "SmartChat Export". |
| `src/smartchat-buttons.css` | Also outlines the selected Library chip (was solid white), the export dialog's selected tab and options (were tinted fills), the transcript toolbar and Skills row buttons (grey fills), and the shortcut key caps (near-black fills). |

**Kept as "OpenChatCut" on purpose:** code identifiers (`executeOpenChatCutTool`, `OpenChatCutWordmark`), the `X-OpenChatCut-*` HTTP headers, `OPENCHATCUT_*` env vars, the `openchatcut` MCP server / skill / folder names, GitHub and upstream URLs, localStorage keys, the `# OpenChatCut MCP token` marker that `client-connect.ts` writes to shell profiles (renaming it would duplicate entries already written), the `OpenChatCut` User-Agent sent to the Sonilo API, `src/agent/skills/NOTICE.md` and the README, LICENSE, NOTICE, desktop and config files (attribution and licensing).

## Assets restored from upstream (were missing from the imported tree)

Copied unchanged from upstream OpenChatCut, only the files our code references:

| Files | Used by |
|---|---|
| `public/fonts/IoskeleyMono-{Regular,Medium,SemiBold,Bold}.woff2` | Editor monospace (`'Geist Mono'` family in `src/index.css`); without them the browser fetched four files that did not exist. |
| `assets/fonts/{douyin-meihaoti,huxiaobo-nanshenti,huxiaobo-saobaoti,huxiaobo-zhenshuaiti,pangmen-zhengdao-biaotiti,pangmen-zhengdao-qingsongti,qingsong-shouxieti-san-p,qingsong-shouxieti-yi,smiley-sans}/*.woff2` | The nine Chinese caption display fonts in `src/fonts/localFonts.ts`. |
| `assets/luts/{Sony_Slog3_s709,CinemaGamut_CanonLog3-to-Canon709_33_Ver.1.0}.cube` | The two built-in LUT effects (`src/gl/fx/lutEffects.ts`). |
| `assets/audio/track-{1,2,3}.mp3`, `assets/media/speech-sample.mp3` | The built-in audio library (`src/audio/library.ts`); `track-2.mp3` is also the product-audio fixture in `server/plugins/export-product-assets.verify.ts`. |

Check the licences of the music, speech sample and caption fonts before shipping them in a commercial product; they come
from upstream's repository and were not reviewed here.

## Upgrade to upstream 0.2.18

The vendored tree was moved from upstream 0.2.13 to 0.2.18 (upstream commit `b9826ab`) with a three-way merge, taking
upstream's side everywhere and then re-applying every SmartVideo change listed in this file. What differs from a plain
upstream 0.2.18 checkout:

| File | Change |
|---|---|
| `src/export/browserExport.ts` | `licenseKey: 'free-license'` passed to `renderMediaOnWeb` (Remotion's free licence, for companies of up to three people). Remotion's licence terms must be re-checked if the team grows past three. |
| `src/i18n/locale.ts`, `src/app/appShell.ts`, `server/media-binaries.ts` | The English-default, "Sample Project" and `usableBinary()` changes listed above, re-applied on top of 0.2.18. |
| `src/agent/serverRun*.ts`, `src/agent/useAgentRun.ts`, `src/i18n/dict/en/agentRun.ts` (new), `src/i18n/dict/en/index.ts` | About 60 agent-run status and error messages (paused task, recovery, re-check, save failures, the Ralph loop) were hard-coded Chinese that bypassed `t()`, so an English user saw them whenever a run paused or failed. They now go through `t()` with English entries in `agentRun.ts`. `PAUSED_RUN_NOTICE` became the function `pausedRunNotice()` and `RUN_SESSION_PLACEHOLDER` became `runSessionPlaceholder()`, so they follow the active language. |
| `src/i18n/dict/en/chat.ts`, `src/i18n/dict/en/settings.ts` | English for the new "Cut Review" skill summary and for the `智聊` skin name (the merge had dropped the latter). |
| `package.json` | `server/render-crash-guard.verify.ts` added to the end of `test:serial`. |
| `tsconfig.app.json`, `tsconfig.node.json` | `src/agent/external-edit-session.verify.ts` and `cli/cli.verify.ts` are excluded. They import `*.check.ts` helper files that upstream's `.gitignore` hides and never committed, so they cannot compile (an upstream defect). |
| `scripts/build-cli.mjs`, `scripts/sync-shader-sources.mjs`, `scripts/whisper-darwin.mjs` | Added with `git add -f`: upstream's `/scripts/*` ignore rule hides them from a plain `git add`. |
| `Dockerfile`, `docker/entrypoint.sh`, `docker-compose.yml`, `.dockerignore` | New in upstream 0.2.18, copied unchanged. They match this version and are the starting point for hosting. |
| `.github/ISSUE_TEMPLATE/*`, `.github/workflows/*` (remix copy only) | Refreshed to upstream 0.2.18 so the version-sync checks agree. They sit in a subfolder, so GitHub does not run them, and SmartVideo builds on Netlify only. The OpenHiggsBolt copy has no `.github`. |
| `scripts/verify-gate-coverage.verify.mjs` | Skips the CI-workflow assertions when `.github/workflows/ci.yml` is absent; exempts `src/i18n/dict/it/settings.ts` (509 lines, pure data) and `server/key-probes.ts` (503 lines upstream) from the 500-line ceiling. |
| `scripts/issue-template-version.verify.mjs` | Skips itself when the issue templates are absent. |
| `server/keystore.verify.ts`, `server/key-probes.verify.ts`, `src/agent/ai-sdk.verify.ts`, `src/theme-tokenization.verify.ts` | Upstream's own expectation lists had drifted from its source at 0.2.18 (12 routing names, 4 decision-service probe pages, the OpenAI default model, one logo-backing colour). The lists now match the source. |
| `server/mobile-upload-service.verify.ts` | Brand assertions changed from "OpenChatCut" to "SmartChat". |

Checks that still fail here, and why:

- `cli/cli.verify.ts`, `server/external-agent/offline-runtime.verify.ts`, `src/agent/external-edit-session.verify.ts`:
  import `*.check.*` files that exist nowhere in upstream's history (see the tsconfig row above).
- `server/plugins/hf-proxy.verify.ts`: needs live access to ModelScope, which the build sandbox blocks.

These pass once the sandbox is taken out of the way: `desktop/embedded-project-store-http.verify.ts` (the in-process
server routes the test's own requests through the system proxy; passes with the proxy variables unset),
`server/mcp-token.verify.ts` (fails only when run as root; passes as an ordinary user) and
`server/plugins/normalize-media.verify.ts` (needs `FFMPEG_PATH` / `FFPROBE_PATH`).

## Hosting on Beam (added for SmartVideo; no deploy has been run yet)

| File | Change |
| --- | --- |
| `config/vite.config.ts` | `server.allowedHosts` is read from `OPENCHATCUT_ALLOWED_HOSTS` (comma-separated; a leading dot allows subdomains). Unset, Vite's default applies. |
| `server/project-store-http-auth.ts` | The write gate also trusts the host of `OPENCHATCUT_EDITOR_URL` (the socket must still be loopback, the Origin must match, and the request must be same-origin). Unset, only loopback hosts are trusted. |
| `server/project-store-http-auth.verify.ts` | Cases for the hosted host: accepted when configured, rejected when unset, wrong Origin, cross-site, non-loopback socket, and a neighbouring host. |
| `Dockerfile.beam` (new) | The upstream `Dockerfile` with the container starting as root and `docker/beam-entrypoint.sh` as its entrypoint. |
| `docker/beam-entrypoint.sh` (new) | Hands the mounted data directory to the `node` user, then starts the upstream entrypoint as `node`. A Beam disk is mounted owned by root, which earlier made SQLite fail at boot. |
| `.beamignore` (new) | Same intent as `.dockerignore`, for the Beam upload. |
| `BEAM_DEPLOY.md` (new) | Exact `beam deploy` commands, the two-step URL handshake, host-app variables, and a check list. |

Checked here: the entrypoint (root-owned data directory is handed over, the process drops to an unprivileged user and can
write), the host allowlist on a running editor (a Beam-style hostname is accepted when configured and refused otherwise),
and the editor bootstrap endpoint with a Beam-style Host and Origin (accepted only for the configured host). Not checked:
the image build (no Docker daemon in the build sandbox) and the Beam deploy itself (Beam's CLI is gRPC, which the sandbox's
proxy does not carry).

## Known gaps (not fixed here)

- Hosting needs `ffmpeg` and `ffprobe` (the bundled binaries are skipped when absent), Chrome for server-side Remotion,
  and Node 24. Exports that write to disk (FCPXML media paths, JianYing drafts) refer to the server's own filesystem,
  so on a hosted server they are not usable from a user's machine.
- `npm install` pulls 3 packages whose lockfile URLs point at `registry.npmmirror.com`. On a network that cannot reach
  that host, use `npm install --replace-registry-host=always`.
- `package.json` asks for Node 24 (upstream 0.2.18 requires >= 24.22.1); the checks and builds in this file ran on Node 24.24.
- The upstream 0.2.18 export dialog and the new skills were checked with a mock OpenAI-compatible model (plain reply and a tool-call round trip). Replies from real models were not tested.

## Sync with upstream after 0.2.18 (37 commits, up to upstream `bc6aaaf`)

Merged file by file (three-way, base `b9826ab`): 73 files added, 154 changed. New upstream features: product library,
planar tracking and screen replacement, person matte, multicamera waveform sync, music fitting, network and cloud media
import, parallel specialist reviews, Pi model directory, batched long-recording transcription, and security fixes
(skill scripts need desktop approval, loopback checks before embedded HTTP dispatch).

| File | Change |
| --- | --- |
| `server/project-store-http-auth.ts` | Upstream now requires the request Origin protocol to match the socket (plain http behind Beam's proxy), which would have refused every save at the public https address. When the Host is the configured `OPENCHATCUT_EDITOR_URL` host, that URL's protocol is expected instead. `trustedLoopback` is exported as upstream now does. |
| `server/project-store-http-auth.ts`, `server/plugins/request-shape-gate.ts` (+ their verify scripts) | Upstream's read gate rejects every request with `Sec-Fetch-Site: cross-site`, which includes the one document request SmartVideo's iframe makes to the hosted editor, so the embedded editor would have answered 403. New `hostedShellNavigationAuthorized()` lets through only a GET/HEAD navigation (`Sec-Fetch-Mode: navigate`, dest `iframe`/`frame`/`document`) for `/` or `/index.html`, with no Origin, over the loopback relay, and only when `OPENCHATCUT_EDITOR_URL` is set and Host is exactly that host. API, media and all writes keep their checks; unset, nothing changes. Checked against a running server: iframe `/` 200, iframe `/api/projects` 403, cross-site fetch 403. |
| `src/smartchat-buttons.css` | Outline-only rules extended to the new dialogs (workflow, network import, screen panel, product library). |
| `src/i18n/dict/en/index.ts` | Keeps the `agentRun` dictionary and adds upstream's `products`. |
| `package.json` | Upstream's new verify scripts plus `render-crash-guard.verify.ts`. |
| `server/key-probes.verify.ts` | Dropped our extra page list; upstream now lists those pages itself. |
| `OpenChatCut` text in new upstream files | Renamed to SmartChat by the same rule as before. |

Known upstream defect: `src/agent/tools/livestream-sequence-workflow.verify.ts` asserts a sentence that is not in upstream's own
`export` skill, so it fails upstream too. Left as is.

## Help tooltips (what each control does and how to use it)

One delegated tooltip for the whole editor, in `src/help/`. Hovering (or keyboard-focusing) any control shows a card
with what it does and how to use it. It is an outline card with an accent left edge, like the buttons, never filled.
English only; it follows the language of the control's label, so other interface languages show no card yet.

| File | Change |
| --- | --- |
| `src/help/helpTooltip.ts` | The tooltip engine: pointer and focus events on `document`, 380 ms hover delay, Escape hides it. It tries each name a control has (`data-help`, `aria-label`, `data-tip`, visible text, `title`, label, placeholder) and shows the first with an entry. |
| `src/help/helpLookup.ts` | Finds the entry for a label. Keys ending in `$` match exactly; other keys match the start of the label; the longest key wins. Pattern rules cover data-driven rows (model providers, project cards, fonts). |
| `src/help/entries/*.ts` | The words: one `what` and one `how` for every control (about 255 entries across 9 files, each under 500 lines). |
| `src/help/helpLookup.verify.ts` | Checks the lookup rules and that every entry has finished English sentences, a lower-case key and no duplicates. Added to `test:serial`. |
| `src/help/help-tooltip.css` | The card style, using the skin tokens, so it is lime or cyan with the skin. Hides the older `.cc-tip` label while a help card shows. |
| `src/main.tsx` | Imports the CSS and calls `installHelpTooltips()`. |
| `package.json` | `test:serial` runs `src/help/helpLookup.verify.ts`, and also `src/geometry/matte-progress.verify.ts`, which upstream added without wiring it in. `verify-gate-coverage.verify.mjs` still fails on three upstream files over the 500-line ceiling (`desktop/main.ts`, `server/codex/turn-manager.ts`, `src/agent/context-compaction.ts`). |
| `src/components/inspector/InspectorMediaControls.tsx` | `data-help` on the zoom-curve and transition-type selects, which have no name of their own. |
| `src/components/settings/DesignStylePanelSections.tsx` | `data-help` on the design-style cards and font choices. |
| `src/library/SkillsTabPanel.tsx` | `data-help` on the skill cards. |

To add help for a new control: give it a clear label, then add a `what` and `how` entry under that label's lower-case
text in the matching `src/help/entries/` file. For a control with no usable label, set `data-help="some label"`.

## Fixes found by running the agent against a real model

| File | Change | Why |
|---|---|---|
| `public/models/silero-vad/ort-wasm-simd-threaded.wasm` | Replaced with upstream's build (11,133,407 bytes; was 14,264,838) | The imported file did not match the `.mjs` loader beside it. The browser aborted with `LinkError: WebAssembly.instantiate(): Import #52 "a" "$"`, VAD never ran, and "remove silences" reported that the clip had none. |
| `src/audio/vad.ts`, `src/audio/vad.verify.ts` | A quiet candidate that only touches the edge of padded speech is trimmed instead of rejected; speech inside the candidate still rejects it whole. Two new test cases. | Upstream dropped a whole pause for a 70 ms overlap (VAD speech ends run past the last sound and the RMS candidate is already padded), so a clean 2.5 s pause was never removed. |
| `assets/sound-effects/` (10 files), `assets/thumbnails/8aedc1d6-…png`, `assets/decision-icons/SOURCES.txt` | Added from upstream | Missing after the upstream sync (binary files). The sound effects are upstream's, so check their licences before shipping commercially. |

Verified: a 24 s test clip with two 2.5 s pauses went to 18.97 s after "remove the long silences" (gpt-5.5, local VAD turned on in the editor settings). The agent reports "No long silence" instead of an error when VAD cannot run, so a missing VAD file looks like a clean clip.

## Help cards for the upstream-sync features

- `src/help/entries/newFeatures.ts` (new, registered in `src/help/helpLookup.ts`): help text for the multi-agent review plan, change review,
  network and cloud import, planar tracking and screen replacement, motion tracking, media pool actions and speech auditioning.
- `src/components/chat/ChangeReview.tsx`: the Before/After button now carries `data-help="stop comparison"` while it reads Stop, so it gets its own card.
