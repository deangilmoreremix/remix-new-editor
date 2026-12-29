# Still-image source export check (fix 0ea2beab6, `buildPreviewInput.ts`)

Real Chromium (Playwright), real app on a local vite dev server from this worktree, `?dev` auth bypass, no source edited to bypass anything, no credentials. Every non-local request aborted; `/api/personalization/research-business` and `discover-assets` answered by the journey fixtures; the app's start-up `POST /functions/v1/muapi-proxy` was answered by a local fixture (1 attempt per run, nothing left the machine). No AI, MuAPI, Beam, Stripe or Supabase request reached the network. Driver: scratch only (built on `harness/journey/common.mjs`).

Flow: Brand DNA (`/brand-dna?dev&id=b1`, brand seeded in localStorage with a fixture picture `photo1.jpg` as the website screenshot, 16:9 image source) -> "Personalize" -> business name of 127 characters -> find assets (stub) -> Continue x2 -> headline/offer/CTA -> "Preview my video" (Step 4) -> approve -> "Render branded video", wait up to 400 s. The Photo Studio entry was not used: it needs a generated photo; it calls the same `openPersonalization` with `mediaType: 'image'`.

| Run | Code | Result |
|---|---|---|
| A | HEAD (0ea2beab6) | Render finished in about 19 s; file downloaded: MP4, h264 1920x1080, 30 fps, 150 frames, 5.000 s (aac track 5.013 s), 940,640 bytes |
| B | only `buildPreviewInput.ts` reverted to `0ea2beab6~1` | NO file after 400 s; no "finished video", no download, no on-screen alert (the page just returns to the export panel, `B-after-400s.png`). Page error recorded: `Input has an unsupported or unrecognizable format.` and console `[MediaPlayer] Failed to recognize format for .../__fx/photo1.jpg UnsupportedInputFormatError` (twice) |

The only difference between A and B was that file, so the fix is what makes the still-image export work in this setup.

## What the decoded frames show (A)

ffmpeg frames at 1.5 s and 3.5 s (`A-export-frame-*.png`, scaled to 800 px): the picture (fixture gradient with coloured circles) fills the whole frame as the background; the 127-character name is set bold white, wrapped to two lines, inside the frame (line 1 ends at about 90% of the width, line 2 at about 88%, read from the image, approximate); the headline sits lower left in two lines; the fixture logo appears as a red "LOGO" box top left. Nothing is cut off at the edges.

Compared with the Step 4 preview at 1.5 s (`A-step4-preview-1p5s.png`): same background, same two-line wrap with the same line breaks ("...Heating, Ventilation and" / "Air Conditioning Contractors of Greater Metropolitan Springfield"), same headline break and green underline. The preview also shows the selected-logo handles (editor chrome, not in the file) and the logo box is drawn a little differently (preview shows it in a selection frame). Not pixel-measured.

B's Step 4 preview at 1.5 s is byte-identical to A's (`B-step4-preview-1p5s.png`): the preview was fine before the fix, only the browser export failed.

## Caveats

- One run each; B showed no finished file within 400 s and no error text in the UI, so "fails silently" is what was observed; the cause given above is from the page error and console only.
- Fixture picture and fixture logo only, no real brand assets; Brand DNA entry, not Photo Studio. 16:9, default MP4 only (the download event fired twice for the same file: automatic save plus the Download video click).
- Frame geometry compared by eye, not pixel-measured. Evidence: `evidence/still58/` (PNG each under 250 KB, `A-result.json`, `B-result.json`, `mp4-probe/A.txt`). The MP4 itself is not committed.
