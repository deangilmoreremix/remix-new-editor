# Interactive video overlays and multi-step forms (slice: interactive)

Checklist section 18. Branch `claude/slice-interactive`. No database migration: the live `record_page_interaction` RPC and
`landing_page_interactions` table (migration `20261216090000_landing_page_schedule_expiry.sql`) already accept the event kinds used
here (`cue_shown`, `cue_click`, `seek`, `form_start`), with `componentId`, `value`, `from`, `to`. Lead answers go through the existing
`lead-capture` function (no second store), page events through `record_page_event` (`form_start`, `form_submit`, `lead`, `cta_click`).

## What a viewer gets (published page, /p/<slug>)

| Feature | Where |
|---|---|
| Multiple timed buttons (start/end seconds) | `interactive.ctas` |
| Product / service hotspots (percent box over the picture, tracks letterboxing with a ResizeObserver) | `interactive.hotspots` |
| Timed lead forms (pause the video, multi-step, existing lead path) | `interactive.forms` |
| Chapters (click to seek, current one marked) | `interactive.chapters` |
| Clickable transcript and captions (a real `TextTrack` of `VTTCue`s, WebVTT in/out) | `interactive.captions` |
| End screen (message, https button, replay) | `interactive.endScreen` |
| Playlist (switch to another https video; timed cues belong to the page's own video) | `interactive.playlist` |
| Choose-what-to-see branching (pauses, each choice jumps to a time) | `interactive.branches` |
| Multi-step form page component | editor component `MultiStepForm` |

Stored in the page config: `config.interactive` (classic pages) or `config.editor.root.props.interactive` (editable pages). A page
without cues has no `interactive` key at all, and `sanitizeConfig` / `sanitizeEditorData` output for it is unchanged (tested).

## Code map

- `src/lib/landingPages/interactive/cues.js`: sanitiser (allow-list, clip, https only via `safeUrl`, caps), pure timing (`isActiveAt`, `activeAt`, `chapterAt`, `crossed`, `clampTime`), WebVTT build/parse.
- `src/lib/landingPages/interactive/forms.js`: form definition sanitiser, conditional questions, per-step validation, progress, lead answers (keyed by label upper-cased, so the existing score rules apply), personalised thank-you.
- `src/lib/landingPages/interactive/interactionQueue.js`: batched, allow-listed interaction events -> `recordPageInteraction` (client.js).
- `src/lib/landingPages/interactive/playhead.js`: editor preview video registry for "Use playhead".
- `editor/InteractiveLayer.jsx`: the layer over the existing page `<video>` (no new player). Used by `VideoPlayer` (editable pages) and, lazily, by `render.js` (classic pages).
- `editor/MultiStepForm.jsx`: the form view (Constraint Validation API: our rules are set with `setCustomValidity`, `reportValidity` shows the native bubble; plus inline `role="alert"` text).
- `editor/InteractiveFields.jsx`: the "Interactive video" panel (add / edit / delete, Use playhead, Go) and the form builder.
- `styles/interactive-video.css`: layout, 44px targets, phone widths, `prefers-reduced-motion`.

## Security

Labels and thank-you text are rendered as React text (never HTML); every link is https (http, mailto, tel, javascript, data are dropped);
unknown fields are dropped; counts and lengths are capped; the config is public so webhooks, e-mail addresses and list ids never go in it
(the form definition has no such fields; delivery targets stay in the owner-only form settings). Analytics events carry ids and numbers only,
never a typed value. Tested.

## Analytics notes

Per-step funnel: `form_start` (existing first-touch event), `form_submit` (existing, on success) and one `cue_shown` interaction per step reached
with `componentId` `form-<id>-s<n>`. Abandonment = started minus submitted (existing `funnelRates`), and the last step reached shows where people stop.

## Tests (what ran)

- vitest (jsdom): `__tests__/interactiveCues.test.js`, `multiStepForm.test.jsx`, `interactiveLayer.test.jsx` (cue timing, seek, replay, sanitising, validation, layer behaviour, legacy page unchanged).
- Playwright, real Chromium, real Vite app, generated 12 s ffmpeg clip: `tests/e2e/interactive-video.spec.js` with `playwright.interactive.config.js`
  (`PW_CHROME=/usr/bin/google-chrome npx playwright test --config=playwright.interactive.config.js`). Only the network edge is faked (Supabase REST, lead-capture, the video file).

## Known gaps

- The cue panel has no click-on-video placement for hotspots (numeric percentages).
- Clickable transcript lines come from the page's own caption list; an uploaded `.vtt` URL (`viewerSubtitles`) still plays as captions but does not feed the transcript.
- Branching jumps within the same video (no separate branch videos). The playlist switches to other https video files and turns timed cues off for them.
- The personal outreach player iframe and `?embed=1` do not show cues or send interaction events.
- Cue text does not take `{{tokens}}`.
- The editor panel is only in the editable-page editor; classic template pages read `config.interactive` but have no panel.
- Not run: the full lint, the full test suite, the production build, `docs:studios`, and the editor panel in a real editor session (its pure parts and the layer are tested; the panel component is linted only).
