# Slice docsapi: docs review, per-API audit, Phase 1 + 19 matrix rows

Full findings: `REMOTION_DOCS_REVIEW.md`. Docs = the 31 pages the coordinator fetched (Remotion 4.0.550, text files outside the repo); install = 4.0.540, not upgraded.

## Implemented
- `REMOTION_DOCS_REVIEW.md`: version differences after 4.0.540; layout-utils signatures and a 21-string comparison; web-renderer limitations vs our probes (agreements, 3 version-dependent contradictions, gaps); licensing (key source, free-license, telemetry behaviour when blocked); transitions presentations list; effects / light leaks / motion blur; other pages.
- Audit: `audit-apis-overrides.json` + `audit-apis.mjs` re-run, `REMOTION_API_AUDIT.md` and `api-audit.json` regenerated. `unsupported-web-renderer` went from 0 to 7 (remotion `OffthreadVideo`, `Html5Video`, `Video`, `Html5Audio`, `Audio`, `getInputProps`; `@remotion/motion-blur` `HtmlInCanvasMotionBlur`), each note cites its docs file. Notes added for `CameraMotionBlur`, `Trail`, `LightLeak`, `@remotion/effects` `lightLeak`, `HtmlInCanvas`, `crossZoom`, `blurSlide`, the three layout-utils functions and every `@remotion/whisper-web` export (deprecated).
- Matrix: Phase 1 rows INV-001, INV-002 (BLOCKED to IMPLEMENTED), PKG-003/004/009/010/011/012, FX-004, FX-010, EXP-008 updated; new rows INV-003, INV-004 (BROWSER_VERIFIED, evidence files), INV-005, EXP-009. `build-matrix.mjs` + `validate-matrix.mjs`: 174 rows, ok.
- One comment-only code fix: `apps/motion-director/webRenderer.ts` claimed a missing key suppresses the telemetry POST and named `NEXT_PUBLIC_REMOTION_LICENSE_KEY` (read nowhere). Corrected from the installed source; no behaviour change.

## Verified how (Chromium 158, headless, `/opt/pw-browsers/chromium`)
- `harness/layoutcmp.{html,tsx,mjs}` -> `evidence/docsapi/layout-compare.json`: `layoutText` vs `fitTextOnNLines`/`fitText` on 21 strings, each result re-measured in the DOM: identical on 12, official worse on 6, 1 neutral, official better at forcing a fit on 2. **Decision: `layoutText` not replaced** (official is not equal-or-better, not a drop-in), so no output changed.
- New probes in `harness/fx-probes.tsx` (additive), run with `fxrun.mjs probes` + `fxcompare.py`: `lightLeak()` on `<Solid>` and `blur()` on `<HtmlInCanvas>` export at parity 0.00 (`evidence/docsapi/probes/`); `crossZoom()` / `blurSlide()` transitions mid-way parity 0.00; `HtmlInCanvasMotionBlur` exports the box unblurred, no failure (`evidence/docsapi/probes2/`).
- Installed source greps (cited in the review) for what 4.0.540 does and does not implement.

## NOT done
- No Firefox/WebKit; no re-probe at 4.0.550 (no upgrade); no full MP4 with effects or HTML-in-canvas transitions; effects, `lightLeak()` migration and extra transitions not wired into the product.
- License eligibility criteria and which license class fits end-user personalized videos are not in the fetched pages and not decided.
- `npm run lint` / build were not run for the whole repo (docs + one comment change); the targeted checks are listed in the final message.
