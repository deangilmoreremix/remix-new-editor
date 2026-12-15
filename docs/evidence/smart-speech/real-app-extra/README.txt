Real-app runs (headless Chromium, real app page, no mocks, paid hosts [] in every run). Specs: tests/e2e/smart-speech-extra-*.spec.js,
config playwright.smart-speech.config.js. Machine: shared, memory-limited; the browser was OOM-killed several times by neighbours, so the
batch spec uses a persistent profile and the app's own Resume.

A-batch      A1 10 recipients -> 10 distinct h264/aac MP4 in 63 s, Whisper heard each name. A2 pause/resume/cancel/retry. A3 reload mid-batch, resume.
B-dub        es dub of a real MP4: Whisper-small heard Spanish (0.98), video stream copied byte-identical. analyze 181 s, dub 181 s.
C-qa         bad project (raw {{firstName}}, silent voiceover): hard fail, render blocked, export check flags silent audio. Good project: 12 passed.
D-persist    narration text/provider/timing/captions and the audio file survive reload. Two real bugs fixed (clip.tts not saved; narration blob not kept).
E-providers  piper+head in one window, multi alone, local alone. All four in one page OOM-killed twice (not shown).
F-loudness   meter -17.8 LUFS, Normalize promised -16.0, exported MP4 -16.1 LUFS / -2.1 dBTP (ffmpeg ebur128).
