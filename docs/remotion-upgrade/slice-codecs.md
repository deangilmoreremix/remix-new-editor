# Slice codecs: AV1, HEVC, MKV/MOV, exact bitrate, transparent MP4

Remotion 4.0.540 (`@remotion/web-renderer` + mediabunny), Chromium 158 headless (`/opt/pw-browsers/chromium`). Nothing was bumped.

## Done

| Item | Status | How |
|---|---|---|
| AV1 | Works end to end | Codec choice in the Export settings panel, saved in the export prefs, sent by `resolveExportOptions` to `renderMediaOnWeb`. Real files: AV1 in MP4, WebM, MKV and MOV (MP4/WebM/MKV listed in the matrix), `codec_name=av1`, `pix_fmt=yuv420p`, full ffmpeg decode clean. |
| HEVC (H.265) | Fully wired; **not encodable in this Chromium** | `getEncodableVideoCodecs` returns no `h265` and raw `VideoEncoder.isConfigSupported` is false for `hvc1` and `hev1` in every hardware mode (`evidence/codecs/capability-matrix.json`). The panel greys the option out with the compatibility message, a saved HEVC choice shows an alert, and the export (single, batch, extra shapes) stops with the same message and names the supported alternative; it never falls back silently or to a server. Where a browser reports an HEVC encoder (Safari on a recent Mac, Chrome with a hardware encoder) the pipeline is the same as for any codec and is unit-tested with a mocked renderer; a real HEVC file could NOT be produced or decoded here. |
| MKV, MOV | Works | Format chips MKV and MOV, `container` option to the renderer, `.mkv` / `.mov` file names and `video/x-matroska` / `video/quicktime` MIME types carried to the download and to batch/zip names. H.264, VP9, VP8, AV1 verified in MKV; H.264 in MOV (AV1 in MOV via prefs). |
| Codec choices | h264 / h265 / vp9 / vp8 / av1 | Gated by the real capability probe (`probeWebExportSupport` now reports `codecs`, `mkv`, `mov`). A codec the chosen container cannot hold (H.264 in WebM, HEVC in WebM) is refused with the containers that can hold it; the panel drops the codec or switches the format instead of failing at render time. |
| Exact bitrate | Works | A number in kbps or Mbps beside the presets (`bitrateKbps` in the prefs, 50 kbps to 500 Mbps), sent as bits per second (`videoBitrate: number`) to `canRenderMediaOnWeb` and `renderMediaOnWeb`, also to the library-animation second pass. Measured on busy 1080p footage (`evidence/codecs/noise-bitrate.md`): H.264 1000/3000/9000 kbps requested gives 1209/3039/9023 kbps; AV1 957/2759/7868; VP9 918/2236/6766. On a mostly static project the encoder spends less than requested (as a variable-rate encoder does) so the file can be smaller; the panel says so. |
| Transparent | WebM and MKV (VP9 or VP8) with alpha | Alpha verified by decoding with libvpx and compositing over magenta: 80% of pixels stay magenta, the text/logo/band pixels are opaque, `alpha_mode=1` tag, `alpha_max=255` (`evidence/codecs/alpha/`). MKV transparent is new. |
| Batch / extra shapes / file names | Works | All three go through `resolveExportOptions`; a real 3-video batch with `{format: mkv, codec: av1, 720p, 1500 kbps}` gave three clean 1280x720 AV1 `.mkv` files; a VP8 WebM batch worked; an HEVC batch failed each item with the compatibility message (`evidence/codecs/batch-matrix.md`). |

## Bug found and fixed on the way

The 3rd transparent export in one page session failed with `Color/alpha splitter worker error.` (also in batch). mediabunny keeps the splitter worker's blob URL for the life of the page, and `withWorkerBlobCleanup` revoked it after the first render. Transparent renders no longer go through that cleanup (they have no AAC worker to clean). Reproduced before (`webm, webm, webm` failed on the 3rd) and verified after (webm x3, mkv x2, vp8 all succeed).

## Transparent MP4: not possible, proven

- H.264 has no alpha plane.
- HEVC with alpha: the Chromium encoder reports `alpha: 'keep'` unsupported for every codec and HEVC is not encodable at all here.
- Calling `renderMediaOnWeb` directly (no app guard) with `transparent: true`: MP4 + VP9, MOV + VP9, MP4 + H.264, MP4 + AV1 all throw `Transparent videos are only supported with the "webm" and "mkv" containers`; AV1 in WebM/MKV throws `only supported with the "vp8" and "vp9" codecs`; WebM and MKV with VP9/VP8 work (`evidence/codecs/raw-renderer-alpha-results.json`).
- The UI keeps the checkbox disabled for MP4, MOV, H.264, HEVC and AV1, explains exactly why, and offers a "Switch to transparent WebM" button. The export itself refuses with the same message (`TRANSPARENT_MP4_MESSAGE`).

## Verified in real Chromium (this build)

Capability detection (`evidence/codecs/capability-matrix.json`, `support-probe.json`): MP4 encodes h264, vp8, vp9, av1; WebM vp8, vp9, av1; MKV and MOV h264, vp8, vp9, av1; **no h265 anywhere**. Audio: MP4/MKV/MOV aac, opus, mp3, pcm-s16, flac; WebM opus.

Export matrix (`evidence/codecs/export-matrix.md`, `codec-matrix-results.json`, `prefs-matrix-results.json`): auto, h264 MP4, AV1 MP4, AV1 WebM, VP8 WebM, H.264 MKV, VP9 MKV, H.264 MOV, AV1 MOV at 720p/2500 kbps, transparent WebM, transparent MKV; all decode with no ffmpeg errors. Codec-level matrix also covered VP9 WebM/MKV/MP4, AV1 MKV, VP8, and the refusals (HEVC, H.264 in WebM, transparent MP4/H.264/HEVC/AV1).

## NOT done and why

- HEVC output: no encoder in this Chromium, so no HEVC file was produced or decoded here (unit-tested path only).
- AV1 in MOV was exported (720p, 2500 kbps) and decodes, but MOV with VP9/VP8/AV1 is non-standard for QuickTime players; the panel's codec note lists H.264 for MOV as the playable choice.
- Transparent MP4/MOV, transparent H.264/HEVC/AV1: impossible with this renderer (above).
- Library-animation second pass was not re-run with the new codecs/containers in Chromium; it receives the same container, codec and numeric bitrate (`videoBitrate`) as the first pass.
- `npm run lint` / `npm run build` not run (coordinator does); eslint is clean on the changed files; tsc on the changed files shows only two pre-existing errors in files I did not change the typing of (`webExport.ts` `metadata` option and the panel's early `return null`).

## Code map

`finalOutput.ts` (codec/container tables, labels, `chooseWebExportProfile` with `requestedContainer`, transparent rules) · `webExport.ts` (`container`, numeric `videoBitrate`, detection for mkv/mov/h265/av1, `describeExportSupport`) · `exportPrefs.ts` (`codec`, `bitrateKbps`, mkv/mov formats, `resolveExportOptions`) · `guided/ExportSettingsPanel.tsx` · `preview/libraryAnimations.ts` (numeric bitrate) · tests `__tests__/exportCodecs.test.ts`, `exportPrefs.test.ts`, `guided/__tests__/exportSettingsAndAdvancedRender.test.tsx` · harness `codecprobe.mjs`, `codecmatrix.mjs`, `prefsmatrix.mjs`, `rawalpha.mjs`, `batchprefs.mjs`, `alphacheck.py`, `probefiles.py`.
