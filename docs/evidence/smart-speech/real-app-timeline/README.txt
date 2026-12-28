Smart Speech through the real Timeline Editor (CineGen, route /?dev#/timeline)
Spec: tests/e2e/smart-speech-timeline.spec.js (helpers: tests/e2e/smart-speech-helpers.js)

Flow driven in Chromium: New Project -> EDIT tab -> upload a 12 s 1280x720 silent video ->
drag it from the media pool onto the V1 lane -> lane Smart Speech button -> Piper ->
line "Hi Sarah, welcome to Acme Dental. Schedule your appointment today." -> Preview -> Add ->
EXPORT tab -> Draft preset (720p) -> Render -> Open Export -> download.

Result (run tl34, 1 passed, 2.3 min):
- tl-ffprobe.json: h264 1280x720 + aac, duration 12.50 s (the uploaded video is in the export)
- audio mean -25.6 dB, max -4.5 dB (not silent, not clipped)
- tl-whisper.json: Whisper-small heard "Hi Sarah, welcome to Acme Dental, schedule your appointment today."
- tl-network-hosts.json: only 127.0.0.1, cdn.jsdelivr.net, fonts.*, huggingface.co (model files), www.remotion.pro. No paid inference host.

Limits, stated plainly:
- Draft 720p preset and a warm dev server (a cold Vite server reloads the page on the first onnxruntime-web import).
- Earlier runs on the default 1080p/30 fps preset sat at "Rendering 0%" for 20 minutes. The cause was not isolated and the default preset was not retested after warming.
- The Supabase placeholder does not exist here, so the upload fell back to a blob.
