# Translation, captions and per-recipient language: real-browser evidence (agent c2-gcap)

Every run drives the real UI in Chromium (Playwright, one browser at a time via run-locked.mjs) and checks the exported MP4 (ffprobe, frames, Tesseract OCR, Whisper).

## Root cause of "Translate captions returned no result in 12-15 minutes"
`intelligence/localAvailability.ts translateOnDevice()` only treated the browser Translator state `unavailable` as a no-go. On this machine the state is `downloadable` (see ../translation/chrome-builtin-probe.json). `Translator.create()` for a downloadable pair waits for a download that never starts without a user gesture, and the old control awaited it with no timeout, no progress and no error, so it hung forever. The fallback (M2M100, 480 MB) was reached only through a separate consent UI that never showed progress.

Fix: `translateOnDevice` now uses only `available` pairs and wraps each browser call in a timeout. The control (`CaptionTranslateControls`) now runs line by line through `translateLine` (OPUS-MT pair models first, M2M100 disabled when an OPUS pair exists) with `captions/captionTranslateRun.ts`: a stall watchdog (120 s), a consent card before any download, live progress ("Translating caption 1 of 4"), Cancel, a visible failure state and a Try again button. A failed or cancelled run changes nothing.

## caption-translation/ (smart-speech-extra-M-caption-translation.spec.js)
- States seen by the person (results.json `states`): not downloaded (asks, about 120 MB), failed (download blocked: "Translation failed: Failed to fetch", button reads TRY AGAIN, captions unchanged), running, cancelled ("Nothing was changed"), complete. Screenshots state-1..3, translate-*-done.png.
- Translate en to es / ar / zh with OPUS-MT, 90 s each on this CPU-only machine (4 captions), names kept (Sarah, Acme Dental).
- bilingual-en-es.mp4: h264 + aac, 1080x1080, 12.01 s; OCR reads "HI SARAH WELCOME TO ACME DENTAL" and "Hola Sarah Bienvenido a Acme Dental". Sidecars srt, vtt, ass (including the bilingual .ass).
- captions-ar.mp4: Arabic right to left, joined letters (captions-ar-frame-*.png); Tesseract read 34-47 Arabic letters per frame (Tesseract is weak on Arabic, the frame check is the main evidence). bilingual-en-ar.mp4: Arabic under the English.
- captions-zh.mp4: English with the Chinese line below (captions-zh-frame-1.png); Tesseract chi_sim read 2-6 CJK characters per frame.
- Note: the Chinese line 4 stayed "com to book your visit" because the translation of a line with a URL fragment was rejected as damaging a protected value and kept as written (the control reports "1 line was left as written").

## recipient-language/ (smart-speech-extra-N-recipient-language.spec.js)
CSV with a Language column (Sarah en, Carlos es, Layla ar, Dan es with an empty Offer), Translate ticked, "SmartBrace" kept as written.
- 3 MP4s made in 67.8 s, the 4th (Pine Dental, Missing offer) made none and was listed "4 recipients, 3 ready" before the run.
- manifest.json: es voice es_ES-davefx-medium, ar voice ar_JO-kareem-low, translation engine opus-mt, 3 on-screen texts translated each, names and SmartBrace kept, no {{token}} left.
- Whisper on the audio: en 0.94, es 0.99, ar 0.64 (threshold 0.6 unchanged). For Arabic the Arabic words are compared: the Arabic voice reads the protected Latin names as Arabic sounds, so the full-line score was 0.54 (reported, not used as the gate).
- OCR of frames: Spanish headline/captions (Bienvenido a Noor Dental, HOLA CARLOS ESTE VIDEO ES PARA NOOR), Arabic captions and headline.

## Not done / blocked
- M2M100 (480 MB) was not downloaded on purpose (ask-first); the app asks before any large download. Chinese was translated by the small OPUS-MT pair.
- Browser Translator / Language Detector: language packs are not downloadable here (state "downloadable" only), so those rows stay as they were.
- Caption Studio style rows (font, size, colour, background, outline, shadow, position, safe zones, templates, animation, language-specific wrapping) were not driven: the Studio needs an uploaded video and could not be scheduled in the shared-browser queue. Embedded subtitle tracks, Scene-level translation, M2M100 and Memory warnings stay NOT STARTED.
- Run notes: Chromium repeatedly hit the 14 GB cgroup limit shared with other agents ("PAGE CRASHED"); runs were retried with a headroom wait (the wrapper is not committed).
