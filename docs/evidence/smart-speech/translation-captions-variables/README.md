# Translation, captions and variables: real-browser evidence (Agent G)

One real Chromium run (`tests/e2e/smart-speech-extra-J-translation-captions-vars.spec.js`) drives the real Personalization Modal:
studio -> Personalize -> step 3 -> Smart Speech window -> Translate / token check / Add -> step 4 Captions panel -> Render -> downloaded MP4.
Nothing is mocked. The run fails if a paid inference host is contacted (none was: `paid: []` in `results.json`).

Files here:
- `results-fresh-profile-run.json`: the first full pass on an empty browser profile (real OPUS-MT download, every download asked first).
- `results.json`: the final pass (models already cached in the profile; the translation memory is cleared at the start).
- `translated-captioned.mp4` and `translated-captioned-ffprobe.json`: the exported file. `frame-N.png`: frames read with Tesseract.
- `captions-es.srt / .vtt / .json / .ass`: files downloaded with the panel's own buttons.
- `j1` to `j7` screenshots: the token check, autocomplete, translation, speech and captions as the person sees them.

## What was measured (fresh profile run)
| Measure | Value |
|---|---|
| Models downloaded (each asked first) | OPUS-MT en-es 120 MB, Piper es_ES-carlfm-x_low 28 MB, Whisper base 80 MB |
| Translation en to es, real model | 98.3 s including the 120 MB download; stages seen: not-downloaded, downloading, initializing, translating |
| Same line again (translation memory) | 0.14 s, no model |
| Exported MP4 | h264 1080x1080 + aac, 12.0 s, mean -25.9 dB, max -7.4 dB (not silent, not clipped) |
| Whisper (small) on the MP4 audio vs the spoken line | agreement 0.87 in the fresh-profile run, 0.99 in the final run (`results.json`); the final run's translation also ran the real model (stages initializing, translating, 97 s) with the memory cleared at the start |
| Burned-in captions | Tesseract read "HOLA SARAH BIENVENIDO A ACME DENTAL" and "CONSIGUE UN PRESUPUESTO GRATUITO POR 49,99 US" in frames at the spoken times; the frame after the speech had no caption |
| Caption timing label | "transcribed (heard by Whisper), verified" (never "verified" for estimated) |

## Connection path (control -> handler -> service -> state -> preview -> export)
Paths are under `src/lib/editor/agent/` (A) or `src/features/personalization/shared/personalization/` (P).

| Row | Control | Handler | Service / provider | State | Preview | Export artefact |
|---|---|---|---|---|---|---|
| TRN-001 language detection | Smart Speech > Detect language, and before every Translate | A/smartSpeechModal.js `act === 'detect'` / translate | A/speechLocale.js `detectSourceLanguage` (browser detector when ready, else local words and script) | `d.language`, `ui.detected` | "Detected Spanish (by a local check of the words)" and the Language box | none (it picks the source) |
| TRN-018 translation memory | Translate (repeat), Save my wording to memory | smartSpeechModal.js translate / `remember` | A/translationMemory.js, A/speechTranslate.js `translateLine` | localStorage `remix.smartSpeech.tm.v1` | note "Used a saved translation from memory" | the remembered line is the one spoken |
| TRN-019 glossary | Translate > Glossary box | smartSpeechModal.js `data-k="glossary"` | translationMemory.js `applyGlossaryPlan` (term protected, wording put in after) | localStorage `remix.smartSpeech.glossary.v1` | "Glossary used: ..." and the text box | "presupuesto gratuito" in the line, the captions and the audio |
| TRN-029..031 dates and currency | tick box "Write dates and prices the local way" | smartSpeechModal.js translate | A/speechLocale.js `localizeFormats` (digits checked) | text box | "14 de marzo de 2026", "49,99 US$" | same words in the spoken line and the captions of the MP4 |
| TRN-033 manual correction | edit the text, Save my wording | smartSpeechModal.js `remember` | translationMemory.js `memoryStore(edited)` | memory entry `edited:true` | "Used your saved wording" | the corrected wording is spoken |
| TRN-010, 034, 035 narration | Translate, Preview, Add to timeline | smartSpeechModal.js, P/guided/useSpokenLine.ts `add` | translateLine -> Piper `es_ES-carlfm-x_low` | voiceover track with timing | audio player in the window | aac track in the MP4, heard by Whisper |
| TRN-036 captions | Personalize step 4 > Captions | useSpokenLine.ts `speechCaptionCues` | P/localAI/speech/applySpeech.ts | `previewSettings.captions` | the Captions panel list | SRT/VTT/JSON/ASS and burned-in frames |
| TRN-037 MP4 | Approve > Render branded video | guided export | Remotion web renderer | download | frames | `translated-captioned.mp4` (ffprobe, Whisper, OCR) |
| VAR-002, 005 token validation | note under the Smart Speech text box | smartSpeechModal.js `varsHtml` | A/speechVars.js `checkTokens` with tokenSchema.js `canonicalTokenKey` (passed in by useSpokenLine.ts) | text | "Old spelling" / "Not a known detail" | an unknown token is replaced by the fallback line, never spoken |
| VAR-022 legacy migration | Update to current names | smartSpeechModal.js `migrate-tokens` | speechVars.js `migrateLegacyTokens` | `d.text`, `d.fallback` | text box | canonical `{{firstName}}` |
| VAR-004 autocomplete | type `{{fir` | smartSpeechModal.js input handler | speechScript.js `tokenSuggestions` | `ui` suggestions | "First Name {{firstName}}" | none |
| CAP-025..027, 029 files | Captions > Download .srt / .vtt / timing .json / .ass | P/guided/CaptionsPanel.tsx | P/preview/captions.ts `cuesToSrt/Vtt`, P/captions/captionExport.ts `captionsToJson`, captionAss.ts | `previewSettings.captions` | the lines list | the four downloaded files |
| CAP-023, 024 editing | line start / end / text boxes | CaptionsPanel.tsx `CaptionLineEditor` | captionExport.ts `editCueTime/editCueText` | `captions.cues` | list and the player | edited times in the files and the video |
| CAP-028 burned in | Approve > Render | guided export | preview/captions.ts drawn by the renderer | composition | player | words in exported frames (OCR) |

## What is NOT verified in a browser (honest list)
- **Browser Translator / Language Detector APIs**: present in Chromium 158 but their language packs are not reachable here (see BLOCKERS), so the local detector and OPUS-MT ran.
- **ar, zh, ja**: no new run. RTL is checked only as the text box `dir="rtl"` after an Arabic line was detected; Arabic or CJK captions burned into a video, CJK font coverage and language-specific wrapping were not rendered.
- **Caption styles** (font, size, colours, background, outline, shadow, position, safe zones, templates, animation): they live in the Caption Studio window; this run used the default look and did not open the Studio.
- **Per-recipient language, multiple output languages per video, scene/headline/offer/CTA/on-screen-text translation, retry, low-memory alternatives**: not built or not driven.
- **Per-recipient pronunciation dictionary, name and business-name previews, resolved on-screen preview, automatic regeneration**: the dictionary layers exist (recipient, business) and are unit-tested; not driven here.
- **Caption words come from the recogniser** when timing is "transcribed": the caption read "49,99 US" (the dollar sign is lost) and "AcmeDental" and "com" were separate lines. "Align to script" (339 MB for Spanish) would use the exact script words.
- **Caption translation (es to en) and bilingual files: FAILED to run, not verified.** In both runs the panel's Translate button was clicked and after 12 to 15 minutes there was no result and no download notice (`j7-caption-translate-timeout.png`, `capTranslateError` in `results.json`). I did not find the cause (the panel uses its own on-device path, `translateOnDevice` then `useLocalAI`, not the Smart Speech translator). The bilingual .srt/.vtt buttons and `bilingualCues` are unit-tested only.
- The studio's sample preview has no video, so frames show the studio's placeholder text behind the captions.
- Fluency of Spanish read by the author, not a native speaker.
