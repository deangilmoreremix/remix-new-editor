Narration level, loudness normalization, ducking and final-mix limiter: real measurements (2026-12-13)

How this was produced
- Real app code in headless Chromium (no WebGPU): webExport.exportPersonalizedVideo renders the MP4 (harness/mp4.html, run.cjs, runall.sh).
  The narration is real Supertonic output (voice F1, English; two clips joined with a 1.5 s pause, 10.6 s) made earlier by runSupertonicTask.
  It was not regenerated for these renders (memory in this sandbox); the same file is used for every render below.
- The "Normalize to -16 LUFS" gain is what the panel button computes: measureTrackLoudness (browser decode, BS.1770) -> planNormalize.
  normalize.json: measured -21.23 LUFS / -6.84 dBTP, so +5.23 dB.
- The MP4s were then measured with ffmpeg (ebur128=peak=true, volumedetect, astats), harness/analyze.py. audio/*.m4a are the audio streams copied out of the MP4s.
- Music: a synthetic 4-note chord (220/277/330/440 Hz, 12 s, -16 dBFS peak at volume 0.5), made with ffmpeg. Video: src8.mp4 looped to 12 s.

Results (measurements.json)
render            what                                              integrated   true peak   mean volume
narrBefore        narration alone, level 0 dB                       -21.3 LUFS   -6.9 dBTP   -26.2 dB
narrAfter         narration alone, +5.23 dB (Normalize)             -16.2 LUFS   -1.7 dBTP   -21.0 dB
before            narration + music, no gain, no ducking            -20.3 LUFS   -6.5 dBTP   -22.8 dB
afterNoDuck       narration + music, +5.23 dB                       -17.0 LUFS   -1.7 dBTP   -19.7 dB
after             narration + music, +5.23 dB, ducking on           -17.6 LUFS   -2.1 dBTP   -20.4 dB
hot               narration +11.23 dB + music at 0.9 (would clip)   -12.4 LUFS   -1.4 dBTP   -15.0 dB
The mixes read lower than the narration alone because the music fills the pauses that the loudness gate would otherwise drop.

Ducking (ducking-music-bands.txt): the same music rendered alone and with the app's ducking windows from the measured speech.
Music level -25.5 dB plain -> -36.0 dB during speech (-10.5 dB = depth 0.7), back to -25.5 dB in the 2.5 s pause, down again for the second sentence, restored after.

Limiter: in "hot" the unlimited sum is +4.23 dBFS (independent check: ffmpeg amix of the same inputs = +4.234 dB; the app's own measurement +4.24 dB).
The export lowered 70 frames by up to 5.74 dB; the MP4 peaks at -1.38 dBFS (true peak -1.4 dBTP) and has 0 samples at full scale.
Frame-level gain (30 fps) means the limiter acts in short dips, not sample by sample.
