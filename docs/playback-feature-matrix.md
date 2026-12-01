# Playback viewer feature matrix

Branch `claude/lucid-cray-ftjzp9`. "Verified" means exercised in real Chromium (Playwright) as well as unit tests.

## Which viewers are live

| Viewer | File | Status | Notes |
|---|---|---|---|
| Media Preview modal | `src/components/modals/PreviewMediaModal.jsx` | **NOT REACHABLE in the app today** (rebuilt, see below) | Only opened from `TimelineEditorPage.jsx`, which no route loads: `router.js` maps `timeline` to the CineGen editor and says the classic page "is no longer reachable". The production build contains none of this modal. |
| Video Player modal | `src/components/modals/VideoPlayerModal.jsx` | **NOT REACHABLE in the app today** | Same as above: now the same viewer as Media Preview, but only `TimelineEditorPage.jsx` opens it. |
| Personalization player | `.../personalization/preview/PersonalizationPlayer.tsx` | **Reachable (in the production build), partly enhanced** | Remotion Player. Frame stepping, Loop Section, media keys, Simple/Advanced view added. |
| Published watch page | `src/pages/WatchPage.jsx` + `lib/editor/publish/interactivePlayer.js` | **Active, minimal change** | Already had chapters, transcript, hotspots, analytics. Only added validated `?t=` cueing. |
| Remotion preview engine | `src/lib/editor/remotion/previewEngine.jsx` | Active, unchanged | Imperative engine used by the editor, watch page and analytics preview. Not a user-facing viewer. |
| Before/After preview | `.../preview/BeforeAfterPreview.tsx` | Active, unchanged | Uses PersonalizationPlayer followers. |
| Other `<video>` / Player users | CinemaStudio, DirectorPage, AvatarStudio, LipSyncStudio, VideoAgentPage, OutreachStudio, TemplateStudio, SmartVideoStudio panels, RecorderModal, landing sections (~35 files) | **Not audited in depth** | They embed native video or a Player directly. They were not changed. Adopting the shared viewer there is a separate, per-studio decision. |

## Feature matrix (Media Preview / Video Player modal, native video)

| Feature | Before | Now | Source of logic | Verified |
|---|---|---|---|---|
| Play, pause, seek, skip ±10s | worked, but re-created the video on every change | persistent element, patched controls | `PreviewMediaModal.jsx` | yes |
| Scrubbing | click only | pointer/touch drag + keyboard slider | `playbackCore.js` | yes |
| Loop | toggle did not loop | native `loop`; plus **Loop Section** | `playbackCore.js` | yes |
| Metadata | hardcoded 1920×1080, 30 fps | real values or "Not Available"; fps read from file on demand | `thumbnails.js` (Mediabunny) | yes |
| Aspect ratio | no handler | working menu | `playbackCore.js` | unit |
| Waveform | no drawing code | WaveSurfer on demand, shares the media element | wavesurfer.js | not run (needs audio decode) |
| Fullscreen / PiP / autoplay / errors | silent failures | plain-language messages | `playbackCore.js` | fullscreen yes |
| Keyboard shortcuts | none in modal | Space/K J/L arrows M F C B , . Esc; ignored while typing; searchable reference | `shortcuts.js` | partly |
| Improve Picture (12 presets, 8 sliders, compare, resets) | missing | viewing-only CSS filters on the video | `viewAdjust.js` | yes |
| Zoom & View (fit/fill/actual, 100–300%, pan, pinch, rotate, flip, cinema, focus) | missing | CSS transforms + pointer events | `viewAdjust.js` | yes (pinch: unit only) |
| Hover thumbnails | missing | Mediabunny, on demand, LRU 40, cancels stale | `thumbnails.js` | yes |
| Bookmarks, resume | missing | per-user localStorage, no URL stored | `bookmarks.js` | yes |
| Captions (SRT/VTT import, appearance, language) | missing | viewer-side overlay | `captions.js` | yes |
| Capture frame (copy/PNG/JPEG) | missing | canvas, explains CORS failures | `capture.js` | download yes; copy unit |
| Timestamp link | missing | only when host supplies a supporting `shareUrl` | `playbackCore.js` | unit |
| Chapters + transcript | only in WatchPage | in the modal when the host passes data (reuses outreach utils) | `chapters.js` | yes |
| Sound presets, balance, loudness, meter | missing | Web Audio; same-origin/CORS media only | `audioPresets.js` | yes |
| Touch: double-tap seek, auto-hiding controls | missing | gesture detector | `gestures.js` | double-tap yes |
| Mini player | missing | same element moves; drag, snap, resize, restore | `miniPlayer.js` | yes |
| Preferences | none | volume, mute, speed, captions, mini corner; reset + clear buttons | `playbackCore.js` | yes |

## Personalization player (Remotion)

| Feature | Status |
|---|---|
| Frame stepping, first/last frame, frame number | done (Advanced view) |
| Loop Section | done, uses Remotion `inFrame`/`outFrame` |
| Media Session keys | done |
| Shortcuts `, . K J L M` | done |
| Improve Picture | **done, viewing only**: a filter on the video layer inside the composition (overlays, logo and captions are never filtered). Local to the player; never saved, never exported (`stripViewerOverride` at the export entry). View-only screens only (not on `hideTransport` players) |
| Zoom & View (zoom, drag/pinch pan, rotate, flip, reset) | **done, viewing only**: a transform on a wrapper around the Player; click-to-play is off only while zoomed. Not offered in the overlay editor or the before/after follower |
| Viewer-side caption controls | **done for captions the composition draws**: show/hide, opacity, size, colour, background, high contrast, position, reset. Designed (studio) captions only get show/hide and opacity. Captions burned into the source video's own pixels cannot be changed, and the panel says so |
| Mini player | **done**: the same stage floats (`position: fixed`, no remount), drag with corner snap, resize, Restore, Esc. Not Document Picture-in-Picture (one window per tab, and React/Remotion do not follow into it) |
| Full-composition frame capture (`@remotion/web-renderer`) | **done**: "Capture frame" renders one finished frame (video + overlays + logo + captions) as PNG, download or copy, through `preview/webStill.ts`. Shares the export's one-render-at-a-time slot. Distinct from the modal's "Capture source frame". Viewing adjustments are not included |
| GIF previews | **done**: `gifPreview.js` + the existing `gifenc` encoder (no new dependency). Plain videos (viewer modal, Capture & Share): a hidden copy of the video is seeked, up to 3 s, 10 fps, 480 px wide, 5 MB cap. Personalization player: 2 s at 8 fps from rendered frames (about a second each). Cancellable, download only. A cross-origin video that blocks pixel reads reports why |

## Rules checked

No new dependencies, backend calls, API keys, database tables or AI credits. Exports are untouched: every adjustment is a CSS filter/transform or an overlay on the viewer. Preferences are local, per signed-in user, whitelisted, and clearable.

## Second batch (also verified in Chromium unless noted)

| Feature | Where | Status |
|---|---|---|
| Simple / Advanced view (Simple default, remembered per user) | modal | done |
| Chapter ticks on the timeline; hover label names the chapter | modal, watch page | done (watch page: unit-tested only) |
| Loop Section: draggable range handles, typed start/end times, Replay section | modal | done |
| Media Session (hardware media keys), only for the viewer that last played | modal | done (title verified in Chromium) |
| `requestVideoFrameCallback` for caption/loop sync, rAF fallback | modal | done |
| Screen Orientation: landscape on fullscreen for touch + landscape video | modal | done, unit-tested only (needs a phone) |
| Native share sheet (links when the host supplies a page, else text) | modal | done, unit-tested only (not in desktop Chromium) |
| Copy chapter link (only with a supporting `shareUrl`) | modal | done, unit-tested |
| Ambient background (tiny blurred copy of the frame, on demand) | modal | done |
| Hover time + frame preview on the seek bar (Remotion `Thumbnail`) | personalization player | done, unit-tested only |
| Hover time on the seek bar | watch page | done, unit-tested only |

Deliberately not built: IndexedDB (nothing needs more than `localStorage`), a single shared control bar component (the viewers are different technologies: vanilla DOM, React/Remotion, and the interactive watch page), and Document Picture-in-Picture.

## Screenshots

Taken in Chromium from the real viewer playing real footage (`public/media/promptfeed/videos/3310_*`, converted to WebM only because the test browser cannot decode H.264). Earlier test runs used a synthetic colour-bar clip; the browser checks now run against this footage.

- `docs/playback-screenshots/simple-view.png`: default Simple view.
- `docs/playback-screenshots/improve-picture-cinema.png`: Improve Picture with the Cinema preset (picture only; controls unchanged).

## Button design

The viewer's buttons follow the studios' outline-only rule (`src/styles/outline-buttons.css`, `.btn-primary-modern`, `.modal-btn`): transparent, thin neutral border, 11px / 700 / 8px radius; hover brightens the border; selected is a neon border and neon text; primary has the neon left edge; focus is the 2px + 4px neon ring. Colour swatches use the app's documented inline-background exception. `viewerButtonsOutlineOnly.test.js` fails if any viewer button rule adds a fill. Verified with the app's real stylesheets loaded: 311 buttons across every panel, 0 filled, 0 with dark text. New screenshots: `docs/playback-screenshots/*-studio-styled.png`.


## Reachability audit (important)

Checked against the router and the production bundle (`dist/`):

| Change | In the production bundle? |
|---|---|
| Personalization player: frame stepping, Loop Section, media keys, hover preview | yes (`mount-*.js`) |
| Watch page: `?t=` cueing, hover time, chapter ticks | yes (`WatchPage-*.js`) |
| Media Preview / Video Player modals and all their panels | **no** (dead code: no route imports `TimelineEditorPage.jsx`) |

The live Timeline Editor is the vendored CineGen editor (`src/cinegen`), whose viewers are `components/edit/source-viewer.tsx` and `preview-player.tsx` (plain `<video>` elements). None of the viewer enhancements reach it yet.


## Where the shared viewer is used now

One viewer implementation (`PreviewMediaModal`), mounted three ways:

| Place | How | Reachable in the app? |
|---|---|---|
| Personalization modal: Original and Personalized result videos, and the Source Demo fallback | `MediaViewerEmbed` (React wrapper) replacing three bare `<video controls>` | yes (verified in the production bundle) |
| Recorder: review of a recorded take | `EmbeddedMediaViewer`, keeps the `.recorded-playback` class so the trim controls drive the same `<video>` | yes |
| Template generator: stock clip preview popup | `EmbeddedMediaViewer` | yes |
| Media Preview / Video Player modals | modal classes | no (only the unreachable `TimelineEditorPage.jsx` opens them) |

Left as they were on purpose, because they are not viewers: live webcam/screen feeds (Recorder), the generated landing-page HTML snippet, frame-extraction helpers (PageShot, cutout, stock), the tile poster thumbnail, and the template playlist engine (`template-generator/preview.js`, which has its own timeline).

Embeds remember nothing (no resume point, no bookmarks) unless the host passes `remember: true`; recorded takes (`blob:` URLs) never do.

`TimelineEditorPage.jsx` is on the app's protected-files list (`protected-upload-baseline.test.ts`), so it is identical to `develop`.


## Browser tests (committed, re-runnable)

```bash
npx playwright test -c playwright.viewer.config.ts          # all viewer specs
npx playwright test -c playwright.viewer.config.ts modal-viewer
```

A separate config (`playwright.viewer.config.ts`): the repo's `playwright.config.ts` certification gate is untouched. It starts `npm run dev` itself (or reuses one on :3100) with placeholder Supabase values, runs real Chromium with a fake camera/microphone, and needs `ffmpeg` (a 20 s WebM is built from `public/media/promptfeed/videos/3310_*` into the OS temp dir; the test Chromium cannot decode H.264). `PW_CHROMIUM_PATH` overrides the browser.

| Spec | What it drives (real components, real stylesheets, real footage) |
|---|---|
| `modal-viewer.spec.js` | The modal viewer: playback, scrubber, Loop Section (typed/handles/replay), picture, zoom, ambient, captions, bookmarks, resume, hover thumbnails and frame rate, PNG capture, chapters, transcript, sound meter, mini-player, Simple/Advanced, touch double-tap, phone layout, button design audit |
| `embeds.spec.js` | Two React embeds side by side, the recorder's take review (fake camera, trim, play, nothing stored), the template popup (repaint, release) |
| `result-view.spec.js` | The real `ResultView` (Original vs Personalized) in the shared viewer |
| `personalization-player-viewer.spec.js` | The player's viewing tools in real Chromium: picture (video canvas only), caption controls, zoom (and absent without a transport), mini-player (same canvas keeps playing, drag-snap, Esc), complete-frame PNG download, animated GIF download |
| `modal-gif.spec.js` | Make GIF in the viewer modal: a real `GIF89a` file within the size cap, the watched video is not seeked, Cancel stops it |
| `personalization-player.spec.js` | The real Remotion player: frame stepping, Loop Section, shortcuts, hover frame preview (Remotion `Thumbnail`), media keys |
| `watch-page.spec.js` | The real `/watch/<id>` page: `?t=` cueing (and bad values), hover time and chapter ticks, chapters, transcript, seek, play |
| `app-smoke.spec.js`, `harness-load.spec.js` | The real app loads under the dev bypass; the test page loads the real components |

The test page (`tests/e2e/viewer/harness/`) mounts the real components inside the repo, so there is no copy of the code under test. Only the Supabase request for the published video is stubbed.

Still untested: real phones, Safari and Firefox; a signed-in end-to-end run of the app; the paid MuAPI generation (the result screen is tested by mounting the real `ResultView` with a finished result).

## Host wiring (what each screen now passes to the viewer)

| Host | Transcript | "Use this frame" | Chapters / share link |
|---|---|---|---|
| Personalization result (`ResultView`) | from the project's captions (`captionsToTranscript`), only when captions are on | saves the frame to the user's Asset Library (signed-in only; says "Sign in to save this frame" otherwise) | not set: no honest source, so the controls stay hidden/disabled with their explanation |
| Recorder review | on-device Transcribe button (consent first, cancellable, nothing uploaded or saved) | not offered | not set |
| Other hosts | unchanged | unchanged | unchanged |
