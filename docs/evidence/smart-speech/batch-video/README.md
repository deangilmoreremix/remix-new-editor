# Batch personalized MP4 videos: real-run evidence

All runs: real Chromium (headless shell) driving the real Personalization Modal batch panel (step 3, Batch > "Batch personalized MP4 videos"),
free local Piper voice (en_US-lessac-medium), H.264 + AAC through the real export path, 540x540 output, one render at a time.
Machine: shared 4-core, 16 GB sandbox with several other agents running, so timings are pessimistic. Recipients are synthetic (example.test).

- `A-10-recipients/`: 10 distinct recipients, all made, downloaded individually and as a ZIP. `verify.json` = ffprobe, extracted audio level, Whisper-small transcript,
  OCR of 3 frames per video, isolation scan. `postcheck.json` = fuzzy name/business match and "closest script is its own" test. 3 sample frames.
  Result: 10 h264 + aac, all audible, 10 distinct files; Whisper heard the first name in 9/10 and the business in 10/10 (fuzzy); every transcript was closest to its own
  script (10/10); on-screen business name and first name found by OCR in 10/10; no other recipient's name, business, offer or CTA appears in any transcript or frame (0 leaks).
  Offer text is not on screen (the default design has no offer layer); CTA was read by OCR in 5/10.
- `B-interrupt-resume/`: 6 recipients, page and browser closed after 3 finished (4th running); new browser, same profile: banner "3 of 6 finished and kept",
  3 finished MP4s downloadable before resuming and byte-identical to the final ones; Resume made only the other 3 ("3 made now"); the second browser session did not fetch the voice again.
- `C-benchmark-100/`: 100 recipients. 100 of 100 done, 0 failed, wall 1119 s (18.6 min) including two browser out-of-memory kills that were resumed from the checkpoints.
  Per video (manifest `ms`): mean 10.7 s, median 10.3 s (speech 3.7 s, render 6.9 s, check 0.1 s); first video 28 s (model download and warm-up). Speech cache 0/100 hits (by design; recipient is in the key),
  100 distinct speech keys. Peak browser-tree memory sampled at about 7.3 GB (starts about 1.3 GB, grows). ZIP of 102 files (100 MP4 + manifest.json + manifest.csv) 23.8 MB passes `unzip -t`;
  all 100 MP4s probed (h264 + aac, 5.5 to 8.3 s, mean volume above -24 dB), every sha256 matches the manifest. `probe-all.json` has the details.
  Whisper/OCR were run on the 10-video set only, not on all 100.
  ESTIMATE (not measured): at this rate 1000 videos would take roughly 3 hours on a comparable machine, if memory allows.
- `network-hosts.json` in each folder: hosts contacted. No paid speech host was contacted (`paid` is empty). `www.remotion.pro` is a usage ping from the bundled player that the sandbox proxy blocks; it is not speech.
