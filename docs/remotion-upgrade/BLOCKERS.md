# Blockers and open items

1. **Cross-layer collisions.** With a very long business name the name's block (now fitted to the frame) still overlaps the headline stacked below it in the default layout (`evidence/long-169-after-export.png`). Needs collision-aware reflow (Phase 6): move/resize neighbours within lock and manual-placement rules. Not attempted.
2. **No MP4 decode / audio sync.** Only still-frame export (`captureCompositionFrame`) was compared. A full `renderMediaOnWeb` run with frame decoding and audio check was not done.
3. **No video source in the harness.** Overlays were verified over the placeholder frame, not over bright/dark/busy footage.
4. **`www.remotion.pro` is blocked by this sandbox's proxy** (Remotion licence telemetry); harmless to rendering but noisy in logs.
5. **Official Remotion docs** were not consulted in this session; feature classification is from installed type definitions and code usage only.
6. **`@remotion/rounded-text-box` is not installed** (not in `package.json`); adding it was out of scope.
7. **Playwright browser:** the repo's pinned Playwright cannot find its own Chromium here; the harness uses `/opt/pw-browsers/chromium` via `CHROMIUM_PATH`.
8. **Root `tsc -p tsconfig.json` is not usable** (pre-existing syntax errors in `packages/layout`, `packages/tokens`); the changed files were type-checked with a targeted `tsc` invocation instead.
