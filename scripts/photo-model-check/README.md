# Photo classifier: real-model run

Runs the app's own `LocalImageClassifier` + `transformersImageLoader` (unmodified) in headless Chromium against labelled photos, and writes
`docs/personalization/evidence/photo-model-real-run.json`. It downloads the CLIP model (about 90-156 MB) from Hugging Face on first run.

```bash
node scripts/photo-model-check/build.mjs
PHOTO_DIR=/path/to/photos PW_CHROMIUM=/opt/pw-browsers/chromium node scripts/photo-model-check/run.mjs
```

`PHOTO_DIR` holds `<id>.jpg` files named as in the `labelled` list in `run.mjs` (Pexels photo ids plus two synthetic images, `synthetic_logo.jpg` and
`synthetic_button.jpg`). The expected kinds were judged by eye. This is a small sanity check of the real model path, not an accuracy benchmark.
Set `HTTPS_PROXY` if the browser must go through a proxy. `out/` is build output and is not committed.
