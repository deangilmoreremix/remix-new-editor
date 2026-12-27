# Smart Speech: synchronization audit (Finalization Task 02)

Scope: how generated speech lines up with captions, personalized visuals, scene lengths and the timeline, in `remix-new-editor` (this repo) and `OpenHiggsBolt`.
Classes: **IV** implemented and verified (a real run or a test that exercises the real code, cited), **IU** implemented but unverified, **P** partial, **M** missing, **NA** not applicable to the repository.
"Before" is the state found at the start of this task (branch tip `5f2290e8d`); "After" is what this task changed.

## remix-new-editor

| Capability | Before | After | Where / evidence |
|---|---|---|---|
| Native provider word timestamps | IV (HeadTTS only: it is the only engine that reports times; Kokoro, Piper, Supertonic, Sherpa TTS report none) | IV | `agent/headSpeech.js nativeTimingFromHead`, `speechNativeTiming.js`; `__tests__/head-speech.test.js`; real browser `smart-speech-extra-W3-align.spec.js` (`docs/evidence/smart-speech/wave3-modes-align-audio/aln-native-results.json`) |
| HeadTTS word timing reaching consumers | IV | IV | `buildTtsTiming` returns the native timing first (never replaced by an estimate or a transcript); clip stores it as `clip.tts.timing`; captions, auto-sync, sidecars and the cue plan read it. New test: native is returned even when a recogniser is supplied; another file's URL never gets it |
| Speech-to-caption | IV | IV | `applySpeech.ts speechCaptionCues`, `auto-sync.ts captionsFromSpeech`, `timelineSidecars.ts`; CAP-002..009 evidence |
| Speech-to-visual (name, headline, offer, CTA, logo layers) | IV for logo/headline/name (`cues/cue-check.json`: picture change 0.06 s after the word); offer/CTA via the layer plan: IU | IV | `applySpeech.ts planVisualSync` (clears the entrance delay). Re-measured in two exported MP4s, see Measurements |
| Product / service images, website screenshot, approved offer and CTA cues from a business profile | IV by unit tests and the wave 3/4 runs; **a defect found**: these cues did not clear the layer's own entrance delay | Fixed + unit test | `speechBusinessCues.js cuePatches`, `useSpokenLine.ts addCues` now send `animationDelay: 0`. A template with a card-flip/slide-wipe entrance (0.3 to 1 s, more at 60 fps scaling) held the offer/CTA back by that long after its word |
| Business logos | IV (`synced-frames.png`) | IV, re-run in the browser (Task 03) | `planVisualSync` logo layer. A logo file was uploaded by hand (Personalization Modal > Advanced Editing > Logo), the line says the business name, Add, render: the logo is first visible at 1.17 s, Whisper hears "Brightside" at 1.22 s (offset -0.05 s, planned 1.13 s). `tests/e2e/wave8-logo-edit-drift.spec.js`, `docs/evidence/smart-speech/wave8-logo-edit-drift/` |
| Prices | M as a separate asset (VIS-008 not started) | M | A price is spoken and shown only as part of the offer/headline text. No price layer or price cue exists; none was added (no new asset discovery) |
| Scene duration fitting (fixed, flexible, locks, max speed, extension limit) | IV | IV | `speechFit.js planSpeechFit`, W3-fit spec |
| Timeline ripple of clips and linked sound | IV (`wave6-timeline-hold-loop`) | IV, re-run | `speechRipple.js`, `speech-hold.ts applyRippleToTimeline` (new pure function, used by `timeline-host-actions.ts`). Re-run in a real browser after the change: both scenarios pass |
| Freeze-frame and B-roll loop | IV | IV, re-run | `speech-hold.ts`; `wave6-timeline-hold-loop.spec.js` freeze and loop: exported lengths 13.733 s and 13.667 s, audio within 0.006 s |
| Caption recalculation after scene extension | P: the ripple moved later clips but not the caption words made from a later narration clip | Fixed + unit test; IV in a browser export (Task 03) | `speech-hold.ts shiftClipCaptions`. Task 03: caption made by the clip inspector's Import .srt moves by exactly the extension (freeze 5.033 s, loop 5.167 s); in the exported MP4 OCR reads it inside the shifted window and not at its old time (`wave8-ripple-layers/`) |
| Overlay recalculation | IU (`speech-ripple.test.js` only) | IV by unit test and, in Task 03, in a browser export | An overlay made with Add to timeline > Overlays & forms > Smart Text moves by exactly the extension; OCR reads its text inside the shifted window and not at its old time (freeze and loop) |
| Transition recalculation | **M for held scenes**: a dissolve out of a scene that is frozen or looped lost its overlap (the extra seconds are separate clips, so the scene end no longer touched the next clip) and would be dropped from the export; also the clip a dissolve leads into overlaps the scene and was not moved at all | Fixed + unit test | `speech-hold.ts retargetTransitionsToHeldEnd`, `lastLoopPictureId`, dissolve target handling in `applyRippleToTimeline`; scene markers after the scene also move Task 03: a dissolve added with the clip inspector's Add transition keeps its 0.5 s overlap, shifts by exactly the extension and leaves from the held or looped piece; the export shows it (SSIM to the scene 0.72, 0.55, 0.24; to the next clip 0.29, 0.53, 0.72). **A second defect was found by the export**: a dissolve out of a frozen-frame picture failed with `UnsupportedInputFormatError` (the GL transition fed a PNG to the video decoder); fixed in `gl-transition-export.ts` and `GlTransitionLayer.tsx` (still pictures are drawn as images), unit test `gl-transition-still.test.ts` failed before and passes now. |
| Alignment after speech edits (script edit, voice or language change, regenerate) | P: timing was keyed by the generated request in the window (`last.key`) and by blob URL for native timing, so the window never reused stale timing; but a clip's saved timing was trusted even if its narration was later replaced or edited | Fixed + failing-then-passing test | `speechTimingGuard.js` (`stampTiming` at Add, `usableTiming` at every reader); `auto-sync.test.ts` (2 new tests fail without the guard, pass with it) |
| Timing survives save, load, export | IV for plain timing (`smart-speech-clip-persist.test.ts`) | IV including native timing with visemes, phonemes and the new identity stamp | `db-converters` stores `tts` whole; round-trip test extended; `timelineSidecars.ts` exports cues from the same timing |
| Manual offset correction (word-time edit) | IU (ALN-025) | IV (Task 03) | In the Timeline Editor window, Verify timing, then the Word times table: "Sarah" 0.58-0.90 s changed to 0.98-1.30 s ("1 word adjusted by hand"); the saved project holds 0.98/1.30 with `edited: true` before and after a reload and reopen (`wave8-word-edit-persist/`). **Defects found**: (1) the Timeline Editor never asked to download the recogniser, so Verify timing silently did nothing unless Whisper was cached; it now asks like the guided flow (`smart-speech.ts confirmTimingDownload`, unit test failed then passed). (2) when the fit speaks the line again faster, a hand correction belongs to the earlier audio and is dropped; the window now says so |
| Drift detection (cue more than 0.3 s from its word) | IU | IV (Task 03) | Personalization Modal step 4: the quality check passes, then after the logo layer is moved 1.2 s later it warns "1 of 3 items appear more than 0.3 s away from their words" (`wave8-logo-edit-drift/drift-warning.png`). **Defect found**: the project check ignored a logo or business-name layer that has no text of its own (only the headline was checked); it now uses the business name the person typed (`projectQa.ts`, test failed then passed) |
| Cues and captions inside the video | IV (`captionBounds`) | IV + new `captionOrder` check | `speechQa.ts`; `sanitizeWordTimes` makes caption words inside the audio, in order, start before end, at the point captions are drawn (`auto-sync.ts`) |
| Final timeline uses the MEASURED audio length | IV | IV + shown | the clip is as long as the audio file; the Timeline Editor now reports "Added N s of narration (measured from the audio)" after Add (`[data-status="added"]`). The "Fitted ... Scene extended" line before Add stays labelled as an estimate |

## OpenHiggsBolt

OpenHiggsBolt has no Timeline Editor, caption layer or project clip model, so most of the above is **NA**. Compatible items only:

| Capability | Class | Evidence |
|---|---|---|
| Native HeadTTS word times in the spoken line (`SpokenLine.words`) | IV | `head-speech.test.ts`; real browser run in `SMART_SPEECH_PARITY_AUDIT.md` (9 word times) |
| Word times fresh for regenerated or edited speech | IV after this task | `head-speech.test.ts`: edited script gets its own words, "voice again" replaces the cached times |
| Word times valid (inside the audio, ordered, start before end) | IV after this task | `clampWords` in `speakLine.ts` + test |
| Speech-to-caption, speech-to-visual, scene fitting, ripple, hold/loop, transitions, project save of timing | NA | no consumer exists; not built (task rule) |
| Paid-request check | repaired, see below | `e2e/helpers/paidRequestCheck.ts`, `e2e/smart-speech-batch-live.spec.ts` |

## Paid-request check

The old check in `OpenHiggsBolt/e2e/smart-speech-batch-live.spec.ts` ran as a separate last test over module-level lists, so a run of one engine (or a skipped run) asserted over an empty list and passed. Now:
- `paidRequestCheck` (a pure function; remix `scripts/speech-live/paidRequestCheck.mjs`, OHB `e2e/helpers/paidRequestCheck.ts`) fails on an empty capture, on any paid speech host or route, and (strict, used by OHB) on any host outside the free allow-list.
- OHB: the check runs inside each generation (`batch()`), on the requests that page made, and a negative-control test fulfils a request to `api.elevenlabs.io` on the page and requires the same checker to flag it. Unit tests with injected paid endpoints: `tests/smartSpeechPaidRequestCheck.test.ts`.
- remix: `watchNetwork` now also keeps `urls`; `expectNoPaid(net)` requires a non-empty capture. Used by `wave6-timeline-hold-loop.spec.js` and `wave7-two-recipients.spec.js`. Task 03: 40 older specs now use `expectNoPaid(net)` (the `net.paid` shape; specs that keep a local `paid` list or `S.paid` were left as they are). `watchNetwork` also records failed requests (`net.failed`).

## Measurements (Finalization Task 02)

All from exported MP4s, Piper en_US-ryan-medium, Whisper-base word times, frame OCR (`scripts/speech-live/sync-measure.mjs`, `tests/e2e/wave7-two-recipients.spec.js`, evidence `docs/evidence/smart-speech/wave7-sync/two-recipients/`). Offset = first frame whose text reads as the item minus the second its first word was heard (12 frames per second); negative means the picture came a little before the word, which is how the plan is built (cue at the word start minus a small lead).

| Recipient | Item | Heard | First visible | Offset | Plan time |
|---|---|---|---|---|---|
| A (Sarah, Brightside Dental) | headline | 2.16 s | 2.16 s | 0.00 s | 2.07 s |
| A | offer "Free whitening kit" | 3.50 s | 3.17 s | -0.33 s | 3.43 s |
| A | call to action "Book online today" | 4.40 s | 4.40 s | 0.00 s | 4.30 s |
| B (Marcus, Redwood Roofing) | headline | 2.04 s | 2.12 s | +0.08 s | 2.00 s |
| B | offer "Free roof inspection" | 3.60 s | 3.35 s | -0.25 s | 3.53 s |
| B | call to action "Call us tomorrow" | 4.74 s | 4.74 s | 0.00 s | 4.63 s |

- Every item was absent in the frame before its first-visible frame (OCR), and no item was more than 0.7 s after its word (largest +0.08 s). The earlier 2 s offer/CTA delay no longer occurs.
- Leak sweep (one OCR frame per second plus the Whisper transcript): recipient A's video and transcript hold nothing of B and the reverse; both transcripts say the recipient's own name, business, offer and call to action.
- Durations (ffprobe): A and B both video 12.000 s, audio 12.010667 s (drift 0.011 s, under one frame at 24 fps).
- Website-profile path re-run (`website-cues/`): R1 logo/product/offer +0.20 s (one 0.2 s sample), R4 offer +0.20 s, CTA +0.20 s, video 18.000 s, audio 18.005 s.
- Timeline hold/loop (`timeline-hold-loop-results.json`): freeze: scene +5.23 s, later clips +5.233 s, export video 13.733 s / audio 13.739 s; loop: +5.167 s, export 13.667 s / 13.675 s. Undo restores 4 clip cards, Redo 6.
- Paid requests: the two-recipient run captured 3964 requests; hosts 127.0.0.1:3281, cdn.jsdelivr.net, cdn.muapi.ai, fonts.googleapis.com, fonts.gstatic.com, huggingface.co, us.aws.cdn.hf.co, www.remotion.pro; paid list empty. `cdn.muapi.ai` (a stock-asset CDN the app's own page loads, not a speech endpoint) and the Remotion licence host are not in the strict free-speech allow-list, so remix runs the non-strict check (paid hosts/routes only); OHB runs the strict check and its hosts were all on the list.

## Task 03 (closing the Task 02 gaps)

- Browser run, freeze (E = 5.033 s) and loop (E = 5.167 s) on a two-clip timeline with a caption (SRT cue), an overlay (Smart Text) and a dissolve: B, caption, overlay and the dissolve overlap each shifted by exactly E in timeline state. Export (draft preset): video 12.533 s / audio 12.544 s (freeze), 12.667 s / 12.672 s (loop). Paid-request capture: 3130 requests, `paid` empty.
- Logo, word edit and drift: see the table rows above. Logo cue offset -0.05 s; saved edit 0.98 s before and after reload; drift message after a 1.2 s move.
- Piper flake (`piper_phonemize.wasm/.data` from `cdn.jsdelivr.net`, "NetworkError"/"Failed to fetch"): intermittent. In real Chromium the worker's fetch failed with `net::ERR_FAILED` on all tries in some runs and worked in the next ones; the same file fetched from a page or blob worker succeeded 8/8 (wasm 635,212 bytes, data 18,077,249 bytes) and with curl 6/6, and 120 parallel requests across 12 hosts did not reproduce it. The cause is the sandbox egress proxy or the CDN answer, not application logic, but it is not proven. What was ours: the files were downloaded again on every synthesis, with no retry and no cache. Now `piper/assetFetch.js`: 4 tries (0.6, 2, 5 s back-off) for network errors, 429, 5xx and short bodies, once per worker in memory, and an actionable error (`PIPER_ASSET_UNREACHABLE`: file, host, tries, advice); unit tests `piper-asset-fetch.test.js`. The retry reduces but does not remove the failures in this sandbox: roughly one of three to four browser runs in the last session still ended with the error after four tries (and some with HTTP 429 on the voice file from the same proxy), so long runs are re-run by hand.

## Remaining
- Caption, overlay and transition ripple are now browser-verified for freeze and loop. Not covered: undo/redo of the ripple with these layers, 60 fps, and captions made from the narration ("Captions from narration") rather than an imported SRT.
- The word-edit check reads the saved project; the caption made from the reloaded timing groups words into one phrase, so it does not show the edited word's own time (the stored time is the evidence).
- Specs that keep a local `paid` array (`dub-local-app`, `smart-speech-app`, `extra-H`, `extra-J-mixed-language`, `extra-L`) and `S.paid` (`extra-A`, `w3-batch-benchmark`) were not converted. The 40 converted specs were checked statically and with `node --check`; they were not all re-run in a browser (too long).
- The business logo was uploaded in Advanced Editing (a hidden file input) and measured with a pixel check of the logo box (`ffmpeg signalstats`), because OCR of the small logo text inside the busy frame did not read it.
- Prices have no separate layer; they are spoken and shown within the offer/headline text.
