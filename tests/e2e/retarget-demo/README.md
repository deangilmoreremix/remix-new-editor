# Retarget demo recording

Records one continuous 1080p walkthrough on **production** (smartvid.app): publish a real video with Retarget
on, a signed-out viewer watches it to the end, then Analytics and the Retarget tab show the view.

These are standalone Node scripts, not Playwright specs (they are not picked up by `playwright.config.ts`).
They need the `playwright` package with its Chromium build, plus `ffmpeg` and `ffprobe` on the PATH.
Shared settings live in `config.mjs`.

Use only the QA test account (see "Testing Signed In on Production" in `AGENT_GUIDE.md`). Never use the owner's
account. The session file holds a live login: the scripts keep it in a work directory **outside the repo**
(default `$TMPDIR/retarget-demo`, or pass a path / set `RETARGET_DEMO_DIR`). Never commit it.

1. `node tests/e2e/retarget-demo/signin.mjs` requests an emailed code for `QA_TEST_EMAIL`, then waits.
   Read the code from the QA address's inbox (search `to:<QA_TEST_EMAIL> newer_than:1h`, subject
   "NNNNNN is your verification code"; check the message is addressed to the QA address and was sent when you
   requested it) and write it to `<workdir>/code.txt`. The script saves `<workdir>/state.json`.
2. `node tests/e2e/retarget-demo/record.mjs` records the three scenes and writes `<workdir>/out/retarget-demo.mp4`.
3. `node tests/e2e/retarget-demo/cleanup.mjs` deletes the test project (this also unpublishes it, so the public
   link stops working). Then delete `<workdir>/state.json`.

## Settings (environment variables)

| Variable | Default | What it does |
|---|---|---|
| `RETARGET_DEMO_VIDEO` | `public/media/promptfeed/videos/2783_premium-photorealistic-fashion-commercial-and-behind-the-sce.mp4` | Video to publish. Use your own real footage here. |
| `RETARGET_DEMO_TITLE` | `Fashion Commercial Demo` | Title it is published under (`cleanup.mjs` finds it by this). |
| `RETARGET_DEMO_SECTIONS` | 4 sections on the default video's cuts | JSON list of `{at, title, type, label}`; `type` is `product`, `service`, `offer`, `topic`, `pricing` or `cta`. |
| `RETARGET_DEMO_DIR` | `$TMPDIR/retarget-demo` | Work directory (outside the repo). |
| `PLAYWRIGHT_MODULE` | the repo's `playwright` | Path to another Playwright install, for machines where the repo's version needs browser builds that are not installed (e.g. `$(npm root -g)/playwright`). |

The default clip is a photoreal commercial, but it is **AI-generated**, not camera footage, and the repo has no
licence note for it. For truly real footage, point `RETARGET_DEMO_VIDEO` at your own file and set
`RETARGET_DEMO_SECTIONS` to match its cuts.

## Notes
- Nothing paid is generated and no email is sent. Do not click "Create follow-up": it can spend credits.
- The viewer plays the whole clip and then stays on the page: the tracker only sends the last watch time and the
  `complete` event on its ~15s flush, so leaving sooner shows 0% completion.
- Sections are mapped to interests before the viewing, otherwise the Retarget tab has nothing to show. With a
  single viewing session only a `pricing` section produces a recommended follow-up ("Pricing explained"); other
  types need 2+ sessions or a score of 60+ (`src/lib/editor/projectLibrary/retarget/recommendations.js`).
- Deleting the project does not purge its viewing-session rows (the "Delete all analytics" button is not
  reachable in this panel).
- The stitch step trims fixed page-load lead-ins (5.2s / 3.0s / 5.7s). Adjust them in `record.mjs` if load
  times change. The brief black stretch near the end of the viewing scene is part of the default video.
