# Interactive video

What a visitor to a published Video Page (`/p/<slug>`) can get from the interactive layer, as built in `src/lib/landingPages/interactive/` and `src/lib/landingPages/editor/`. Detailed design notes: `docs/slices/interactive-video.md`. Tracker rows PG-10, PG-11, PG-19.

## Features

| Feature | Stored in the page config as |
|---|---|
| Several timed buttons (start and end second) | `interactive.ctas` |
| Product or service hotspots (percent box over the picture) | `interactive.hotspots` |
| Timed lead forms that pause the video, in steps | `interactive.forms` |
| Chapters (click to seek) | `interactive.chapters` |
| Clickable transcript and captions (WebVTT in and out) | `interactive.captions` |
| End screen (message, https button, replay) | `interactive.endScreen` |
| Playlist (switch to another https video) | `interactive.playlist` |
| Choose-what-to-see branching (each choice jumps to a time in the same video) | `interactive.branches` |
| Multi-step form as a page component | editor component `MultiStepForm` |

A page without cues has no `interactive` key and renders as before.

## Safety rules in the code

- Labels and thank-you text render as text, never HTML.
- Every link must be https; http, mailto, tel, javascript and data links are dropped.
- Counts and lengths are capped; unknown fields are dropped.
- The page config is public, so webhooks, email addresses and list ids never go in it; delivery targets stay in the owner-only form settings.
- Analytics events carry ids and numbers only, never a typed value.

## Known gaps

- Hotspots are placed with numeric percentages; there is no click-on-video placement.
- Branching jumps within one video; there are no separate branch videos.
- The personal outreach player iframe and `?embed=1` do not show cues or send interaction events.
- Cue text does not take `{{tokens}}`.
- The editor panel exists only for editable pages; classic template pages read the config but have no panel, and the panel was not exercised in a real editor session.

## Evidence

Unit tests: `src/lib/landingPages/__tests__/interactiveCues.test.js`, `interactiveLayer.test.jsx`, `multiStepForm.test.jsx`. Real Chromium against the real Vite app with a generated clip and a faked network edge: `tests/e2e/interactive-video.spec.js` (timed button, hotspot, chapter seek, a 3-step form submitting once, a phone-width layout). Not run on other browsers or phones.
