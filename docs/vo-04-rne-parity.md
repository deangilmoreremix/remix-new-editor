# VO-04 parity: OpenHiggsBolt (OHB) local voiceover and script writer -> remix-new-editor (RNE)

RNE already carried the same local-AI code as OHB's pre-VO-04 base (the files were byte-identical), so every OHB defect was present here and most fixes
port directly. Two things differ and were handled rather than copied: RNE's app runs `@huggingface/transformers` 4.3.1 (not downgraded), while
`kokoro-js` keeps its own nested 3.8.1 with its own ONNX runtime; and RNE has the source at `src/` (OHB: `apps/video-outreach/src/`).

Evidence levels: unit = vitest only; build = production build passes; runtime = real model inference in Chromium (WASM only; no WebGPU adapter in the sandbox).

| OHB VO-04 item | RNE status | Evidence |
|---|---|---|
| Real GPU-adapter probe for the voice (`probeDeviceAsync`) | ported now | unit; runtime probe reported `webGpu:false` on a machine with `navigator.gpu` but no adapter |
| `shader-f16` probe, q4f16 with no f16 gives empty text (writer) | ported now (`capabilities.ts`, `localLlm.assessDevice`, worker `webgpuOk(needF16)`); applies on 4.3.1 because it is an ORT/adapter property | unit; runtime: no-GPU path only (WASM file chosen, 372 MiB) |
| Stop during first Kokoro download | ported now (`LocalVoiceEngine.cancelAll` -> `cancelInstall`) | unit |
| Stop mid-sentence returns at once | ported now (`audio-manager.generate`) | unit; runtime: abort resolved in 1 ms |
| Bundled ORT assets and `wasm.proxy`, no jsdelivr, no main-thread freeze (Kokoro) | ported now, with an RNE correction: the settings must go on the nested 3.8.1 Transformers.js that kokoro-js imports, because kokoro-js's exported `env` only has `wasmPaths` and the app's 4.3.1 `env` is a different runtime. OHB's version (which edits the top-level env) would have been a no-op here. | runtime: before the fix 2 jsdelivr requests and a 14.5 s main-thread gap; after, 0 jsdelivr and 148 ms max gap |
| Bundled ORT for the writer worker | not ported: OHB did not bundle it either. On 4.3.1 `env.useWasmCache` (default on) keeps the ORT files in Cache Storage after the first start, so there is no repeat network use | runtime: second and third use made 0 requests; first start fetches 2 ORT files from cdn.jsdelivr.net (already allowed by the CSP) |
| Release/dispose after a batch and when idle (`unload`, `release`, 120 s) | ported now | unit; runtime: `release()` true |
| Never publish a `blob:` greeting when upload fails; per-prospect retry | ported now (`OutreachStudio.js`) | unit (existing + new); not run end to end (needs the Supabase upload path, which was out of bounds) |
| Sentence chunking for long Kokoro text in `kokoro.worker.js` | ported now (main-thread path `kokoroRuntime` already chunked) | unit; runtime of the in-page path: a 14-sentence script gave 100.9 s of audio and a 6-sentence one 42.7 s; the worker file itself was not run in a browser |
| Live voice status, progress bar, Stop button, "Loading saved copy", friendly errors | ported now (`localVoiceover.js`, `LocalVoicePanel.js`) | unit; runtime: status phases and "NN% (x of 93 MB)" text seen |
| Write again (`variant`, sampling) | ported now (worker, protocol, `localLlm`, panel) | unit; runtime: variant call ran (short CTA gave identical text twice) |
| Intro/CTA fitted whole-sentence or whole-word (`fitText`) instead of `slice` | ported now | unit |
| `cleanReply` loop/echo trimming, token cap `1.5 x words + 16` | ported now | unit |
| Byte-accurate model sizes (372 / 262 MiB) | ported now (`catalog.ts`); same SmolLM2 files, so OHB's measurement holds | runtime: stored size 390,052,544 B, catalog 390,074,230 B |
| Plain-language network error in the writer panel | ported now | unit |
| Brand-tone field, promotion script (13 kinds) | ported now | unit; runtime: intro and CTA only |
| "Hear it with the free local voice" hand-off, Free memory | ported now (panel + `OutreachStudio.js`) | unit; not clicked in a browser |
| Extra facts-check patterns (opinions, ratings, savings/earnings, quotations) | ported now (`localWriter.js`); the existing check and its gating are untouched | unit (`localWriter.vo04.test.js`) |
| Transformers.js 3.8.1-specific notes in OHB evidence | not applicable: RNE stays on 4.3.1; no 3.8.1 workaround was copied | |
| OHB vitest include line, `vitest.config.ts` | not applicable: RNE's suites already run from `src/**/__tests__` | |
| OHB engine-parity script, Vite alias for the nested ORT path | not applicable: RNE resolves `node_modules` at the repo root | |

## Real browser results on the ported code (Chromium, WASM, 4 cores, built with Vite from this branch)

A small harness page built from the real modules (`localVoiceover.speakLocal`, `localLlm`, `localWriter`, the local-ai worker); not the full studio UI.

- Nothing downloads when the page opens (0 requests).
- Kokoro first use: model 92,361,116 B plus a 522,240 B voice; greeting 1 took 19.6 s cold; greetings of 5.0, 4.1 and 3.4 s, RMS 0.065 to 0.069; 3 distinct prospects, each inferred.
- Reload and a second use: 0 network requests; Cache Storage holds `transformers-cache` and `kokoro-voices`.
- Audio element `currentTime` advanced during playback. Stop returned in 1 ms with an AbortError. Release returned true.
- Writer (SmolLM2-360M-Instruct, WASM): intro in 51.7 s, CTA in 42 s; model reuse across new pages made 0 requests; page gap during generation 4 ms.
- Not verified: WebGPU, other browsers, the full studio flow (teleprompter, editor insert, save/reload, MP4 export) which depends on the Supabase-backed path.

## End-to-end fixes

Five defects found when the whole workflow was run end to end in OpenHiggsBolt (commit `d83cfd586`) were checked against RNE; all five were present and are fixed here.

| Fix | Where | Test |
|---|---|---|
| An accepted greeting stores `{{company}}`, not the one prospect's business name (one template serves every prospect) | `tokenizeCompany` in `localWriter.js`; `accept` in `LocalWriterPanel.js` | `localWriter.vo04.test.js`, `LocalWriterPanel.test.js` |
| The Generate step names the free local voice instead of the unused stock voice | `voiceSummary` in `draft.js`; `OutreachStudio.js` | `localVoiceover.test.js` |
| "Try the model anyway" is remembered while the model is installed and forgotten when it is deleted | `LocalWriterPanel.js` (localStorage key `ov-local-writer-force-v1`) | `LocalWriterPanel.test.js` |
| Installed size is never below what was downloaded (it once recorded "1 MB" for a 372 MB model) | `cinegen/lib/local-ai/manager.ts` | `localManager.vo04.test.js` |
| No "(1 MB)" flash when a download finishes: the progress handler copies the installed size | `LocalWriterPanel.js` | `LocalWriterPanel.test.js` |

RNE stays on Transformers.js 4.3.1. These were checked by unit tests only; they were not re-run in a browser here.
