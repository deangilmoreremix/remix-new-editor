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
| `src/i18n/dict/en/chat.ts` | English summaries for three built-in skills (Livestream to Clips, News Rough Cut, Skill Creator) that showed Chinese in the Skills tab. |
| `src/app/appShell.ts`, `src/app/appShell.verify.ts` | The seeded demo project is named "Sample Project" (was `示例工程`). |
| Product name "OpenChatCut" → "SmartChat" | Every user-facing occurrence in `src/`, `server/` and `shared/` (UI strings, i18n dictionary keys and values in en/it/ru/zh, the agent system prompt, the bundled skills' text, the Codex/MCP runtime prompts and error messages, the mobile-upload page, FCPXML event/title names) and in `assets/agent/openchatcut-tool-schemas.json` (the generated server tool catalog, still passes `npm run verify:server-tool-catalog`). The matching `*.verify.ts` assertions were updated with it. |
| `src/persist/projectStore.ts` | New projects get English names ("Quiet Prism", "Light Dome") from English word lists; upstream's lists were Chinese, so every new project was named in Chinese. |
| `src/components/DashboardHeaderLinks.tsx` | The upstream "Contact author" button and popover (it showed the upstream author's personal email address) are removed. The GitHub link stays, as the link to the project's source. |
| `src/export/ExportDestinationBar.tsx`, `src/export/useExportDialogModel.ts` | Two Chinese strings in the export dialog: the "Browser downloads" tooltip now uses the translated label, and the JianYing Draft subtitle reads "CapCut / JianYing". |
| `server/media-acceleration.ts` | `resolveHwDecodeArgs` only returns VA-API decode args when the VA-API device node exists. Linux ffmpeg builds list `vaapi` even on hosts with no GPU (CPU-only containers, CI), and the poster and frame-extraction callers have no software fallback, so those endpoints failed with 500/422 there. Behavior on hosts with a GPU is unchanged. |
| `src/smartchat-buttons.css` | Also outlines the selected Library chip (was solid white), the export dialog's selected tab and options (were tinted fills), the transcript toolbar and Skills row buttons (grey fills), and the shortcut key caps (near-black fills). |

**Kept as "OpenChatCut" on purpose:** code identifiers (`executeOpenChatCutTool`, `OpenChatCutWordmark`), the `X-OpenChatCut-*` HTTP headers, `OPENCHATCUT_*` env vars, the `openchatcut` MCP server / skill / folder names, GitHub and upstream URLs, localStorage keys, the `# OpenChatCut MCP token` marker that `client-connect.ts` writes to shell profiles (renaming it would duplicate entries already written), the `OpenChatCut` User-Agent sent to the Sonilo API, `src/agent/skills/NOTICE.md` and the README, LICENSE, NOTICE, desktop and config files (attribution and licensing).

## Known gaps (not fixed here)

- Fonts not in the tree: `IoskeleyMono-*.woff2` (editor monospace; falls back to the system monospace) and nine Chinese
  caption display fonts under `assets/fonts/` (those caption styles fall back to the default font). They need the
  upstream files; the build reports them as "didn't resolve at build time" and the app still runs.
- `npm install` pulls 28 packages whose lockfile URLs point at `registry.npmmirror.com`. On a network that cannot reach
  that host, use `npm install --replace-registry-host=always`.
- `package.json` asks for Node 24; checks here ran on Node 22 (typecheck, i18n and skin gates, and the production build pass).
