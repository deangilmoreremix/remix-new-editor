# Retarget demo recording

Records one continuous 1080p walkthrough on **production** (smartvid.app): publish a video with Retarget
on, a signed-out viewer watches it, then Analytics and the Retarget tab show the view.

These are standalone Node scripts, not Playwright specs (they are not picked up by `playwright.config.ts`).
They need the `playwright` package with its Chromium build, plus `ffmpeg` on the PATH.

Use only the QA test account (see "Testing Signed In on Production" in `AGENT_GUIDE.md`). Never use the owner's
account. The session file holds a live login: the scripts keep it in a work directory **outside the repo**
(default `$TMPDIR/retarget-demo`, or pass a path / set `RETARGET_DEMO_DIR`). Never commit it.

1. `node tests/e2e/retarget-demo/signin.mjs` requests an emailed code for `QA_TEST_EMAIL`, then waits.
   Read the code from the QA address's inbox (search `to:<QA_TEST_EMAIL> newer_than:1h`, subject
   "NNNNNN is your verification code") and write it to `<workdir>/code.txt`. The script saves `<workdir>/state.json`.
2. `node tests/e2e/retarget-demo/record.mjs` records the three scenes and writes `<workdir>/out/retarget-demo.mp4`.
3. `node tests/e2e/retarget-demo/cleanup.mjs` deletes the test project (this also unpublishes it, so the public
   link stops working). Then delete `<workdir>/state.json`.

Notes
- The test clip is generated locally with ffmpeg. Nothing paid is generated and no email is sent. Do not click
  "Create follow-up": it can spend credits.
- The viewer stays on the page after the clip ends on purpose: the tracker only sends the last watch time and
  the `complete` event on its ~15s flush, so leaving sooner shows 0% completion.
- Sections are mapped to interests before the viewing; otherwise the Retarget tab has nothing to recommend.
- Deleting the project does not purge the viewing-session rows (the "Delete all analytics" button is not
  reachable in this panel).
- The stitch step trims fixed page-load lead-ins (5.2s / 3.0s / 5.7s). Adjust them in `record.mjs` if load
  times change.
