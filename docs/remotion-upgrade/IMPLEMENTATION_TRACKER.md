# Implementation tracker

Status vocabulary as in the brief (NOT_STARTED, AUDITED, IMPLEMENTED, UNIT_VERIFIED, BROWSER_VERIFIED, EXPORT_VERIFIED, BLOCKED). Counts are the matrix rows per phase from `REMOTION_FEATURE_MATRIX.json`; machine check: `node docs/remotion-upgrade/validate-matrix.mjs`. Open items: `BLOCKERS.md`. "Complete" is not claimed for any phase that has a NOT DONE item.

| Phase | Status | Evidence pointer |
|---|---|---|
| 0 Baseline audit and reproduction | Done for text pipeline (AUDITED) | `BASELINE_AUDIT.md`, `TEXT_ALIGNMENT_ROOT_CAUSES.md`, `evidence/baseline-dom-report.json`. No source-video flow in baseline. |
| 1 Official feature inventory / per-API audit | Done from installed .d.ts; docs review BLOCKED | `REMOTION_API_AUDIT.md`, `api-audit.json`, `slice-cert.md`; INV-002 BLOCKED (remotion.dev unreachable) |
| 2 Shared text layout engine | EXPORT_VERIFIED (still) | `TEXT_ALIGNMENT_FIXES.md`, TXT-001..007; official fitText not called |
| 3 Alignment and typography controls | Mostly EXPORT_VERIFIED; TYP-009 NOT_STARTED | `slice-typo.md`, `evidence/typography/`; saved text styles, justified box open |
| 4 Fonts and multilingual | EXPORT_VERIFIED for 15 scripts + mixed direction + emoji + combining marks (114/114 export-still cases, host fonts, this machine only); mixed-direction defect fixed; other scripts not run | `MULTILINGUAL_VERIFICATION.md`, `slice-media.md`, FONT-001..003, ML-001..018, `evidence/ml/` |
| 5 Business layout | EXPORT_VERIFIED (still) | `slice-biz.md`, BIZ-002..005, `evidence/biz/` |
| 6 Collision and layout quality | EXPORT_VERIFIED text/picture/caption; score UI UNIT_VERIFIED (jsdom only) | `TEXT_ALIGNMENT_FIXES.md`, `slice-avcap.md`, `slice-biz.md`, `slice-layers.md`, COL-001..007 |
| 7 Responsive / aspect ratios | 16:9, 9:16, 1:1, 4:5, 4:3 (1440x1080) and 21:9 (2520x1080) EXPORT_VERIFIED; wide shapes not in the export-all bundle | ASP-001..004, `WORKFLOW_VERIFICATION.md`, `slice-journey.md`, `evidence/journey/` |
| 8 Animation | EXPORT_VERIFIED (still frames) | `slice-motion.md`, `animation-transition-matrix.md`, `evidence/motion/`, ANI-001..005 |
| 9 Transitions | Scene transitions EXPORT_VERIFIED; the 5 mismatching transition designs fixed (export-only variants, EXPORT_VERIFIED); 3D scene transitions BLOCKED; near-edge-on flip frames still differ | `slice-motion.md`, `slice-tplfix.md`, `animation-transition-matrix.md` 5a, TRN-001..004 |
| 10 Effects and looks | Mostly EXPORT_VERIFIED; FX-010 NOT_STARTED | `slice-fx.md`, `effects-export-matrix.md`, `slice-layers.md`, FX-001..011 |
| 11 Shapes and paths | EXPORT_VERIFIED draw; layer integration BROWSER_VERIFIED (harness page) | `slice-fx.md`, `slice-layers.md`, SHP-001..004 |
| 12 Lottie | Import/render verified for one sample; layer item BROWSER_VERIFIED; third-party features NOT_STARTED | LOT-001..004 |
| 13 Media | Trim, speed, freeze, flip, Ken Burns, focal point, GIF, fit/masks EXPORT_VERIFIED (fixture clip, not real footage); multiple video layers, cuts, animated WebP NOT_STARTED; background removal BLOCKED | `slice-media.md`, `media-matrix.md`, MED-001..013, `evidence/media/` |
| 14 Audio | EXPORT_VERIFIED (tone based); source clip's own audio sync through the real modal EXPORT_VERIFIED (synthetic click track); real voice / lip sync NOT_STARTED; audible playback BLOCKED | `audio-verification.md`, `slice-avcap.md`, `WORKFLOW_VERIFICATION.md`, AUD-001..009 |
| 15 Captions | EXPORT_VERIFIED plain captions; Studio maxLines NOT_STARTED | `slice-avcap.md`, CAPT-001..009 |
| 16 Template catalog | BROWSER_VERIFIED audit: 1689 pass / 0 fail / 63 blocked (1752 cases); token and gallery checks added; 19 designs still >5% preview-vs-export | `TEMPLATE_VERIFICATION_MATRIX.md`, `slice-catbatch.md`, `slice-tplfix.md`, CAT-001..005 |
| 17 Workflow integration | Simple Mode journey and Advanced-then-Simple journey EXPORT_VERIFIED (6 runs); Advanced now has a no-AI render and download control (slice `exportui`, real Chromium, MP4 decodes, 0 AI requests) | `WORKFLOW_VERIFICATION.md`, `slice-journey.md`, `slice-exportui.md`, WF-001..003, `evidence/journey/`, `evidence/exportui/` |
| 18 Batch | Engine and UI panel EXPORT_VERIFIED (4 contacts in real Chromium); failure and retry-of-failed jsdom only | `PERFORMANCE_REPORT.md`, `slice-catbatch.md`, `slice-journey.md`, BAT-001..005 |
| 19 Export parity | EXPORT_VERIFIED (still + MP4); web-renderer compatibility table with probes BROWSER_VERIFIED | `EXPORT_VERIFICATION.md`, `BROWSER_RENDERER_COMPAT.md`, EXP-001, EXP-002, EXP-008 |
| 20 Export enhancements | Formats EXPORT_VERIFIED (incl. 4:3 and 21:9 at 720p/1080p); resolution UI, GIF/WebP/JPEG NOT_STARTED | `EXPORT_VERIFICATION.md`, `BROWSER_COMPATIBILITY_MATRIX.md`, EXP-003..007 |
| 21 Performance | Measured (single runs, indicative) | `PERFORMANCE_REPORT.md`, PERF-001, PERF-002 |
| 22 Compatibility | Back-compat corpus and scans UNIT_VERIFIED; CMP-003 AUDITED (regex scan) | `slice-cert.md`, `compat-scan.json`, CMP-001..004 |
| 23 Testing | IMPLEMENTED: unit tests + real-browser harness | `test-run.json`, CERT-001, CERT-002 |
| 24 Certification tooling | IMPLEMENTED | CERT-003, `build-matrix.mjs`, `build-final-report.mjs` |
| 25 Browser compatibility / certification | Chromium only; Firefox and WebKit not installed in `/opt/pw-browsers`, BLOCKED | `BROWSER_COMPATIBILITY_MATRIX.md`, CERT-004 |

Not started anywhere in the repo as a product feature: animated GIF/WebP as a final export, multiple video layers, cuts, animated WebP decode, real voice / lip-sync check. (Resolution/FPS/format/quality UI, JPEG still and the Advanced render control landed in slice `exportui`.) Not deployed.
