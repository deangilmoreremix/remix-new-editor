# Slice final42 (export only): text-shadow residual; Blink-rule items not reached

Port 5483, real Chromium, preview vs `captureCompositionFrame`, whole-frame mismatch (summed RGB diff > 40). Evidence: `evidence/final42/`.

## Done: item 7, translucent / shadowed text residual (two separate causes found)
1. `textShadowAlpha.ts`: a CSS `text-shadow: 0 0 0 colour` (zero blur, zero offset; kinetic-word-stack draws this on every word when not flashing) is not drawn by a canvas, but Chromium paints a same-shape glyph under the text which darkens the anti-aliased edge. `isShadowPass` now accepts it, so the shifted-back shadow pass casts it. kinetic-word-stack 16:9 0.27 -> 0.15 (f75/f112 now 0), 9:16 0.34 -> 0.02; scene-kinetic-word-stack 9:16 0.60 -> 0.25.
2. gradient-text-sweep: the earlier export approximated the accent glow over a `background-clip: text` gradient with a flat 18 % colour mix. A browser paints the text-shadow over the gradient glyphs (interior tinted by the blurred coverage). The export glow copy is now painted OVER the headline and the mix is gone (edited upstream file, hash re-pinned). scene-gradient-text-sweep 9:16 0.45 -> 0.25, 16:9 0.11 -> 0.03; gradient-text-sweep 0.11 -> 0.03 (9:16), 0.16 (16:9 f18).
3. shatter-reveal (0.45 / 0.36) is NOT a text cause: the diff is the anti-aliased edge of rotated translucent shards. Not fixed.

## Regression
Default masonry (`harness/q42-masonry-gate.sh`), worst frame: 16:9 0.94, 9:16 0.74, 1:1 0.98, 4:5 0.89, 4:3 1.00, 21:9 0.94. 4:3 is above 0.98; it was 1.00 before this slice (final38) and nothing here touches masonry. eslint --quiet clean on changed files; vitest templates + preview: 160 files, 2278 passed.

## NOT done (not started, out of time and disk: the shared disk fell to 3 GB)
Items 1 (card border+shadow), 2 (tiled hard-edge gradients), 3 (dotted), 4 (card mix-blend-mode), 5 (url() 1:1 checker), 6 (camera-shake 21:9 f37). Causes unchanged from slice-final38 / final39 / BLOCKERS Round 15. No 146-design sweep was run.
