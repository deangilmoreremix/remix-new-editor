# Slice fx: effects audit, shapes and paths, Lottie (Phases 10-12)

Branch `claude/fx`. Details and numbers: `effects-export-matrix.md`; evidence in `evidence/fx/`; harness `harness/fx-*`.
Measured in Chromium 158 with @remotion/web-renderer 4.0.540 (preview vs real export, mean abs RGB difference).

## Implemented (UI -> saved setting -> composition -> preview -> export)
- Look: hue, grayscale, sepia, film grain, light leak (`@remotion/light-leaks`), all optional in `settings.look`. Controls in LookPanel.
- Bug fixed: Soft Masked Image exported with a hard edge (radial-gradient mask-image). Now a raster PNG mask (`softMask.ts`); parity 3.46 -> 0.46.
- Shapes (`settings.shapes`, 12 kinds, `@remotion/shapes` + `@remotion/paths`, evolvePath draw-in, progress bar, counter), ShapesPanel in Advanced Editing.
- Lottie (`settings.lotties`, `@remotion/lottie`), validation (size caps, no remote/expression/unsafe resources), LottiePanel in Advanced Editing.
- Real MP4 (150 frames, h264 1080p) decoded: counter, star draw and bar fill match the still export (mean diff ~1.2).

## Not done
- Shapes/Lottie are not in the layer list (no drag handles, keyframes, lock, placement awareness).
- CameraMotionBlur and Trail export correctly in probes but are not wired.
- Third-party Lottie features (gradients, masks, mattes, text, image layers) unverified; dotLottie unsupported.
- Preview-only and unchanged: viewer-cover backdrop blur; SVG filter:url(); radial-gradient masks. Unsupported: SVG data-URI masks.
- Multi-stop smooth gradients deviate; rim glow is weaker in export.
- The upstream design catalog was not audited; `LightLeak` is deprecated in 4.0.540 (the `lightLeak()` effect was not evaluated).
- The static (non-live) editor stage does not show light leaks or grain.
- The netlify/functions copy of shared code was not synced.
