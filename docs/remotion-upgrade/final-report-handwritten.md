## 8. Visual evidence (files that exist under `docs/remotion-upgrade/evidence/`)

| Area | Files |
|---|---|
| Text layout, preview vs export still | `preview-vs-export-parity.txt`, `long-916-after-export.png`, `endcard-916-after-export.png`, `rtl-after-export.png`, `cjk-after-export.png`, `url-after-export.png` |
| Reflow and collisions | `reflow-long-916-reflow-export.png`, `pic-img-prod-916-reflow-export.png`, `capcta-cap-cta-916-plain-export.png`, `avcap/capcta-916-before.png`, `avcap/capcta-916-after.png`, `capcta-avcap-summary.txt` |
| Typography (20 cases, 140 assertions) | `typography/typo-report.json`, `typography/typo-verify.json`, `typography/png/` (preview and export pairs), `typography/mp4-frame-2.5s.png` |
| Real MP4 (text) | `vid-medium-169.mp4`, `vid-long-916.mp4`, `vid-long-916-2.5.png` |
| Audio and captions | `avcap/audio-measurements.txt`, `avcap/*.mp4`, `avcap/capstyles-still-diff.txt`, `avcap/mp4-caption-frames.txt`, `avcap/capcompose-report.txt`, `avcap/capcta-916-mp4-3.0s.png` |
| Effects, shapes, Lottie | `fx/product-metrics.json`, `fx/probes-metrics.json`, `fx/mp4-vs-still.txt`, `fx/mp4-ffprobe.txt`, `fx/vid-shapes-lottie.mp4` |
| Motion and transitions | `motion/motion-matrix-report.json`, `motion/motion-options-report.json`, `motion/scene-transition-report.json`, `motion/scene-transition-contact-sheet.png`, `motion/designs-transition-contact-sheet.png`, `motion/keyframes-report.json`, `motion/mp4-fade24-f102.png`, `motion/mp4-iris24-f102.png`, `motion/audio-continuity.txt` |
| Browsers, designs, library animations, text stroke, PiP blob (slices browsers, designs4, libanim, text4) | `browsers/{firefox,webkit-webgl,webkit-default-nowebgl,firefox-headless-nogl,audio-export-firefox,audio-export-webkit,live-audio,live-audio-before-loopfix}/`, `designs4/compare-16-*.json`, `designs4/parity-nine-*.json`, `designs4/template-audit-raw.json.gz`, `LIBRARY_ANIMATION_VERIFICATION.md`, `text4/stroke/verify.txt`, `text4/simple/`, `text4/pip/vlayers-blob-report.json` |
| Template audit (earlier run, before tplfix) | `template-audit/template-audit-raw.json.gz`, `template-audit/failing-samples/` (5 PNGs of designs that failed in that run) |
| Shapes/Lottie layer editor, motion blur | `layers/layers-click-report.json`, `layers/layers-click-report-live.json`, `layers/layers-1-selected.png` ... `layers-4-collision-fixed.png`, `layers/layers-static-grain.png`, `layers/layers-static-lightleak.png`, `layers/mb/mb-analysis.json`, `layers/mb/mb-shape-blur.mp4`, `layers/mb/mb-text-blur.mp4`, `layers/mb/mb-lottie-blur.mp4` |
| Business layout | `biz/after-report.json`, `biz/before-report.json` (the slice report also mentions before/after PNGs for five cases; they are NOT in this folder) |
| Media (flip, Ken Burns, freeze, trim/speed, focal point, GIF, fit and masks) | `evidence/media/media-report.json` (33 checks), `evidence/media/flip-x.png`, `flip-xy.png`, `focal-0.png`, `focal-1.png`, `gif-f45.png`, `kb-f80.png`, `vid-kb-start.png`, `vid-kb-end.png`, `vid-freeze-1.2.png`, `vid-freeze-3.3.png`, `vid-trim3-1.5.png`, `vid-rate2-1.5.png`, `split-screen.png`, `collage.png` |
| Multilingual (114 export-still cases) | `evidence/ml/ml-report.json`, `evidence/ml/platform-fonts.json`, `evidence/ml/sheet-16x9-headline.png`, `evidence/ml/sheet-9x16-headline.png`, `evidence/ml/sheet-16x9-name-cta.png` |
| Template fixes and export parity | `evidence/tplfix/compare-reports/before-*.json`, `after-*.json`, `after-blinds-export-variant.json`, `evidence/tplfix/compat-probes/probes-metrics.json`, `evidence/tplfix/audit-reclassified/` (3 PNGs), `evidence/tplfix/template-audit-before-raw.json.gz`, `TEMPLATE_VERIFICATION_MATRIX.json` (after run) |
| Workflow journey (6 journeys, real MP4s) | `evidence/journey/final-simple-rtl.mp4`, `evidence/journey/final-advanced-short.mp4`, `evidence/journey/reports/journey-*.json`, `analysis-*.json`, `evidence/journey/frames/` (23 PNGs, e.g. `o-simple-short_8-finished.png`, `adv-long.png`) |
| Batch UI | `evidence/journey/reports/batch-journey.json`, `evidence/journey/batch-No-Phone-Bakery-promo.mp4`, `evidence/journey/frames/batch-grid.png`, `batch0.png` ... `batch3.png` |
| Wide aspect ratios (4:3, 21:9) | `evidence/journey/4x3-1080p.mp4`, `4x3-720p.mp4`, `21x9-1080p.mp4`, `21x9-720p.mp4`, `evidence/journey/reports/export-resolution.json`, `biz-wide-report.json`, `template-audit-wide-nonpass.json`, `frames/e21.png`, `frames/e43.png` |
| Export and batch | `export/` (MP4, WebM, PNG, capability JSON, `export/cancel-mid-render.json`), `perf/batch-*.json`, `perf/batch-*-r0.mp4`, `perf/batch-3-916-720p-frames.png`, `perf/preview-169.json`, `perf/preview-916.json`, `perf/text-measure.json` |
| Cuts, picture-in-picture, collage focal point, animated WebP, background removal (slice vlayers) | `vlayers/vlayers-report.json` (15/15), `vlayers/ui/vlayers-ui-report.json` (16/16), `vlayers/cuts-a.mp4`, `vlayers/pip-on.mp4`, `vlayers/images/`, `vlayers/bgr/` |
| Export settings UI, Advanced render, quality-check fix, design collisions (slice exportui) | `exportui/media/` (decoded MP4/WebM/PNG), `exportui/journey-advrender-*.json`, `exportui/quality/measure.json`, `exportui/design-collision-chromium.json` |
| Preview-vs-export of all designs, thumbnails, exact animated WebP (slices designs2, designs3) | `designs2/compare-all-max-pct.json`, `designs2/compare-flips-after.json`, `designs3/compare-all-full12-after.json`, `designs3/thumb-pixels-*.json`, `designs3/webp-unequal-*.json`, `designs3/blocked-9x16-experiment.png` |
| Typography, captions, motion, bidi (slice typo2) | `typo2/<ratio>/verify.txt` (6 aspect ratios), `typo2/16x9/*.png`, `studiocaptions/studiocap.json`, `motion2/*`, `bidihyphen/after/` |
| GIF, fps, library size, long exports, rim glow, lightLeak, Lottie (slice export2) | `export2/ffprobe.txt`, `export2/avsync-long.txt`, `export2/gif169.gif`, `export2/gif916-fps24.gif`, `export2/glow-after-product.json`, `export2/leak-*.png`, `export2/lot-metrics.json` |
| Studio caption typography, stroke, PiP file and cut strip, library sweep, journey re-run (slice ui3) | `ui3/typo/verify.txt`, `ui3/stroke/verify.txt`, `ui3/pip-cuts/ui3-pip-cuts-report.json`, `ui3/captions-ml1/studiocapml1.json`, `ui3/library-animations/sweep-147-log.txt`, `ui3/journey/` |

## 9. Performance (copied from `PERFORMANCE_REPORT.md`; one run each, headless Chromium 158, 4 vCPU, no GPU; indicative only)

| Measure | Result |
|---|---|
| Text layout, 200 distinct 75-char layouts | cold 0.52 ms each, cached 3.5 us each |
| 300 business names, 1920x1080 / 1080x1920 | cold 0.175 / 0.139 ms, cached 0.0017 / 0.0013 ms each |
| Overlay batch, 1 video (720p) | 3.0 s wall, 0 failures, heap peak 39.5 MB |
| 10 videos | 38.4 s, 3.8 s each, heap peak 58.6 MB |
| 25 videos | 61.9 s, 2.5 s each, heap peak 61.7 MB |
| 50 videos | 137.1 s, 2.7 s each, heap peak 64.3 MB |
| 100 videos | 334.7 s, 3.3 s each, heap peak 64.8 MB, 13.3 MB output |
| 10 videos at 1080p | 39.6 s, 4.0 s each, heap peak 66.5 MB |
| Failures | 0 in 186 real renders; injected failures: 8 of 10 done, retryFailed re-queued 2, all 10 done |
| Preview edit p50 / p95, 16:9 | 33.3 / 36.2 ms (floor of the measurement is two animation frames), 0 long tasks |
| Preview edit p50 / p95, 9:16 | 33.4 / 40.3 ms, 0 long tasks |
| Export times, 2 s clip | H.264 1080p 2.7 s, 720p 2.1-2.5 s, 24 fps 1.8 s, 60 fps 3.5 s, VP9 2.6 s, VP8 11.1 s |
| Motion blur export, 60 frames | 17.7-21.2 s vs 1.9-3.2 s without |
| Real-modal journey, 1080p 5 s MP4 (journey slice, `WORKFLOW_VERIFICATION.md`) | wall time for the whole journey 74 s (Simple short), 91 s (long), 97 s (RTL), 61 / 75 / 60 s (Advanced then Simple); one run each |
| Batch through the UI, 4 contacts, 1080p 5 s | 9.8 to 11.4 s per render; 4 of 4 done after retry |
| Catalog audit, 1752 cases | 348 s (`TEMPLATE_VERIFICATION_MATRIX.json`, run.seconds) |
| 20 s export, 1080p 30 fps (export2) | 40-48 s wall, JS heap peak about 52 MB, A/V onset offsets 0 ms |
| 20 s export, 720p 60 fps (export2) | 63 s wall, JS heap peak 66 MB |
| Light leak 3 s: effects engine / classic / none (export2) | 15.8 s / 14.1 s / 4.8 s |
| Catalog audit re-run (designs3) | 372 s, 1689 pass / 0 fail / 63 blocked |
| Catalog audit re-run (designs4) | 669 s, 1752 pass / 0 fail / 0 blocked |
| 5 s 1080p MP4 export, same project (browsers) | Chromium 8.5 s, WebKitGTK 29.0 s (not Safari), Firefox 162.0.1 61.8 s; software GL, one run each |

Not measured: real footage with people in a batch, Firefox/WebKit batches or other shapes, a GPU browser, batches above 100, a busy design with real video in the preview, export time of the new media motion (Ken Burns, freeze) against a plain video. Only the first output of each batch run was decoded.

## 10. Remaining honest list (stated plainly, final state of the branch)

Not done or not verified; none of these is hidden by a count above.

- **Browsers.** Safari on macOS and iOS was NOT run (CERT-005); WebKitGTK 2.52.6 is not Safari. Firefox evidence is Firefox 162.0.1 only. There was no real GPU (software GL everywhere). Firefox and WebKitGTK ran one 16:9 project only: 9:16, 1:1, WebM, GIF, the `ImageDecoder`-absent fallback and the typography suites were not run in them. WebKitGTK export needs the `AllowWebGLInWorkers` flag (otherwise it is refused with a clear message), writes 84 non-monotonic-dts warnings on the AAC stream and its audio is 48 ms late. Firefox writes limited-range colours (about 25/255 off in saturated areas) and took 61.8 s for a 5 s 1080p export vs Chromium 8.5 s and WebKitGTK 29 s.
- **Audio.** Nobody listened to live playback; it was recorded from a virtual sink and analysed numerically. The live Player's gain ramps arrive about 0.1 s late (max error 0.167 of 0.4 full scale), cause not investigated. A looped-audio bug (fades and ducking restarting every pass) was found and fixed. No real human voice / lip-sync footage (AUD-010).
- **Designs.** 0 above 5%. Of the 16 that were 1% to 3%, 13 are at or below 1%. shatter-reveal 1.09, scene-shatter-reveal 1.27 and rve-rotating-carousel 1.16 remain (anti-aliasing hairlines on rotated fragments; card draw order not isolated). rve-ken-burns, rve-zoom-pulse and rve-image-comparison-slider show about 1.2% only with SVG pictures (the renderer scales one bitmap; PNG pictures give 0.00 to 0.54%). The logo-blur-reveal sqrt(2) fix is empirical. 63 blocked cases are now rendered: 1752 pass, 0 fail, 0 blocked (audit asserts DOM/export-still properties, parity was re-run only for the nine designs); flip transitions are still an approximation; 3D scene transitions are BLOCKED by the web renderer (TRN-003).
- **Library animations.** 665 ids were swept: 558 pass, 100 weak, 7 FAIL (6 mg including mg:17a91a44 blank and mg:c8675840 tainted canvas, and rui:cursor-path missing in the export). They are marked in the Library panel; weak clusters were not diagnosed one by one. camcorder-hud and starfield now pass.
- **Text.** True SVG stroke now covers solid, gradient, word-entrance, stagger, RTL, justified and CTA text; mixed-direction text (Latin inside Arabic) still uses the ring outline. Gradient fill with character stagger is broken in the live preview even without an outline (pre-existing, not fixed). Justified text is one browser-wrapped box (TYP-010). Fit text is `layoutText`, not the official `fitText`.
- **Simple Mode.** The headline collision is cleared by Apply-all (with preview and Undo; a hand-placed layer is never moved without consent) and "No logo found yet" is fixed. Two other collisions stay report-only: the offer over a picture and the website over a bullet.
- **Picture-in-picture from a local file** exports (11 of 11 checks); a reopened project still needs the file chosen again. PiP max 4 layers, no entrance animation, no per-layer effects.
- **GIF limits**: 480 px, 12.5 fps, 400 frames (32 s), no audio, not for library-animation projects, verified by harness and decode not by clicking the UI (EXP-010). **Animated WebP is not an export format** (EXP-016).
- **Lottie**: 12 real files tested; untested and warned about (never claimed compatible): radial gradients, gradient strokes, matte modes 2-4, non-add/inverted masks, layer effects, 3D layers, embedded pictures, blend modes other than normal/10, text without embedded glyphs; dotLottie unsupported; files over 400 KB refused (LOT-003, LOT-005).
- **Other journey findings**: non-ASCII contact names download as `download` in Chromium; business lookup in the journeys was stubbed from local fixtures; batch failure and retry-of-failed were proven in jsdom only.
- **Studio captions**: Studio layout, not the layer text engine; no per-word styling; with no line limit a 9:16 page still wraps to 7 lines at 172.8 px (CAPT-008, CAPT-010).
- **Multilingual**: 15 scripts, mixed direction, emoji and combining marks on this machine's fonts only; Tamil, Bengali, Georgian, Armenian, Khmer, Tibetan and others not run.
- **Real footage**: no run used real footage of people (subject detection, video presenter cut-out, busy-footage contrast are synthetic or unit-tested only); the Asset Finder background-removal button flow was not exercised (MED-013).
- **Network scan**: the compatibility scan lists 3 added `fetch(` lines (ExactAnimatedImage and footageTimeline from earlier slices, and `localVideoFiles.ts` from slice text4). The text4 one only probes whether a local blob URL is still alive (`fetch(blobUrl)`), not a remote call; no paid or AI call was added and no gating file changed.
- **Tooling**: `eslint` on the harness `.mjs` files reports `no-undef` for Node/browser globals (the harness is outside `npm run lint`). The OpenHiggsBolt Next build was not verified (its `ai-agent` workspace package is not built here).
- **Licensing**: the owner states the one-person company holds the correct Remotion licence, so no licence blocker is open. **The privacy policy does not yet mention `www.remotion.pro`**, which receives a fire-and-forget usage event including the visitor's IP address (INV-005, INV-006).
- The layout-quality UI, align/distribute and several panels were verified in jsdom, not clicked in a real browser as a test of their own.
- **Full test run**: see section 6 / `test-run.json`; lint and `npm run build` were run by the coordinator on the merged tree earlier and are not re-run by this documentation step.

## 11. Repositories and branches

| Slice | Branch | Commit | PR |
|---|---|---|---|
| Integration branch (this report) | `claude/stoic-mendel-5dps8c` | `c918fe04e` (docs commit; later commits in `git log`) | [remix-new-editor#560](https://github.com/deangilmoreremix/remix-new-editor/pull/560) to `develop`; [OpenHiggsBolt#403](https://github.com/deangilmoreremix/OpenHiggsBolt/pull/403) to `main` (port commit `41c8960d`) |
| typo | `worktree-agent-a2e88f3fdc20dc94b` | merged into the integration branch | n/a |
| avcap | `claude/avcap` | merged into the integration branch | n/a |
| fx | `claude/fx` | merged into the integration branch | n/a |
| motion | `claude/motion` | merged into the integration branch | n/a |
| catbatch | `worktree-agent-a0740a293a8cb697a` | merged into the integration branch | n/a |
| layers | `worktree-agent-a744492f629363a80` | merged into the integration branch | n/a |
| biz | `worktree-agent-a2f6e03975b05f30a` | merged into the integration branch | n/a |
| cert | `worktree-agent-a1f3e0d09695fb089` | merged into the integration branch | n/a |
| media | `worktree-agent-a94d3aaf118b1ae7e` | merged into `claude/remotion-upgrade-phase2-179740952425031` | n/a |
| tplfix | worktree branch (name not recorded in `slice-tplfix.md`) | merged into `claude/remotion-upgrade-phase2-179740952425031` | n/a |
| journey | `worktree-agent-ac20b6c84e2c13cb7` | merged into `claude/remotion-upgrade-phase2-179740952425031` | n/a |
| docsapi | worktree branch (name not recorded) | merged into `claude/remotion-upgrade-phase2-179740952425031` | n/a |
| vlayers | worktree branch `worktree-agent-ae916cb116c21a2f1` (merge `31d9d68f9`) | merged into `claude/remotion-upgrade-phase2-179740952425031` | n/a |
| exportui | `worktree-agent-a8f1968dcdb8e2010` | merged | n/a |
| designs2 | `worktree-agent-a1e41fd134f047265` | merged | n/a |
| typo2 | `worktree-agent-a7bf08a4019640fe4` | merged | n/a |
| export2 | `worktree-agent-a99f2d4674b680d1b` (commit `b6cfc6b90`) | merged | n/a |
| ui3 | `worktree-agent-a03f9e4fec487c6f1` | merged | n/a |
| browsers | not recorded in `slice-browsers.md` | merged | n/a |
| designs4 | `worktree-agent-ae07933220b318fb8` | merged | n/a |
| libanim | `worktree-agent-a39518e78cde59949` | merged (`70733e4d7`) | n/a |
| text4 | `worktree-agent-ae155c24bf2568b11` | merged | n/a |
| designs3 | `worktree-agent-a2c1d18c87c806e3e` | merged | n/a |

Only one repository was changed: `remix-new-editor`. Nothing from these later slices has been pushed or opened as a PR yet. Base for the scans is `origin/develop`. A port of the text layout work to OpenHiggsBolt is mentioned in matrix rows TXT-001..003 (earlier work); its repository result is not covered by this report.

## 12. Release (hand-written)

- Open the PR against `develop` (Netlify builds production from `develop`); never `main`. Not deployed by this work.
- Before opening: `npm run lint` (includes `check:docs`), `npm run build`, human review, Netlify deploy preview. Lint and build were run by the coordinator on the merged tree (0 errors / 185 warnings; build ok), not by this documentation step.
- No GitHub Actions were added; no entitlement/gating file changed (section 5).
