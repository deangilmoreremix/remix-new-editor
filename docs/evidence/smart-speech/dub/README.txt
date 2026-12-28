Free local dubbing (audio replacement): real-run evidence
=========================================================
Run: real Chromium (Playwright), the pipeline modules from src/features/personalization/shared/personalization/localAI/dubbing/ driven by
scripts/dub-live/run-dub.cjs against the dev server. Real models, no mocks: Whisper base_timestamped (speech), OPUS-MT en-es and en-fr
(translation, WASM), Piper es_ES-davefx-medium and fr_FR-siwis-medium (voices), mediabunny (MP4 write, AAC via @mediabunny/aac-encoder WASM).
Network hosts seen: cdn.jsdelivr.net, huggingface.co, us.aws.cdn.hf.co (model downloads only). No paid host. The harness answered the download questions
with yes (the real panel shows sizes and a tick box first; see the panel unit tests).

Input: source-en.mp4 (built by scripts/dub-live/build-test-video.sh): three real English sentences (Piper en_US-lessac-medium) at 1.0-4.32 s, 5.72-9.16 s,
10.56-12.24 s over a continuous three-note music bed; H.264 + AAC, stereo, 14.2 s. Not committed (5.6 MB); rebuild with the script.

Results (one run, targets es and fr):
 - dub-es.mp4 / dub-fr.mp4: ffprobe = h264 High 1280x720 + aac LC 44.1 kHz stereo (dub-es.ffprobe.json, dub-fr.ffprobe.json). Only dub-es.mp4 is committed.
 - video-stream-md5.txt: the video stream of both dubs is byte-identical to the source's (ffmpeg -c copy md5), so the fast path copied the picture, no re-encode.
   Writing each MP4 took 1.0 to 1.5 s in the browser.
 - whisper-output-audio.json: Whisper small transcribed the audio extracted from the exported MP4s. Spanish: "Bienvenidos a Acmedental, estamos encantados de verte hoy.
   Nuestro equipo amigable ofrece chequeos gratuitos para nuevos pacientes este mes. Llamanos ahora para reservar tu cita." French is intelligible but line 2 contains a
   word Whisper heard as "chez QPS" (the voice or the translation garbled "checkups"), and "now" was dropped from line 3 by the translator. Read every line before use.
 - timing-drift-measured.json: speech windows measured from the real audio files (energy, independent of the pipeline). Dub onset minus source onset, per line:
   es 0.00 / +0.03 / +0.01 s, fr +0.05 / +0.01 / 0.00 s. Dub end minus source end: es -0.01 / +0.65 / +0.42 s, fr +0.28 / +0.52 / -0.06 s: Spanish and French
   take longer than the English, the pipeline sped them up (up to 1.25x), then used the quiet gap after the line, and reports the rest as overflow. Nothing is cut.
 - run.json: segments with their windows, the placed dub times, speed, status per line, mix report (how much of the timeline was lowered), captions.
 - dub-*.srt / dub-*.vtt: translated captions, one cue per dubbed line.
Honest limits: no source separation. Inside each speech window the original sound, music included, is muted (about 70% of this 14 s clip was lowered because the
narration fills most of it); outside the windows the original is unchanged. Not lip sync. Stock voices, no cloning. Not yet driven through the full app UI in a
browser (see SMART_SPEECH_BLOCKERS.md); the panel is covered by jsdom tests.
