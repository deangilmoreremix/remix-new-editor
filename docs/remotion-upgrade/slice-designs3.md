# Slice designs3: residual preview-vs-export differences, headline caps, animated WebP, thumbnails of every card, FX-011 test, audit re-run

Branch `worktree-agent-a2c1d18c87c806e3e` (based on `claude/remotion-upgrade-phase2-179740952425031`). Remotion stays at 4.0.540. No AI or paid calls, no new GitHub Actions. Everything that changes the export is selected by `useWebExportCompat()` (export only) except the animated-picture component, which is used in the preview too (it is the same component for both, so they agree).

## 1. Preview vs export differences (26 designs at 1.08 to 3.11%)

Method: `harness/tplfix-compare.mjs all --n 12 --span full` (new `--span full` option: 12 frames over the WHOLE clip, entrance / settled / exit), real preview screenshot vs real `captureCompositionFrame`, 146 designs, 16:9. Result after the changes: **0 designs above 5%, 7 above 2%, 16 above 1%** (before, same method: 1 above 5%, 32 above 1%); 0 capture errors. Per-design maxima: `evidence/designs3/compare-all-full12-after.json`. Details and the proven causes: `BROWSER_RENDERER_COMPAT.md`, section "Slice designs3".

Fixed (cause proven in Chromium): scramble-text 3.07 to 0.26 (scoped `span` rule also resized the label because the renderer wraps text nodes in spans), rve-title-split 3.28 to 0.82 (no shadow for a transparent text colour: blurred glow copy in the export), and one general cause for about 25 designs: **text inside an element with opacity below 1 is drawn at full strength by the renderer**. `ExportOpacityGroups` (export only) adds the group marker to every faded element: rve-photo-stack 8.63 to 0.26, brito-promo 4.74 to 0.61, parallax-pan 3.52 to 0.42, kinetic-word-stack 2.77 to 0.33, brito-captioned-short 1.52 to 0.19, lib-lt-accent-underline 1.57 to 0.30, particle-snow 2.22 to 0.41 and others. Two designs got worse with it (promo-cta, lower-third) and are opted out (`OPACITY_GROUPS_OPT_OUT`, measured).

Documented, not fixed (16 designs still at 1.09 to 3.03%): see the list and what is known about each in `BROWSER_RENDERER_COMPAT.md`. camera-shake (3.03) cause not identified (not a shift); rve-image-comparison-slider shows a different label in the export; blur extent differs for pulsing-text, brito-logo-intro, logo-blur-reveal. Sampling is 12 frames, not every frame.

## 2. Headline caps

social-reel and gradient-text-sweep (and scene-gradient-text-sweep): cap 48, editor slot `maxLength` 48 (shatter-reveal's slot `maxLength` was still 28; now 48). rve-floating-bubble-text: type shrinks to fit up to 48 characters (min 2.2 rem, two lines). Verified in real export stills with "Same-day repairs you can trust" (30 characters): shown in full in all four, plus `webExportVariants.test.tsx` (39-character headline). Found on the way: social-reel drew an invented "318" comment count in the export (the renderer ignores `visibility: hidden`); fixed.

## 3. Animated WebP

Defect confirmed and fixed. `preview/ExactAnimatedImage.tsx` replaces Remotion's `AnimatedImage` in the composition: it decodes with WebCodecs `ImageDecoder`, keeps every frame as a bitmap with its start and duration, and draws the frame that CONTAINS the current time (loops over the total duration) on a canvas, holding each render with `delayRender`. Falls back to Remotion's `AnimatedImage` when `ImageDecoder` is missing, the picture has more than 400 frames or more than 160 M pixels in total. Pure helpers are unit-tested (`exactAnimatedImage.test.ts`).

Verified in a real exported MP4 (`harness/ml/webp-unequal.mjs`, fixture `harness/fixtures/vl-unequal.webp`: red 1.5 s, blue 0.5 s, green 1.0 s, loop 3.0 s; decoder timeline confirmed in Chromium; MP4 sampled every 0.1 s at t+0.05 s with ffmpeg):

- expected `RRRRRRRRRRRRRRRBBBBBGGGGGGGGGGRRRRRRRRRRRRRRRBBBB`
- Remotion `AnimatedImage` (control, same harness): `-RRRRRRBBBBBBBBBBGGGGGGGGGGGGGRRRRRRRBBBBBBBBBBGG`, **22 of 49 samples wrong** (red 0.7 s instead of 1.5 s, blue 1.0 s instead of 0.5 s)
- `ExactAnimatedImage`: `-RRRRRRRRRRRRRRBBBBBGGGGGGGGGGRRRRRRRRRRRRRRRBBBB`, **1 of 49 wrong** (the first sample at 0.05 s, which is the picture's reveal fade-in). Evidence: `evidence/designs3/webp-unequal-*.json`.

Not verified: GIFs with unequal durations through the new component (same code path, not run), pictures above the frame/pixel caps (fall back to Remotion's component, so the half-length defect remains there), browsers without `ImageDecoder` (the export is already gated on WebCodecs).

## 4. Thumbnails of every registered design (pixel level)

`harness/thumb-pixels.mjs --count all` on the real `DesignGallery`: overlay 134 of 134 cards non-blank and animating on hover, intro 146 of 146, outro 146 of 146 (intro/outro include the 12 scenes); none blank, none still. See `TEMPLATE_VERIFICATION_MATRIX.md` for the criteria. Data: `evidence/designs3/thumb-pixels-*.json`. Nothing needed fixing.

## 5. FX-011 unit test

`guided/__tests__/staticLookFx.test.tsx` (5 tests): nothing rendered without grain or leak, grain alone on frame 0 with only grain passed to the Player, the leak frozen on the middle of its window and the Player remounted when the leak moves, clamping and minimum duration, `aria-hidden` and `pointer-events: none`. The Player is mocked with a probe; the real draw was measured earlier in the harness page (layers slice).

## 6. Template audit (1752 cases)

Re-run: **1689 pass, 0 fail, 63 blocked** (372 s). `TEMPLATE_VERIFICATION_MATRIX.md/.json` regenerated (the designs2 and designs3 sections kept in the .md by hand because the generator does not know them). The 63 blocked = 21 design x aspect pairs x 3 data sizes, nine designs whose own `aspectRatios` exclude 9:16 / 4:5 (and 1:1 for three). Unblock attempt: the nine designs rendered in the three shapes with the check bypassed temporarily: 80 of 81 pass the audit, parity at most 0.78%, but the stills show clipped or letterboxed layouts, so they were NOT unblocked (reasons per design in the matrix, `evidence/designs3/blocked-9x16-experiment.png`, `blocked-aspects-experiment.json`).

## Proposed matrix row changes (coordinator applies; I did not touch `matrix-rows.json`)

- **FX-011**: IMPLEMENTED to UNIT_VERIFIED. `unitTests: staticLookFx.test.tsx` (5 passed). Remaining limitation: the test mocks the Player; the pixels were measured in the harness page only.
- **MED-012** (animated WebP decode): NOT_STARTED to EXPORT_VERIFIED. source `preview/ExactAnimatedImage.tsx`, tests `exactAnimatedImage.test.ts`, evidence `evidence/designs3/webp-unequal-exact.json; evidence/designs3/webp-unequal-remotion-AnimatedImage.json`. Remaining: unequal-duration GIF not run; caps and fallback described above.
- **MED-009** (GIF with AnimatedImage): keep EXPORT_VERIFIED, note: now drawn by `ExactAnimatedImage` (frame containing the time).
- New row suggestion `EXP-xxx` "Faded elements composite as a group in the export (ExportOpacityGroups)": EXPORT_VERIFIED, source `templates/designs/webExportCompat/ExportOpacityGroups.tsx`, tests `exportOpacityGroups.test.tsx`, evidence `evidence/designs3/compare-all-full12-after.json`; limitation: promo-cta and lower-third opted out; 16 designs remain above 1%.
- Any row quoting "26 designs above 1%" or "28-character headline caps remain": update to the numbers above.

## NOT done

- 16 designs remain between 1.09% and 3.03% (listed, causes known for some, unknown for camera-shake); 12 frames per design only.
- The 63 blocked cases stay blocked (needs per-design vertical layouts).
- GIF with unequal frame durations not run through the new component; very large animations fall back to Remotion's component.
- No push, no PR.
