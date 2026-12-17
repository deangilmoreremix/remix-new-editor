# Implementation tracker

Status vocabulary as in the brief (NOT_STARTED, AUDITED, IMPLEMENTED, UNIT_VERIFIED, BROWSER_VERIFIED, EXPORT_VERIFIED, BLOCKED). Counts are the matrix rows per phase from `REMOTION_FEATURE_MATRIX.json`; machine check: `node docs/remotion-upgrade/validate-matrix.mjs`. Open items: `BLOCKERS.md`. "Complete" is not claimed for any phase that has a NOT DONE item.

| Phase | Status | Evidence pointer |
|---|---|---|
| 0 Baseline audit and reproduction | Done for text pipeline (AUDITED) | `BASELINE_AUDIT.md`, `TEXT_ALIGNMENT_ROOT_CAUSES.md`, `evidence/baseline-dom-report.json`. No source-video flow in baseline. |
| 1 Official feature inventory / per-API audit | Done from installed .d.ts; docs review BLOCKED | `REMOTION_API_AUDIT.md`, `api-audit.json`, `slice-cert.md`; INV-002 BLOCKED (remotion.dev unreachable) |
| 2 Shared text layout engine | EXPORT_VERIFIED (still) | `TEXT_ALIGNMENT_FIXES.md`, TXT-001..007; official fitText not called |
| 3 Alignment and typography controls | Mostly EXPORT_VERIFIED; TYP-009 NOT_STARTED | `slice-typo.md`, `evidence/typography/`; saved text styles, justified box open |
| 4 Fonts and multilingual | Partly (BROWSER/UNIT); FONT-003 NOT_STARTED | FONT-001..003, `evidence/rtl-*`, `evidence/cjk-*` |
| 5 Business layout | EXPORT_VERIFIED (still) | `slice-biz.md`, BIZ-002..005, `evidence/biz/` |
| 6 Collision and layout quality | EXPORT_VERIFIED text/picture/caption; score UI UNIT_VERIFIED (jsdom only) | `TEXT_ALIGNMENT_FIXES.md`, `slice-avcap.md`, `slice-biz.md`, `slice-layers.md`, COL-001..007 |
| 7 Responsive / aspect ratios | 16:9, 9:16, 1:1, 4:5 done; 4:3 and 21:9 NOT_STARTED | ASP-001..004, `EXPORT_VERIFICATION.md` |
| 8 Animation | EXPORT_VERIFIED (still frames) | `slice-motion.md`, `animation-transition-matrix.md`, `evidence/motion/`, ANI-001..005 |
| 9 Transitions | Scene transitions EXPORT_VERIFIED; designs BROWSER_VERIFIED with 5 known mismatches; 3D BLOCKED | `slice-motion.md`, TRN-001..003 |
| 10 Effects and looks | Mostly EXPORT_VERIFIED; FX-010 NOT_STARTED | `slice-fx.md`, `effects-export-matrix.md`, `slice-layers.md`, FX-001..011 |
| 11 Shapes and paths | EXPORT_VERIFIED draw; layer integration BROWSER_VERIFIED (harness page) | `slice-fx.md`, `slice-layers.md`, SHP-001..004 |
| 12 Lottie | Import/render verified for one sample; layer item BROWSER_VERIFIED; third-party features NOT_STARTED | LOT-001..004 |
| 13 Media | UNIT_VERIFIED only | MED-001..003; no real footage |
| 14 Audio | EXPORT_VERIFIED (tone based); real-audio sync NOT_STARTED; audible playback BLOCKED | `audio-verification.md`, `slice-avcap.md`, AUD-001..008 |
| 15 Captions | EXPORT_VERIFIED plain captions; Studio maxLines NOT_STARTED | `slice-avcap.md`, CAPT-001..009 |
| 16 Template catalog | BROWSER_VERIFIED audit, 37 failing cases remain | `TEMPLATE_VERIFICATION_MATRIX.md`, `slice-catbatch.md`, CAT-001..003 |
| 17 Workflow integration | NOT DONE | WF-001 NOT_STARTED; no slice covered it |
| 18 Batch | Engine EXPORT_VERIFIED; UI NOT_STARTED | `PERFORMANCE_REPORT.md`, `slice-catbatch.md`, BAT-001..004 |
| 19 Export parity | EXPORT_VERIFIED (still + MP4) | `EXPORT_VERIFICATION.md`, EXP-001, EXP-002 |
| 20 Export enhancements | Formats EXPORT_VERIFIED; resolution UI, GIF/WebP/JPEG NOT_STARTED | `EXPORT_VERIFICATION.md`, `BROWSER_COMPATIBILITY_MATRIX.md`, EXP-003..007 |
| 21 Performance | Measured (single runs, indicative) | `PERFORMANCE_REPORT.md`, PERF-001, PERF-002 |
| 22 Compatibility | Back-compat corpus and scans UNIT_VERIFIED; CMP-003 AUDITED (regex scan) | `slice-cert.md`, `compat-scan.json`, CMP-001..004 |
| 23 Testing | IMPLEMENTED: unit tests + real-browser harness | `test-run.json`, CERT-001, CERT-002 |
| 24 Certification tooling | IMPLEMENTED | CERT-003, `build-matrix.mjs`, `build-final-report.mjs` |
| 25 Browser compatibility / certification | Chromium only; Firefox and Safari BLOCKED | `BROWSER_COMPATIBILITY_MATRIX.md`, CERT-004 |

Not started anywhere in the repo as a product feature: overlay batch UI, resolution picker UI, 4:3/21:9, workflow integration (Phase 17). Not deployed.
