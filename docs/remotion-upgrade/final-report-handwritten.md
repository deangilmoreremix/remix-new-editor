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
| Template audit | `template-audit/template-audit-raw.json.gz`, `template-audit/failing-samples/` (5 PNGs of the still-failing designs) |
| Shapes/Lottie layer editor, motion blur | `layers/layers-click-report.json`, `layers/layers-click-report-live.json`, `layers/layers-1-selected.png` ... `layers-4-collision-fixed.png`, `layers/layers-static-grain.png`, `layers/layers-static-lightleak.png`, `layers/mb/mb-analysis.json`, `layers/mb/mb-shape-blur.mp4`, `layers/mb/mb-text-blur.mp4`, `layers/mb/mb-lottie-blur.mp4` |
| Business layout | `biz/after-report.json`, `biz/before-report.json` (the slice report also mentions before/after PNGs for five cases; they are NOT in this folder) |
| Export and batch | `export/` (MP4, WebM, PNG, capability JSON, `export/cancel-mid-render.json`), `perf/batch-*.json`, `perf/batch-*-r0.mp4`, `perf/batch-3-916-720p-frames.png`, `perf/preview-169.json`, `perf/preview-916.json`, `perf/text-measure.json` |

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

Not measured: real source video/audio in a batch, Firefox/Safari, a GPU browser, batches above 100, a busy design with real video in the preview. Only the first output of each batch run was decoded.

## 10. Known gaps (stated plainly)

- **Phase 17 workflow integration: NOT DONE.** No slice built or audited it (matrix row WF-001).
- **Overlay batch UI: NOT DONE.** The engine exists and was measured through a harness; nothing in the app starts it (BAT-003).
- **4:3 and 21:9: NOT DONE.** The composition supports only 16:9, 9:16, 1:1, 4:5 (ASP-003).
- **Firefox and Safari: NOT TESTED.** Chromium 158 headless only (CERT-004, `BROWSER_COMPATIBILITY_MATRIX.md`).
- **Real audio with video sync: NOT VERIFIED.** Audio tests used generated tones and clicks; no real speech or lip sync (AUD-008). Audible playback was never listened to (AUD-007).
- **Resolution picker UI, GIF/WebP/JPEG exports: NOT DONE** (EXP-005, EXP-006).
- **Official Remotion docs: NOT REVIEWED** (remotion.dev unreachable from the sandbox).
- **Template audit: 37 failing cases remain**, in five designs (see `BLOCKERS.md`); five transition designs do not export like their preview.
- **Full test run: 1 failing test** (`DemoPersonalizeProvider.test.tsx`, asset import partial-batch), which passed when its file was re-run alone; the cause is not investigated.
- The layout-quality UI, align/distribute and the new audio/caption controls were verified in jsdom only, not clicked in a real browser.
- `npm run build` and the full `npm run lint` were NOT run as part of this report.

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

Only one repository was changed: `remix-new-editor`. Base for the scans is `origin/develop`. A port of the text layout work to OpenHiggsBolt is mentioned in matrix rows TXT-001..003 (earlier work); its repository result is not covered by this report.

## 12. Release (hand-written)

- Open the PR against `develop` (Netlify builds production from `develop`); never `main`. Not deployed by this work.
- Before opening: `npm run lint` (includes `check:docs`), `npm run build`, human review, Netlify deploy preview.
- No GitHub Actions were added; no entitlement/gating file changed (section 5).
