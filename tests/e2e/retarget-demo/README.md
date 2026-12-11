# Retarget demo recording

Records the Retarget feature on **production** (smartvid.app) as five scenes, one clip per scene plus one full cut:

| Clip | What it shows |
|---|---|
| `01-attach` | Publish a real video with Retarget on, then map its sections to interests. |
| `02-alert-level` | Notifications > Preferences: set the High-interest threshold (60 -> 20). |
| `03-viewer` | A signed-out viewer opens the public link and watches the whole video. |
| `04-stats` | Analytics Overview and Engagement, then the Retarget tab ("Pricing explained"). |
| `05-alert-audience` | The "High-interest viewers" alert, then the Audience tab (segments and interests). |

Output: `<workdir>/out/clips/<scene>.mp4` and `<workdir>/out/retarget-demo-full.mp4` (1080p H.264).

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
2. `node tests/e2e/retarget-demo/record.mjs` records the scenes and encodes the clips (takes about 6 minutes).
3. `node tests/e2e/retarget-demo/cleanup.mjs` **restores the alert threshold**, then deletes the test project (this
   also unpublishes it, so the public link stops working). Then delete `<workdir>/state.json`.

If a run stops early, always run `cleanup.mjs`: the alert threshold is an **account-wide** setting and stays at the
demo value until it is restored. `cleanup.mjs` exits with code 3 and deletes nothing if it cannot confirm the
threshold is back.

`encode.mjs` re-encodes the raw recordings (`<workdir>/out/raw`) without touching production.

## Settings (environment variables)

| Variable | Default | What it does |
|---|---|---|
| `RETARGET_DEMO_VIDEO` | `public/media/promptfeed/videos/2783_premium-photorealistic-fashion-commercial-and-behind-the-sce.mp4` | Video to publish. Use your own real footage here. |
| `RETARGET_DEMO_TITLE` | `Fashion Commercial Demo` | Title it is published under (`cleanup.mjs` finds it by this). |
| `RETARGET_DEMO_SECTIONS` | 4 sections on the default video's cuts | JSON list of `{at, title, type, label}`; `type` is `product`, `service`, `offer`, `topic`, `pricing` or `cta`. |
| `RETARGET_DEMO_ALERT_THRESHOLD` | `20` | High-interest threshold set before the viewing (the account default is 60). |
| `RETARGET_DEMO_DIR` | `$TMPDIR/retarget-demo` | Work directory (outside the repo). |
| `PLAYWRIGHT_MODULE` | the repo's `playwright` | Path to another Playwright install, for machines where the repo's version needs browser builds that are not installed (e.g. `$(npm root -g)/playwright`). |

The default clip is a photoreal commercial, but it is **AI-generated**, not camera footage, and the repo has no
licence note for it. The owner confirmed on 2026-12-02 that publishing it is fine. For camera footage instead, point
`RETARGET_DEMO_VIDEO` at your own file and set `RETARGET_DEMO_SECTIONS` to match its cuts.

## Notes
- Nothing paid is generated and no email is sent. The scripts refuse to run if "Email alerts" is on, and never
  click "Create follow-up" (it can spend credits).
- The viewer plays the whole clip and then stays on the page: the tracker only sends the last watch time and the
  `complete` event on its ~15s flush, so leaving sooner shows 0% completion.
- Sections are mapped to interests before the viewing, otherwise the Retarget tab has nothing to show. With a
  single viewing session only a `pricing` section produces a recommended follow-up ("Pricing explained"); other
  types need 2+ sessions or a score of 60+ (`src/lib/editor/projectLibrary/retarget/recommendations.js`).
- One fully watched mapped section scores 20, so a threshold of 20 lets a single real viewing raise a real
  "High-interest viewers" alert (the default 60 would need rewatches, returns or clicks). With ties the alert names
  the first interest alphabetically, not necessarily the pricing section.
- Once a video has alerts, the card's main button changes from "Analytics" to "Retarget", so the scripts match it
  by class (`button.prj-primary`) and only visible elements.
- Deleting the project does not purge its viewing-session rows or its notifications (the "Delete all analytics"
  button is not reachable in this panel), so the QA account keeps some unread alerts after each run.
- Each clip starts at the first lit frame (`encode.mjs` skips the blank and dark page-load seconds). The brief
  black stretch near the end of `03-viewer` is part of the default video.

## The "before Retarget" recordings (`record-before.mjs`)

Three more clips show how a video gets to the point where Retarget applies. They end where Retarget turns on, so no
viewing sessions are created and the alert threshold is never touched.

| Clip | What it shows |
|---|---|
| `01-editor-scenes` | Timeline Editor: new project, add a video, drop it on V1, the "needs at least two scenes" note, Blade (B) twice, publish, map the three scenes. |
| `02-library-retarget` | Library: open a finished video and press Retarget, then type its sections by time. |
| `03-video-page` | Video Pages: the designs open first, then "Choose a video" and upload, pick "Editable landing page", save, publish, then "Turn on Retarget" for the page's video. |

Run order: `signin.mjs`, then `record-before.mjs`, then `cleanup-before.mjs`, then delete `<workdir>/state.json`.
Output goes to `<workdir>/before-out/clips` and `before-out/before-full.mp4`.

- `cleanup-before.mjs` deletes the Video Page(s), then every test project (`cleanup.mjs` is run once per title in
  `BEFORE` in `config.mjs`). Uploaded files stay in storage; the app cannot delete them.
- `RETARGET_BEFORE_ONLY=03` records just that scene and keeps the other scenes' recordings (a retake). Delete
  `before-out/raw/<scene>` first.
- **Retarget a Library video only once.** Pressing Retarget again on the same video failed in testing (the project
  card never appears), and the earlier attempt leaves a published-video row behind. Each take therefore needs a
  different `RETARGET_BEFORE_LIBRARY_URL` / `RETARGET_BEFORE_LIBRARY_PROMPT` / `RETARGET_BEFORE_LIBRARY_SECTIONS`.
- The Library scene adds one item to the browser's `video_history`, pointing at a video hosted on the site. The QA
  account has no generation key, so it is a **stand-in for a studio result**; the clip's caption says so.
- The scenes run in the order Library, editor, page, because the Library step has to run while nothing else is
  published; its test project is removed before the next scene starts.
- `glide` (in `lib.mjs`) refuses controls that can spend credits or send something: "Create follow-up", "Make a video
  for me", "Pick a template video", "Generate", "Fill gap", "Write the page with AI", and anything labelled send or
  submit. The lead form is never touched.
- Before publishing a clip, black out the account header (the QA email shows top right), for example
  `drawbox=x=1560:y=0:w=360:h=60:color=black:t=fill` at 1920x1080, then check frames for private text.

## Voiceover (ElevenLabs)

The nine Retarget videos in `public/landing-videos/` (plus the complete journey) carry a spoken voiceover on top of the
burned-in captions. The text of each segment is in `voiceover/narration.json`.

- Voice: "Hani Pro" (`KhXm3t0AcUyHJfQaP72B`), model `eleven_v4`, one take per segment (about 3,100 credits for all eight, including one retake).
- Timing: each take is cut into sentence pieces at the words named in `voiceover/align.py` (`SPEC`), and every piece is placed where its
  caption appears on screen (times in seconds on the clip, read from the finished clips). Pieces never overlap, and the last piece is sped up
  (at most 15%) if it would run past the end of the clip. `voiceover/words.json` holds the word timings ElevenLabs returned for each take.
- Mixing: `voiceover/mix.py` builds one ffmpeg command per clip: the pieces are delayed to their place, mixed, loudness-normalised
  (about -16 LUFS) and encoded as mono AAC 64 kbps; the video stream is copied, not re-encoded.
  Run it from `voiceover/` with `VO_TAKES=<folder of <segment>.mp3>` and `VO_CLIPS=<folder of clips>`, and use silent clips as input.
- `retarget-full.mp4` is the five Retarget clips joined; `retarget-journey.mp4` is the three "before" clips followed by those five
  (`ffmpeg -f concat -safe 0 -i list.txt -c copy`).
- If the on-screen steps change, re-record the clip, read the new caption times, update `SPEC`, and mix again. A changed sentence needs a new
  take (the earlier silent clips are in git history before the commit that added the voiceover).
