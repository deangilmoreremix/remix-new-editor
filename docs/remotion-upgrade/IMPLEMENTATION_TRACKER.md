# Implementation tracker

Status vocabulary as in the brief. Only rows with evidence are above AUDITED. Machine-checked claims: `REMOTION_FEATURE_MATRIX.json` + `node docs/remotion-upgrade/validate-matrix.mjs`.

| Phase | Status | Notes |
|---|---|---|
| 0 Baseline audit/reproduction | **Partly done** | Text pipeline reproduced in real Chromium (preview + export still). Source-video flow, MP4, audio, batch not run. |
| 1 Official feature inventory | **Partly done** | Installed versions and usage audited (matrix PKG rows). Official docs were not fetched (no outbound access to remotion.dev from this environment was attempted/verified). |
| 2 Shared layout engine | **IMPLEMENTED, EXPORT_VERIFIED (still)** | See `TEXT_ALIGNMENT_FIXES.md`. Missing inputs: rotation-aware layout, anchors, padding, safe-area result field, text direction override. |
| 3 Alignment/typography controls | **Partly** | Horizontal, vertical, max lines. Not done: anchors, spacing, case, outline/shadow/background/gradient, align/distribute/snap/match actions. |
| 4 Fonts/multilingual | **Partly** | Cache invalidation on load; RTL direction; CJK wrapping unit-tested and DOM-checked. Not done: font-loading APIs, per-language export verification (Arabic shaping, Hindi, Korean, emoji in export). |
| 5 Business layout | **Partly** | End card and text layers fit. Duplicate-text handling pre-existed. |
| 6 Collision/quality | **Partly** | Measured geometry feeds quality checks. Text/text and text-vs-picture/logo collision reflow (ink-box based), CTA pill geometry/fitting and caption clearance IMPLEMENTED + browser-verified (still export). Not done: score/apply-all UI, contrast/scrim/caption/CTA corrections, animation-aware geometry. See `BLOCKERS.md`. |
| 7 Responsive/aspect ratios | **Partly** | 16:9 and 9:16 exercised; 1:1, 4:5, 4:3, 21:9 not. |
| 8–16 animation, transitions, effects, shapes/paths, Lottie, media, audio, captions (beyond placement fix), catalog | **NOT_STARTED** | |
| 18 Batch | **NOT_STARTED** | |
| 19/20 Export parity/enhancements | **Partly** | Still-frame preview≈export checked (`evidence/preview-vs-export-parity.txt`). No MP4 decode. |
| 21 Performance | **Partly** | Layout timing measured (`PERFORMANCE_REPORT.md`). |
| 22 Compatibility | **Partly** | Full personalization suite (532 files / 5,463 tests) passes. No saved-project migration needed (optional fields). |
| 23–25 Testing/certification | **Partly** | New unit tests, real-browser harness, matrix validator. |


**Phase 1:** package-level classification DONE (`REMOTION_FEATURE_MATRIX.md`, `audit-packages.mjs`, `package-usage.json`). Per-API classification and the docs review (remotion.dev) are NOT done.

**Update (slice cert):** Phase 1 per-API classification DONE (`REMOTION_API_AUDIT.md`, `audit-apis.mjs`); the online docs are still not reviewed (remotion.dev unreachable). Phase 22 back-compat corpus test and gating/network scans DONE (`slice-cert.md`). The capability matrix is now 113 rows generated from `matrix-rows.json` (`build-matrix.mjs`).
