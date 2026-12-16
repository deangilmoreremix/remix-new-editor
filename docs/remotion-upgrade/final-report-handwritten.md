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

Not measured: real footage with people in a batch, Firefox/WebKit, a GPU browser, batches above 100, a busy design with real video in the preview, export time of the new media motion (Ken Burns, freeze) against a plain video. Only the first output of each batch run was decoded.

## 10. Known gaps (stated plainly)

- **Firefox and WebKit: NOT RUN.** Not installed in `/opt/pw-browsers` (only Chromium builds); Chromium 158 headless only (CERT-004, `BROWSER_COMPATIBILITY_MATRIX.md`).
- **Official Remotion docs: NOT REVIEWED** (remotion.dev unreachable from the sandbox, INV-002).
- **Background removal: NOT RUN** (the model download is blocked by the sandbox proxy, MED-013).
- **19 designs still differ more than 5% between preview and export** (list in `BROWSER_RENDERER_COMPAT.md`; rve-spotlight-reveal 96.2 and rve-iris-transition 91.9 have a known cause but no variant; the others are not investigated). Near-edge-on frames of the five repaired flip/transition designs still differ by up to 14%.
- **Multiple video layers, cuts / clip sequence, animated WebP decode: NOT DONE** (MED-010..012).
- **Advanced Mode has no no-AI render or download control** (WF-002): the Advanced journey finishes by switching to Simple Mode.
- **Resolution picker UI, GIF/WebP/JPEG exports: NOT DONE** (EXP-005, EXP-006). 4:3 and 21:9 are not in the "export all shapes" bundle.
- **Real voice / lip sync and exports longer than 6 s: NOT TESTED** (AUD-009); the audio-sync proof uses a synthetic click track (AUD-008). Audible playback was never listened to (AUD-007).
- **Multilingual**: only 15 scripts, mixed direction, emoji and combining marks were run, on this machine's fonts; others (Tamil, Bengali, Georgian, ...) not run.
- **Journey findings recorded, not fixed**: the quality "apply safe corrections" can darken text on busy backgrounds and does not see design collisions; Simple step 1 shows "No logo found yet" after Advanced find-my-brand.
- **Batch failure and retry-of-failed** (a render error, a missing token) were proven in jsdom tests only.
- The layout-quality UI, align/distribute and the new audio/caption controls were verified in jsdom, not clicked in a real browser as a test of their own.
- Business lookup in the journey was stubbed from local fixtures; no real network lookup was run.
- **Full test run (this report, `test-run.json`)**: 585 files, 5934 tests, 5924 passed, 0 failed, 10 skipped. The earlier flaky `DemoPersonalizeProvider.test.tsx` failure did not occur in this run; it is not proven fixed. The coordinator reported lint 0 errors / 185 warnings and a successful `npm run build` for the merged tree; this report did not re-run them.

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

Only one repository was changed: `remix-new-editor`. Base for the scans is `origin/develop`. A port of the text layout work to OpenHiggsBolt is mentioned in matrix rows TXT-001..003 (earlier work); its repository result is not covered by this report.

## 12. Release (hand-written)

- Open the PR against `develop` (Netlify builds production from `develop`); never `main`. Not deployed by this work.
- Before opening: `npm run lint` (includes `check:docs`), `npm run build`, human review, Netlify deploy preview. Lint and build were run by the coordinator on the merged tree (0 errors / 185 warnings; build ok), not by this documentation step.
- No GitHub Actions were added; no entitlement/gating file changed (section 5).
