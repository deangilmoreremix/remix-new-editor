# Audio stretch and noise reduction: evidence

Branch `worktree-agent-a4fbad385f5050238`. Nothing here is mocked: the library proof uses a real Piper voice line and ffmpeg/Whisper measurements, and the app proof is a real Chromium run of the Timeline Editor that exports an MP4 through the app.

## What was built
- Pitch-preserving stretch with `soundtouchjs@0.3.0` (LGPL-2.1, lazy chunk `vendor-soundtouch`, 19.8 KB). It is the "stretch" step of the fit chain (silence trim, speed-up, stretch, extend scene, flag). Default max 1.25x, set in the Fit panel; `planSpeechFit` itself defaults to 1 (off) so the batch path is unchanged. The stretched WAV is what is added to the timeline, so preview and export play the same file.
- Noise reduction with `@jitsi/rnnoise-wasm@0.2.1` (RNNoise, lazy chunk `vendor-rnnoise`, 1.9 MB with inlined wasm). Option "Reduce background noise" in human-narration mode, plus a button in the Audio panel for voiceover tracks.
- LGPL / licence notices: `public/licenses/third-party-audio.txt`, `THIRD_PARTY_NOTICES.md`, links in the modal and the Audio panel credits line.

## Files
- `lib-proof.json`, `lib-samples.json`, `lib-whisper.json`, `lib-*.wav`: library proof (script `scripts/speech-live/audio-stretch-rnnoise/lib-proof.mjs`). Note: the script was edited after these files were written (fixed noise seed, writes `lib-*` names directly) and checked into a scratch dir; these files were not regenerated.
- `chunks.txt`: mini Vite build with the same manualChunks rule; the entry bundle holds neither library.
- `real-app/i1-*`: Timeline Editor export that used stretch. `real-app/i2-*`: human-narration, control vs denoised.
- Specs: `tests/e2e/smart-speech-extra-I-stretch-denoise.spec.js`.

## Numbers
Stretch (real Piper line, 5.747 s):
- 1.25x: duration ratio 0.8000 (expected 0.8). Median F0 201.7 -> 202.5 Hz (+0.07 semitones). Naive resampling at 1.25x gives 252.6 Hz (+3.9 semitones), shown for comparison.
- 1.1x: ratio 0.9091, 0 semitones.
- Whisper-small: clean 1.0, stretched 1.0.

Stretch in the real app (I1: Timeline Editor, Piper, manual speed 1.00x so only the stretch can fit, 5.5 s room, 117-character line):
- Fit chip "Stretched 1.24x (pitch kept)". Spoken span 6.46 s -> 5.22 s (ratio 0.808, expected 0.806). Median F0 +0.2 semitones.
- Export h264 1920x1080 + aac, 5.504 s (ffprobe), RMS -22.4 dB, peak -3.2 dB. Whisper similarity 1.0. No paid hosts.

Noise reduction (library, pink noise at about 9 dB SNR plus 50 Hz hum, 8.24 s):
- Noise-only RMS -30.7 dB -> about -113 dB. Speech level change -0.8 dB. Signal-to-error on the words 8.5 -> 13.4 dB. Processing 0.47 s (real-time factor 0.057). Whisper: noisy 1.0, denoised 0.99.

Noise reduction in the real app (I2: human-narration mode, same noisy recording, two exports):
- Noise floor (ffmpeg astats, noise-only parts) -30.73 dB control vs -105.6 dB denoised (drop 74.9 dB). Speech RMS -21.63 -> -22.39 dB. Both exports 12.50 s. Whisper: control 1.0, denoised 0.99.

## Caveats
- The large noise drop is dominated by RNNoise's gate (it mutes frames it judges to be noise); it is a floor measurement, not a measure of speech quality. The speech-only signal-to-error figures (8.5 -> 13.4 dB) are the better quality indicator.
- Whisper heard "Acne" for "Acme" in the denoised line (similarity 0.99); every other word matched.
- The first I1 attempts: one run stalled about 9 minutes in render (cause unknown, killed); the next run rendered in 8 s. One run passed the export but failed my own span measurement (a bad silencedetect-based measure, replaced by a 20 ms window measure). The spec was fixed after those runs and the final runs pass.
- The Audio panel button and "Undo" are covered by jsdom tests only, not clicked in a real browser. Original video sound is not cleaned.
- Full `npm run build` was not run on this shared machine; only the mini chunk build.
- RNNoise's BSD COPYING text could not be fetched (github.com blocked); the notice names the holders and points upstream.
