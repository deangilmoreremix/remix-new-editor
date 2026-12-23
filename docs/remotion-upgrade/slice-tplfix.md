# Slice tplfix: catalog failures and export parity (spec Phases 16 and 19)

Base: origin/develop 8b7e6988f. Remotion 4.0.540, no version change. Verified in real Chromium (harness vite on port 5312).

## Implemented
- Audit (`harness/audit.tsx`, `audit-templates.mjs`, `build-template-matrix.mjs`): fragment/slat grouping (copies of one line drawn through two or more clipping windows count as one line), per-design sample-frame hints (shatter settled, blinds early, countdowns late), declared exceptions (community-chat, listed and counted), NEW token-substitution check, NEW gallery check per slot (real `DesignGallery`): "appears in the correct selector" and "thumbnail renders".
- Code fix `rve-popping-text`: headline fits the frame width (`poppingFontSizePx`), the old `rveMaxChars` underestimated the row by about 40%.
- Export-only variants chosen by `useWebExportCompat()` (true only in the web renderer): `rve-blinds-transition`, `card-flip-transition`, `flip-page-transition`, `rve-card-flip`, `rve-film-burn`, `transition-circle-wipe` (`templates/designs/webExportCompat/`). Preview markup, timing, colours and all ids unchanged.
- `BROWSER_RENDERER_COMPAT.md` (Phase 19 table with probes), `TEMPLATE_VERIFICATION_MATRIX.md/.json` (before/after), `animation-transition-matrix.md` section 5a.
- Tests: `webExportCompat.test.ts`, `webExportVariants.test.tsx`, `guided/__tests__/designSelector.test.ts`.

## Results
- Audit, 1752 cases: before 1652 pass / 37 fail / 63 blocked; after 1689 / 0 / 63 (plus 316 warnings). Honest split of the 37: 3 (rve-popping-text) fixed in code; 30 (shatter-reveal 12, scene-shatter-reveal 12, rve-blinds-transition 6) were audit mis-measurements of by-design clipping, corrected in the audit, not design code; 4 (community-chat) are declared exceptions. The "after" run also adds the token check, so it is not like-for-like.
- Gallery: overlay 134 cards, intro 146, outro 146; 0 wrong/missing selector entries, 0 thumbnails not rendering (DOM check, not a pixel comparison).
- Five reported transitions, preview vs export (max % differing pixels, 16:9): card-flip 97.7 to 0.43 (frames 49-52 up to 10), flip-page 27 to 0.4 (frames 58-72 up to 14), rve-card-flip 99.99 to 0.44 (frame 28 11.9), rve-film-burn 92 to 0.35, circle-wipe 100 to 0.11. rve-blinds 36 to 2.54.
- Evidence: `evidence/tplfix/` (transitions-before-after.jpg, compat-probes, compare-reports, audit raw before, audit-reclassified stills).

## NOT done
- Residual near-edge-on frames of the flip transitions (renderer cannot draw them at the design perspective; perspective weakened).
- 19 designs still above 5% preview-vs-export (list and causes in `BROWSER_RENDERER_COMPAT.md`); spotlight/iris cause known but variant not built; others not investigated.
- No automatic flattened fallback for ink-spread (SVG filter), community-chat.
- Observed, not changed: shatter-reveal truncates a 30-character headline to "can tr..." at its settled frame.
- Thumbnails are checked by DOM content, not pixels; token check is by prefix.
