# SmartReports studio (the one UI module)

SmartReports' customer screens as plain ES modules that draw into an element of the page that mounts them: no iframe of SmartReports, no third site, no
global page changes. The same files are used by both SmartVideo apps (smartvid.app and go.smartvid.app, bundled into each app's own build) and by the
pod's own pages (which stay live during the transition). Everything under `apps/smartreports-brand/` is identical in both repositories.

```js
import { mountSmartReports } from '<path to>/apps/smartreports-brand/studio/index.js';
import '<path to>/apps/smartreports-brand/studio/studio.css';

const studio = mountSmartReports(document.getElementById('smartreports-root'), cfg);
// ... later
studio.destroy(); // removes listeners, timers, polling, blob addresses and everything it drew
```

## The screens (all of A, nothing new)

Free site audit (history, report, six reports, Word / PowerPoint / Excel / ZIP / brand kit / sales text, proposal, ROI, Search Console card, recommendations
and their editor, agency name and logo, direct actions), Market scan, Video report (Remotion web renderer, in the person's own browser, optional OpenAI
voiceover, free browser voice, captions) and the optional Browser AI. Handoffs stay text-only: nothing is created, published or sent by the studio.

## `cfg`

| field | meaning |
|---|---|
| `api` | Base of the same-origin API, default `/api/smartreports/v1`. The studio calls `${api}/jobs`, `${api}/market`, `${api}/agency/logo`, `${api}/ai-config`, ... and nothing else. |
| `fetch(url, init)` | Optional. The host adds its own auth here. Default: global `fetch` with `credentials: 'same-origin'`. Every request, download and picture goes through it (downloads are fetched and saved as blobs, so the host's sign-in applies). |
| `openaiKey()` | The person's own key from the host's API modal, or `''`. Sent **only** as the header `x-openai-key`, **only** to `api`, on every call. Never stored, never in a URL or the DOM. |
| `view` | Initial screen: `audit` (default), `market`, `video`, `ai`. The studio switches screens itself afterwards. |
| `params` | `URLSearchParams` or object: `audit` (a website; `url` also works), `name`, `place` prefill the form (text only, checked); `id` (32 hex) opens that audit, scan, video or Browser AI screen. |
| `actions` | Which handoff buttons the host can honour: any of `practice`, `thumbnail`, `video-page`, `personalize`, `outreach`. May be a function returning the list. Anything else is ignored. |
| `onAction({ action, payload })` | Async. The host runs the handoff and returns `''` or a short notice the studio shows. `payload` is the record the service built from the saved audit. A throw is shown as its message. |
| `onNavigate(view, params, kind)` | Optional. Called when the studio moves between its screens (`kind` is `'go'`) and when an audit or scan finishes (`'sync'`, so the host can keep its URL in step, for example `?id=`). Return `false` from a `'go'` to take over the move yourself. The studio never touches `location`. |
| `signIn()` | Called once (per mount) when the API answers 401. |

Optional extras (all have safe defaults):

| field | meaning |
|---|---|
| `ai` | `false` hides the Browser AI link and never asks for `ai-config` (a host that does not ship the model libraries). |
| `aiAssetBase` | Where the host serves the ONNX Runtime files (`ort-wasm-simd-threaded.mjs` and `.wasm`). Default: the address the service's `ai-config` names (the pod itself), which a host page cannot reach, so a host sets this to its own copy. |
| `aiLoadEngine(name)` | Replaces the lazy `import('./engine-*.js')`; the pod's own page uses it. Hosts leave it out. |
| `openReport(url, title)`, `printPage(node)` | Replace the in-page report viewer and the print frame. The pod's own pages use them (a report opens in a tab, printing prints the page); hosts leave them out. |

Returned handle: `destroy()`, `refreshActions()` (draw again after `actions` changed), `open(view, params)`.

## How the pieces work

- **Everything is built with `createElement` and `textContent`.** What an audited website says (titles, addresses, text, competitor listings) is untrusted; there is no
  `innerHTML` with remote data, links are only drawn for `http(s)` addresses, colours are checked. `core.js` holds the element builders, the request path
  (`raw`/`call`: `cfg.fetch`, the key header, the 401 rule, abort on destroy), downloads and the report viewer.
- **Report pages** ("View") are fetched through `cfg.fetch` and shown in an inert frame inside the studio: `sandbox="allow-same-origin allow-modals"`, no scripts, the page's
  own strict `<meta>` policy, as the frame's own document (`srcdoc`, no blob address). The studio's own Print button prints that frame. Printing a screen's report ("Print / save as PDF") prints it
  alone in a hidden, inert frame with the studio's styles. The frame is the report, never SmartReports itself.
- **Lazy screens.** `index.js` imports `./video.js` and `./ai.js` only when those screens are opened. `video.js` imports `./video-app.jsx` (React, `react-dom/client`,
  `remotion`, `@remotion/web-renderer`, `@remotion/media`, all imported by name); Browser AI imports `@huggingface/transformers` and `@mlc-ai/web-llm` (by name, in
  `engine-*.js`) only when a person starts a download. None of these are bundled into the studio's files: the host's bundler resolves them (they are in both hosts'
  `package.json`; Remotion 4.0.540). `.jsx` is compiled by the host's normal React setup.
- **The Remotion licence key and the Browser AI model host come from the service** (`video-script` answers `licenseKey`, `ai-config` answers the model host), never from the host's env.
- **CSS** (`studio.css`) has every selector under `.sr-studio` (the mount element gets that class), keeps the SmartVideo colour tokens on `.sr-studio`, has no body/html/`:root`
  rule, no global reset, no remote fonts (the studio uses the host's font). `npm test` checks all of that.

## What a host provides

- The two bundler paths: resolve `react`, `react-dom/client`, `remotion`, `@remotion/web-renderer`, `@remotion/media`, `@huggingface/transformers`, `@mlc-ai/web-llm` from the host's own `node_modules`; compile `.jsx`.
- The API: a same-origin function at `cfg.api` (see `docs/SMARTREPORTS_NATIVE_STUDIO.md`) that signs and forwards to the pod. Paths used: `${api}/jobs[/...]`, `${api}/market[/...]`,
  `${api}/agency/logo`, `${api}/ai-config`.
- CSP of the host page (only where it has one): `img-src blob:` (screenshots, logo) and `style-src 'unsafe-inline'` for the report frame (it is an inline frame, so it inherits the page's policy; `frame-src` does not apply to it), `media-src blob:` and `worker-src blob:` (video report, voiceover), `connect-src` for `https://www.remotion.pro` (Remotion's licence metering) and, for Browser AI, the model host
  named by `ai-config` (and `script-src 'wasm-unsafe-eval'`). Without those the screen that needs one says so or stays plain; nothing else breaks.
- Browser AI only: copy `onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}` to a path of the host and pass it as `cfg.aiAssetBase`, or set `cfg.ai = false`.
- The handoff: list `cfg.actions` and implement `cfg.onAction` (open the other studio with the business filled in; text only).

## The pod's own pages share the same files

`free-audit/src/ui/index.html` and `market.html` are tiny pages that load `standalone.js` (an ES module served as `/_gate/free-audit/standalone.js`), which imports the studio modules
served from this folder as `/_gate/free-audit/studio/*` (the pod serves `*.js` and `*.css` in this folder) and mounts them with a configuration for the pod itself
(`api = /_gate/free-audit/api`, the hand-over to the framing window through `handoff.js`, as before). `video.html` and `ai.html` load bundles built by
`free-audit/video/build-video.mjs` and `free-audit/browser-ai/build-ai.mjs` from the same sources (`video/entry.js`, `browser-ai/entry.js`; React, Remotion and the model
libraries need a bundler). The pod's image therefore needs this folder next to `free-audit/` (`/app/studio`). The server's own code reaches the shared pure files
(`roi.js`, `video-speech.js`, `ai-check.js`, `ai-models.js`) through small re-exports (`free-audit/src/ui/roi.js`, `src/video-speech.mjs`, `src/ai-check.mjs`, `src/ai-models.mjs`).

## Files

| file | what |
|---|---|
| `index.js` | `mountSmartReports`, the screen switch, the tab bar |
| `core.js` | element builders, request path, downloads, report viewer, print, cleanup |
| `audit.js`, `market.js` | the free site audit and market scan screens |
| `roi.js`, `gsc.js` | the ROI formula and the Search Console CSV reader (pure; `roi.js` is also read by the server) |
| `handoff.js` | which actions are offered and how one is sent to the host |
| `video.js`, `video-app.jsx`, `ReportVideo.jsx`, `video-speech.js` | the video report (lazy): loader, React screen, Remotion composition, captions and browser-voice helpers |
| `ai.js`, `ai-core.js`, `ai-check.js`, `ai-models.js`, `engine-transformers.js`, `engine-webllm.js` | Browser AI (lazy): screen, device and runner logic, the checks on model text, the allow-list, the two engines |
| `studio.css` | all styles, under `.sr-studio` |
| `test/` | `npm test` (`test:studio`): jsdom host page, real pod routes behind a fake same-origin API |

## Tests

`cd apps/smartreports-brand/studio && npm test` (needs `jsdom`, found in the repo root or in `free-audit/node_modules`). They check: mount and destroy leave nothing behind and do not change
the host page; a full audit flow against the real routes (start, poll, report, exports, downloads by `cfg.fetch`); hostile text renders as text; handoff buttons appear only for `cfg.actions`
and call `onAction` with the service's record; a 401 calls `signIn` once; the key is only an `x-openai-key` header; the CSS is fully scoped. The pod's own pages are tested in Chromium by
`free-audit/test/standalone-pages.test.mjs` and `video-render.test.mjs`.
