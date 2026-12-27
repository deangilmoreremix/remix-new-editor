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
| Business logos | IV (`synced-frames.png`) | IV | `planVisualSync` logo layer; asset facts in `speechBusinessCues.assetFacts`. Not re-run in the browser here: the modal's logo upload was not driven (see Remaining) |
| Prices | M as a separate asset (VIS-008 not started) | M | A price is spoken and shown only as part of the offer/headline text. No price layer or price cue exists; none was added (no new asset discovery) |
| Scene duration fitting (fixed, flexible, locks, max speed, extension limit) | IV | IV | `speechFit.js planSpeechFit`, W3-fit spec |
| Timeline ripple of clips and linked sound | IV (`wave6-timeline-hold-loop`) | IV, re-run | `speechRipple.js`, `speech-hold.ts applyRippleToTimeline` (new pure function, used by `timeline-host-actions.ts`). Re-run in a real browser after the change: both scenarios pass |
| Freeze-frame and B-roll loop | IV | IV, re-run | `speech-hold.ts`; `wave6-timeline-hold-loop.spec.js` freeze and loop: exported lengths 13.733 s and 13.667 s, audio within 0.006 s |
| Caption recalculation after scene extension | P: the ripple moved later clips but not the caption words made from a later narration clip (those are absolute timeline times) | Fixed + unit test | `speech-hold.ts shiftClipCaptions`; `speech-hold.test.ts` (words move by exactly the extension). Browser-exported check: not done (see Remaining) |
| Overlay recalculation | IU (`speech-ripple.test.js` only) | IV by unit test on the real plan; not in a browser export | `speech-hold.test.ts`: overlay after the scene moves by the extension, one ending with the scene ends with its new end, an earlier one is untouched |
| Transition recalculation | **M for held scenes**: a dissolve out of a scene that is frozen or looped lost its overlap (the extra seconds are separate clips, so the scene end no longer touched the next clip) and would be dropped from the export; also the clip a dissolve leads into overlaps the scene and was not moved at all | Fixed + unit test | `speech-hold.ts retargetTransitionsToHeldEnd`, `lastLoopPictureId`, dissolve target handling in `applyRippleToTimeline`; scene markers after the scene also move |
| Alignment after speech edits (script edit, voice or language change, regenerate) | P: timing was keyed by the generated request in the window (`last.key`) and by blob URL for native timing, so the window never reused stale timing; but a clip's saved timing was trusted even if its narration was later replaced or edited | Fixed + failing-then-passing test | `speechTimingGuard.js` (`stampTiming` at Add, `usableTiming` at every reader); `auto-sync.test.ts` (2 new tests fail without the guard, pass with it) |
| Timing survives save, load, export | IV for plain timing (`smart-speech-clip-persist.test.ts`) | IV including native timing with visemes, phonemes and the new identity stamp | `db-converters` stores `tts` whole; round-trip test extended; `timelineSidecars.ts` exports cues from the same timing |
| Manual offset correction (word-time edit) | IU (ALN-025) | IU | `ctcAlignCore.js editWordTiming`, word-times table in the window; unit-tested in `ctc-align.test.js`. Not driven in a browser here |
| Drift detection (cue more than 0.3 s from its word) | IU | IV by unit test | `speechQa.ts` check `cue-<layer>`; new test: 2 s late is `warn`, 0.2 s is `pass`. Project QA also checks it on layers (`projectQa.ts`) |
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
- remix: `watchNetwork` now also keeps `urls`; `expectNoPaid(net)` requires a non-empty capture. Used by `wave6-timeline-hold-loop.spec.js` and `wave7-two-recipients.spec.js`. Older specs still assert `net.paid` equals `[]` in the same test as their generation (not in a separate test); they can switch to `expectNoPaid` when next touched.
