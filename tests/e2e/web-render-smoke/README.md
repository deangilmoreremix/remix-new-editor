# Web-render smoke test

Renders the personalization modal's real browser export (`exportPersonalizedVideo`, `@remotion/web-renderer`) in
headless Chromium and checks the file with ffprobe/ffmpeg (h264, dimensions, frames, audio, not black) plus the
absence of the Remotion `licenseKey` / `objectFit` console warnings.

    node tests/e2e/web-render-smoke/run.cjs

Needs `ffmpeg`/`ffprobe`, Chromium (`CHROMIUM_PATH`, default `/opt/pw-browsers/chromium`) and `playwright-core`.
Run it manually before touching export code; it is not part of the Netlify build. Other studios (Motion Director,
Recorder, Video Agent Studio, Shotcraft, Motion Agent, timeline runner) use the same recipe: a harness page that
imports the studio's export function, `optimizeDeps.entries` set to that page, and ffprobe on the returned blob.
