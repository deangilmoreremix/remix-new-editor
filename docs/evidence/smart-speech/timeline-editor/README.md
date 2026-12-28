# Timeline Editor evidence (TLN, Path B, render recovery)

Every row below was driven in a real Chromium through the real UI controls (Playwright, run through `scripts/speech-live/run-locked.mjs`),
and the effect was read back either from the downloaded MP4 (ffprobe, band-pass levels per time window, Whisper, OCR of frames, a pixel
colour) or from visible timeline state (clip geometry read from the DOM). Specs: `tests/e2e/smart-speech-timeline-editor-{simple,advanced,pathb,recovery}.spec.js`
with helpers in `tests/e2e/tln-helpers.js`. Narration is real Piper speech (en_GB-alan-low); no paid host was contacted.

## Connection path

| Control (testid / UI) | Handler | State | Preview | Exported MP4 |
|---|---|---|---|---|
| Simple / Advanced (`tl-mode-simple`, `tl-mode-advanced`) | `timeline-workflow-bar.tsx` | workspace mode | step list vs full timeline | n/a (layout) |
| Detect scenes, Smart Speech lane button, Regenerate narration, Synchronize (AutoSync), Captions from narration | `timeline-host-actions.ts` `TL_EVENTS`, `lib/editor/auto-sync.ts` | `Clip.tts`, `clip.captions`, `sceneLocked` (persisted by `db-converters.ts`) | timeline lanes + viewer | speech placed where AutoSync put it (soundSpan), captions burned in |
| Word / phrase markers | `clip-card.tsx` (marks from `tts.timing`) | derived | click a marker moves the playhead | n/a |
| Undo / Redo (`tl-undo`, `tl-redo`) | `workspace-history.ts` (long drags are now one undo step) | history | clip returns / moves again | n/a |
| Lock scene (`tl-scene-lock`), track lock | `use-timeline-drag.ts`, `timeline-editor.tsx` | `sceneLocked`, `track.locked` | drag/trim/split refused | n/a |
| Mute / solo per track | `export-mapping.ts` | track flags | audio preview | muted original tone -91 dB, unmuted -22.1 dB |
| Preview scene / composition | `startPreview` in the workflow bar | playhead range | playhead runs 3.96 s to 8.46 s (scene) and 0 to 18.46 s (all) | n/a |
| Music / Sound effects tracks (`add-music-track`, `add-sfx-track`) | `timeline-bottom-bar.tsx` | audio tracks | lanes | band-pass levels below |
| Overlays & forms: Smart Text, Personalized Image | Add to timeline dialog | overlay clips | viewer | OCR "Hi Sarah, welcome", red pixel 251,0,0 |
| Export tab, per-contact render `[data-rp="export"]` | `web-api.ts` `export.start`, `job.plan` | `ExportJob.plan` | `render-progress.tsx` `render-plan` list | `Timeline 1 - Sarah Lee.mp4` |
| Render recovery banner (`render-recovery`) | `export-tab.tsx`, localStorage `remix.render.pending.v1` | pending render | banner after reload | recovered MP4 |

## Verified rows

| Rows | Evidence | Numbers |
|---|---|---|
| TLN-001..008 Simple mode (video, analyze, mode, voice/language, generate, synchronize, preview, render) | `simple/` | AutoSync moved the line 3.00 s to 3.71 s; first sound measured at 3.75 s in the MP4; scenes at 0 and 3.75 s; h264 1280x720 24 fps + aac 8.30 s; Whisper 0.96; audio mean -19.4 dB / max -1.2 dB |
| TLN-009 video scene track, TLN-010 Smart Speech track, TLN-011 original audio track, TLN-018 waveform (728 lit pixels), TLN-019 zoom (50 -> 110 -> 66 px/s), TLN-020 scrubbing, TLN-021 scene boundaries, TLN-022 word markers (click moves playhead to 1.125 s), TLN-023 phrase markers (3 phrase starts), TLN-024 dragging, TLN-025 trimming, TLN-026 splitting, TLN-027 snapping, TLN-028 undo, TLN-029 redo, TLN-030 scene locking, TLN-031 track locking, TLN-032 regenerate selected narration, TLN-033 preview scene, TLN-034 preview composition | `advanced/advanced-proof.json`, `advanced/*.mp4` | Snap ON landed with the clip end on the playhead (6.0 s) and Snap OFF at 2.417 s (off the half-second grid); undo 2.044 -> 0, redo -> 2.044; locked track moved 0, unlocked 0.956; split at 3.989 s; trim 7.50 -> 6.99 s; render: speech segments [2.08, 4.00] and [5.50, 7.00] match the edited pieces, original tone -91 dB muted vs -22.1 dB audible; h264 1280x720 + aac 8.51 s |
| TLN-012 music, TLN-013 sound effects, TLN-014 captions, TLN-015 personalized text, TLN-016 personalized image; REN-012..017 Path B | `pathb/` (`pathb.mp4`, `render-plan.json`, `pathb-proof.json`) | music 880 Hz -31.4 dB at 1-4 s and -55.2 dB at 7-8 s (stops with its clip); sound effect 1500 Hz -28.7 dB at 5.6-6.4 s vs -61.9 dB at 4.2-5.2 s; original 330 Hz -20.6 dB; OCR reads "Hi Sarah, welcome" and the captions; pixel in the image area RGB 251,0,0; Whisper 0.87; h264 1280x720 24 fps + aac 8.51 s |
| REN-037 render recovery | `recovery/` | reload during a render shows the banner (draft, 24 fps); "Render again with the same options" produced a 1280x720 h264 + aac MP4 |

Path B stage list (read from the Export tab, `render-plan.json`): tokens "1 of 2 filled from the contact; 0 unresolved text removed; 1 kept for the
picture renderer (images)", timing "1 narration clip(s), 8 timed words", layers "3 layer(s)", captions "8 words burned in", mix "1 speech + 3 other audio
clip(s)" (source audio, music, sound effect), encode "720p @ 24 fps, mp4", mux "Sarah Lee: 1.34 MB mp4 written".

## Not verified, with reasons

- TLN-017 Advanced: animation track. Not attempted: no deterministic pixel or timing assertion was built for an Animations item in this pass.
- TLN-040 Modal and timeline share speech, timing and rendering infrastructure. The Smart Speech window, `buildTtsTiming` and the audio placement check are shared
  (both the timeline and the Personalization Modal open the same `smartSpeechModal.js`). The video engines differ: the Personalization Modal renders with
  `@remotion/web-renderer` (`webExport.ts`) and the timeline renders through `exportModel` (`exportClient.js`). So the row stays CONNECTED BUT NOT VERIFIED.
- Lint: `npm run lint` needs about 8 GB and was killed by the shared machine's memory limit; `npm run check:docs` and `tsc` for the touched files pass, and the unit tests
  (`auto-sync`, `template-composition-batch`) pass.
