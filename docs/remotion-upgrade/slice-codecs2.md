# Slice codecs2: closing the open gaps of slice-codecs

Chromium 158 headless, Remotion 4.0.540. No application code needed a fix: every check below passed. Harness additions: `libcodecs.mjs`, `leak.mjs`, `libleak.mjs`, `hevcprobe.mjs`, `__exportRaw` in `harness/main.tsx`. Evidence in `evidence/codecs2/`.

## (a) tsc, per-file against the base
`tsc --noEmit` with a tsconfig listing the five changed files (exportPrefs, finalOutput, ExportSettingsPanel, libraryAnimations, webExport; imports followed), run on the branch and again with those five files checked out from `origin/develop`. The errors that land in those files are identical in both runs (`tsc-branch-files.txt` = `tsc-base-files.txt`): ExportSettingsPanel `TS2322` null not assignable to Element, libraryAnimations `TS7016` x2 (untyped `exportClient.js`), webExport `TS2353` (`metadata` option). All three were already there on develop; the branch introduced none. (The other ~440 errors printed come from unrelated imported files such as `netlify/functions/_personalization/.../networkSafety.ts` and are not in the changed files.)

## (b) Library-animation second pass with the new codecs
Real saved-prefs export (`__exportPrefs`, 720p, custom kbps) of the same project with and without the `lt-clean-bar` library animation, decoded with ffmpeg at 0.8/1.6/2.4 s; changed pixels vs the same export without the animation; ffprobe; full decode.
- AV1 MKV 1500 kbps, VP9 WebM 1500, H.264 MP4 1500, H.264 MOV 3000, VP8 WebM 1500 (simple source) and H.264 MP4 1000/4000, AV1 MKV 1000/4000, VP9 WebM 1000/4000 (busier source): all 11 produced the requested codec and container, 1280x720, audio present, clean decode, and 25k-52k changed pixels at all three times (animation visible). The options handed to the first pass were `videoBitrate` in bits per second with the chosen container and codec (the second pass receives the same numbers; `libraryAnimations.ts` passes `container`, `videoCodec`, `videoBitrate`).
- Bitrate: the files land under the request on these mostly static fixtures (e.g. H.264 1000/4000 kbps gave 442/1402 kbps with the animation, 487/1394 without; VP9 727/1862 vs 576/952; AV1 408/676). Encoders spend less than the target on simple content, as slice-codecs documented; the value scales with the request and matches the no-animation export closely for H.264/AV1. The exact bitrate cannot be proven to be "hit" on this content, only that the second pass honours it like the first pass.
- Transparent plus library animation is refused by the engine with a clear message (existing guard); unchanged.
- 5 library exports in one page (AV1 MKV, VP9 WebM, H.264 MP4, H.264 MOV, VP8 WebM): all succeeded, 0 live workers after each, no page errors (`libleak.txt`).

## (c) Batch, cancel, retry, repeated exports
- Batch of 3 from saved prefs: MOV/H.264 (2000 kbps, 720p) and WebM/VP8 (1500 kbps): 3 done each, extension, MIME, codec and audio as requested, decode clean.
- One page: 6 non-transparent exports (MP4 h264, WebM vp9, MKV av1, MOV h264, WebM vp8, MP4 h264 again) and 6 transparent (WebM vp9, MKV vp9, WebM vp8, WebM vp9, MKV vp8, WebM vp9): all succeeded and decoded with the right codec. Workers: 0 alive after every export. Blob URLs left outstanding: 0-1 (opaque) and a constant 2 held by mediabunny's colour/alpha splitter/merger (measured in 10 consecutive transparent exports: 2 every time, `leak-results.json`); that is the per-page URL the previous fix deliberately stops revoking, and it does not grow.
- Cancel and retry: abort-signal cancel at 30% (AV1 MKV), `cancelActiveExport()` at 30% (H.264 MOV) and cancel of a transparent VP9 WebM each returned `reason: cancelled`, `active: false`, then the retry of the same options in the same page succeeded and decoded; a following VP8 WebM also worked.

## (d) HEVC
2808 `VideoEncoder.isConfigSupported` configs (hvc1 and hev1, profiles 1-4, levels 3.0-5.1, main and high tier, 640x360/1280x720/1920x1080, `no-preference`/`prefer-software`/`prefer-hardware`, with and without the `hevc` bitstream formats) with default flags and again with the HEVC encoder feature flags: 0 supported, both runs. `VideoDecoder` HEVC unsupported too and `MediaRecorder` offers no HEVC type (`hevc-probe.json`). There is no WASM or ffmpeg-free route in the app, and adding an HEVC encoder is out of scope. The refusal stays. The panel text for an unavailable HEVC choice is "This browser cannot encode HEVC (H.265). Chrome and Edge only offer HEVC with supported hardware, Firefox never; Safari on a recent Mac can. Use H.264 (MP4) or AV1/VP9 instead." (`webExport.ts`), and the export stops with the same message.

## Not done
A real HEVC file (no encoder here). Exact-kbps proof on content too static to fill the budget (see b).
