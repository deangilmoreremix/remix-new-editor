# Playback viewer feature matrix

Branch `claude/lucid-cray-ftjzp9`. "Verified" means exercised in real Chromium (Playwright) as well as unit tests.

## Which viewers are live

| Viewer | File | Status | Notes |
|---|---|---|---|
| Media Preview modal | `src/components/modals/PreviewMediaModal.jsx` | **NOT REACHABLE in the app today** (rebuilt, see below) | Only opened from `TimelineEditorPage.jsx`, which no route loads: `router.js` maps `timeline` to the CineGen editor and says the classic page "is no longer reachable". The production build contains none of this modal. |
| Video Player modal | `src/components/modals/VideoPlayerModal.jsx` | **NOT REACHABLE in the app today** | Same as above: now the same viewer as Media Preview, but only `TimelineEditorPage.jsx` opens it. |
| Detail popup (`MediaDetailView`: viral studio, Library, Effects Studio, example gallery) | `src/components/MediaDetailView.js` | **Enhanced** | Videos now play in the shared viewer (embedded). Falls back to the plain video if the viewer cannot start; `sharedViewer: false` opts out. Images, prompt panel and all actions unchanged. |
| Studio result screens (Video, Cinema Template, Template, Edit, Avatar, Lip Sync, SmartVideo generations) | `src/components/studio/resultViewer.js` (`upgradeResultVideo`) + each studio | **Enhanced** | The finished video plays in the shared viewer, in place of the plain video. The viewer's own `<video>` is what each studio's caption / download / Render / scrubber code reads. If the viewer cannot start the plain video plays as before. Edit Studio: results only (its source preview stays plain). Video Studio: its duplicate frame scrubber is hidden while the viewer is up. Not converted: Director, Video Agent, Outreach (source/draft videos and inline tool results). |
| Side-by-side Before/After | `preview/BeforeAfterPreview.tsx` + `preview/viewerMirror.tsx` | **Enhanced** | The Before pane follows the After's viewing-only picture filter and zoom (hold-to-compare drops it on both). Captions and the cover strip are not mirrored. Toggle mode and the overlay editor are unchanged. |
| Full Body Recast result | `advanced/FullBodyRecastPanel.tsx` | **Enhanced** | "View larger" opens the recast result in the shared viewer popup; the three-up tiles and their playback sync are unchanged. |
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
| Viewer-side caption controls | **done**: show/hide, opacity, size, colour, background, high contrast, position, reset, for both the simple captions and Caption Studio captions (the change is applied to a copy of the Studio style, which the Studio then lays out as usual; very large sizes can wrap to more lines and leave the safe area) |
| Cover old captions (burned into the video) | **done, viewing only**: a blur or solid strip over the lower part of the VIDEO layer (adjustable height and position, below every overlay and our own captions). It hides them; it cannot erase them (no free way to remove text from pixels). Works even when the project has no captions of its own |
| Mini player | **done**: the same stage floats (`position: fixed`, no remount), drag with corner snap, resize, Restore, Esc |
| Pop out (Document Picture-in-Picture) | **done where the browser has it (Chrome, Edge)**: the SAME stage element moves into an always-on-top window (no second player; captions, overlays and adjustments come along), Bring back or closing the window restores it. Offered only where `documentPictureInPicture` exists; elsewhere the mini player stays. Verified in real Chromium (same element returns); other browsers are untested |
| Remember my choices | **done, off by default**: picture, caption and cover choices kept in this browser (clamped whitelist in `playbackCore.sanitizeViewerPrefs`); switching it off forgets them. Zoom and mini-player state are never remembered |
| Include in download | **done, off by default**: when switched on, the person's picture, caption and cover changes are included in the final video, the per-shape exports, the frame capture and the GIF. Only known, clamped values reach the renderer (no arbitrary CSS); a blurred cover is saved as a solid bar. Switched off, a download is exactly the project's design. Proven with a pixel comparison of the rendered frame |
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
| Personalization modal: the selected demo video (Choose your video), the selected Motion Studio template clip, and the Talking Photo result | `ModalVideoViewer` (`guided/ModalVideoViewer.tsx`, wraps `MediaViewerEmbed`) replacing three more `<video controls>`. Rule: every video a person watches in the modal uses the shared viewer, except the Remotion live preview (its own player) and the small autoplaying card thumbnails and Full Body Recast tiles (the recast result keeps its "View larger" button into this viewer) | yes |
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
| `result-view.spec.js` (added) | Chapters for a rendered result and none for a plain clip; Get share link does nothing until clicked and explains a video that only lives in this browser |
| `detail-view.spec.js` | The video popup used by the viral studio, Library, Effects Studio and the example gallery (`MediaDetailView`): the shared viewer plays the video with its tools, the popup's own actions still work, Escape/close release it, Space/arrows inside the viewer do not move the gallery, `sharedViewer:false` keeps the plain video |
| `studio-result.spec.js` | The helper every converted studio uses: a plain result video becomes the shared viewer in place, the card's other buttons are untouched, a new result replaces it without stacking viewers, and the plain video is untouched when no viewer starts |
| `modal-gif.spec.js` | Make GIF in the viewer modal: a real `GIF89a` file within the size cap, the watched video is not seeked, Cancel stops it |
| `personalization-player.spec.js` | The real Remotion player: frame stepping, Loop Section, shortcuts, hover frame preview (Remotion `Thumbnail`), media keys |
| `watch-page.spec.js` | The real `/watch/<id>` page: `?t=` cueing (and bad values), hover time and chapter ticks, chapters, transcript, seek, play |
| `app-smoke.spec.js`, `harness-load.spec.js` | The real app loads under the dev bypass; the test page loads the real components |

The test page (`tests/e2e/viewer/harness/`) mounts the real components inside the repo, so there is no copy of the code under test. Only the Supabase request for the published video is stubbed.

Still untested: real phones, Safari and Firefox; a signed-in end-to-end run of the app; the paid MuAPI generation (the result screen is tested by mounting the real `ResultView` with a finished result).

## Host wiring (what each screen now passes to the viewer)

| Host | Transcript | "Use this frame" | Chapters / share link |
|---|---|---|---|
| Personalization result (`ResultView`) | from the project's captions (`captionsToTranscript`), only when captions are on | saves the frame to the user's Asset Library (signed-in only; says "Sign in to save this frame" otherwise) | chapters from the composition's own parts (Intro, Video, End card, Closing scene), only when the result is the rendered composition. A "Get share link" button (never automatic) publishes a one-clip public watch page through `getLink`, carrying those chapters; the viewer's "Copy link at this time" turns on once it exists |
| Recorder review | on-device Transcribe button (consent first, cancellable, nothing uploaded or saved) | not offered | not set |
| Other hosts | unchanged | unchanged | unchanged |

## Honest limits

- Captions burned into a video can be covered, never removed.
- Document Picture-in-Picture exists only in Chromium browsers; it is feature-detected and the in-page mini player is the fallback everywhere.
- A share link creates a public page and is only made on request; a result that exists only in this browser (a local address) has nothing to share until a copy is saved.
- A watch page that was already made for the same video is reused (so a later change to its chapters does not rewrite it).
