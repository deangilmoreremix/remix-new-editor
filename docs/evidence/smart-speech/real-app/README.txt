Smart Speech through the REAL app (tests/e2e/smart-speech-app.spec.js, config playwright.smart-speech.config.js).
Chromium opens the app page, clicks the studio's Personalize button, walks the guided modal to step 3, opens Smart Speech from the
script tool, picks the Piper voice, generates "Hi Sarah, welcome to Acme Dental. Schedule your appointment today.", adds it to the
audio mix, sets 1:1 / 24 fps / 12 s, approves, confirms the rights box, reads the app's pre-render check and chooses Render anyway,
then saves the file the app's own download produced.
Result (1 passed, 1.2 min with models cached):
  ffprobe.json   h264 1080x1080 + aac, mp4, 12.01 s
  volumedetect   mean -25.8 dB, max -4.1 dB (not silent, not clipped)
  whisper.json   whisper-small heard "Hi Sarah, welcome to Acme Dental, schedule your appointment today." similarity 1
  network-hosts  only the app, jsdelivr, huggingface (+ its CDN), Google Fonts, a static image on cdn.muapi.ai, remotion.pro usage ping;
                 no inference endpoint (api.openai, minimax, elevenlabs, api.muapi, /api/agent-audio) was requested.
Limits: the studio's own sample video was used (no upload); the pre-render check warned that two sample layers have no picture
(chosen: Render anyway); the timeline-editor path is not covered by this spec.
