# Blockers and open items

1. **Cross-layer collisions - text/text resolved, other pairs not.** Stacked text collisions (a long name wrapping into the headline) are now reflowed by `preview/placement/textReflow.ts` (see `TEXT_ALIGNMENT_FIXES.md`). Captions vs layers and the CTA pill are handled (see `TEXT_ALIGNMENT_FIXES.md`), except when no clear height exists (e.g. 5-line captions in 9:16 next to three text layers). Text vs. logo/picture overlaps are reflowed automatically (see `TEXT_ALIGNMENT_FIXES.md`); the search is still the existing candidate scoring. Still open: balancing text/image columns, adaptive scrims and CTA repositioning, and reflow of end-card/captions against overlays.
2. **No MP4 decode / audio sync (now measured, see `audio-verification.md`; 9:16 five-line captions now shrink to fit, see `slice-avcap.md`).** Only still-frame export (`captureCompositionFrame`) was compared. A full `renderMediaOnWeb` run with frame decoding and audio check was not done.
3. **No video source in the harness.** Overlays were verified over the placeholder frame, not over bright/dark/busy footage.
4. **`www.remotion.pro` is blocked by this sandbox's proxy** (Remotion licence telemetry); harmless to rendering but noisy in logs.
5. **Official Remotion docs** were not consulted in this session; feature classification is from installed type definitions and code usage only.
6. **`@remotion/rounded-text-box` is not installed** (not in `package.json`); adding it was out of scope.
7. **Playwright browser:** the repo's pinned Playwright cannot find its own Chromium here; the harness uses `/opt/pw-browsers/chromium` via `CHROMIUM_PATH`.
8. **Root `tsc -p tsconfig.json` is not usable** (pre-existing syntax errors in `packages/layout`, `packages/tokens`); the changed files were type-checked with a targeted `tsc` invocation instead.


**Update:** a real H.264/AAC MP4 export has now been rendered and decoded (see `EXPORT_VERIFICATION.md`). Still unverified: audio sync with real audio, WebM/GIF, codec options, batch, cancel/cleanup.
