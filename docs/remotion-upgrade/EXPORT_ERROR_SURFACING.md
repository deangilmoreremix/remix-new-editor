# Export failures are shown to the person (err59)

Problem seen in `STILL_IMAGE_EXPORT_CHECK.md` run B: with the pre-fix still-image code the render logged `Input has an unsupported or unrecognizable format` and the screen showed nothing for 400 s.

## What was actually happening (observed)

Real Chromium, production modal through `harness/err59/repro.mjs` (journey harness, every non-local request aborted, no AI call, no source edited, corrupt media supplied through the real upload input or a held-open URL).

| Source | Result before the change |
|---|---|
| JPEG bytes uploaded as the video | The renderer REJECTED within 2 s. The provider set `generation.status = 'error'` and the raw text `Input has an unsupported or unrecognizable format.` was in the DOM, but as one small grey/red `<p>` below "Export all 4 shapes", outside the first screen, no `role="alert"`, no retry. The panel snapped back to the idle "Render branded video" button, so on screen nothing seemed to happen (`evidence/err59/before-jpeg.png`). |
| Truncated MP4 uploaded | Same: rejected, raw text `No video track found for blob:http://...` far below the buttons. |
| Video URL that stops answering after the render starts (request held open, never fulfilled) | Progress stayed at "Preparing your branded video" for about 25 s, then Remotion's own delayRender timeout rejected and a multi-line stack-like message appeared below the fold (`before-stall.png`). |

So the "silent hang" in run B was a rejected render whose error was shown in a place and form nobody sees (the 400 s was just the harness waiting for a finished video). I did NOT observe a render that neither resolved nor rejected in a browser; the stall guard below is a safety net for that case and is covered by unit tests only.

## Change

- `webExport.ts`
  - Stall guard: no forward frame progress for `RENDER_STALL_MS` (60 s, counted from the render start) aborts the renderer (`controller.abort()`), stops waiting (the race sits inside `withWorkerBlobCleanup` / `withTextShadowAlphaFix`, so those unwind even if the renderer ignores the abort), frees the one-render slot and returns `render-failed` with a plain message. A person's cancel is still `cancelled`. Progress that does not advance does not reset the timer.
  - `friendlyRenderError`: media that cannot be decoded, delayRender timeouts and long technical/stack messages now give plain sentences (details stay in the console). Used by the GIF/WebP and still-frame paths too.
- `guided/StepPreviewApprove.tsx`: the error is now a `role="alert"` box (`data-testid="render-error"`) with a heading, the message, scrolled into view when it appears, and a "Try again" button (`render-retry`) for the branded render (same gates as the render button). AI-generation errors use the same box without the retry.
- Tests: `__tests__/webExport.stall.test.ts`, `__tests__/webExport.friendlyError.test.ts`, `guided/__tests__/renderErrorPanel.test.tsx`.

## After (observed, same driver)

- JPEG as video: alert in view after 2 s: "Your video couldn't be rendered / Your browser can't read this video. The file may be damaged or in a format it doesn't support. Choose a different video (an MP4 works best) and try again." plus TRY AGAIN (`after-jpeg.png`).
- Held-open URL: after 28 s (Remotion's own timeout fired first, not the 60 s guard): "The video took too long to load, so the render was stopped. Check your connection or choose a different video, then try again." plus TRY AGAIN (`after-stall.png`).
- Sanity: a good URL source rendered and downloaded an MP4 in 15 s.

## Caveats

- The 60 s guard did not fire in the browser runs; it is verified by fake-timer unit tests with a renderer that never settles. The first frame of a very slow source must now appear within 60 s.
- "Try again" was exercised in jsdom, not clicked in Chromium.
- Evidence driver: `harness/err59/repro.mjs` (`journey-main.js` gained an optional `mediaUrl` for it). Run: `node repro.mjs <file | url:name> <outDir> <tag> <waitSeconds>`, `STALL=1` holds the URL open once the render starts.
