# Slice final11: shatter designs residual cause, endCardLogoDelay in a real MP4

Evidence in `evidence/final11/`. Harness: `harness/mp4endcard.mjs` (new), `harness/main.tsx` (Case gets optional `audioUrl`), `harness/vite.agent.config.mjs` (new). Measured in real Chromium from this tree; no product code changed.

## Harness finding
A harness vite started from a worktree whose `node_modules` is a symlink shares the main checkout's `node_modules/.vite` cache with other agents; the web renderer then failed every still with `Cannot read properties of null (reading 'collectAssets')` (duplicate remotion in the pre-bundled deps). `vite.agent.config.mjs` wraps the harness config with a private `cacheDir`; with it `tplfix-compare.mjs` works.

## Task A: shatter-reveal and scene-shatter-reveal: NOT brought under 1.0%
Reproduced with `tplfix-compare.mjs <id> --n 12 --span full`, one design at a time:
- shatter-reveal: 6:0.09 19:0.81 31:0.93 43:1.09 then 0.02 or lower (worst 1.09% at frame 43).
- scene-shatter-reveal: 34:1.27 (others 0.37 to 0.53); frame 43: 1.39.

Where the difference is (frame 43 of shatter-reveal, 22701 differing px): 18518 px (82%) are inside the headline's box, i.e. glyph edges inside the rotated fragments; only 4183 px are fragment edges. In 18622 of the 22701 pixels the export is brighter than the preview: rotated white glyph edges are slightly heavier in the export (`evidence/final11/shatter-f43-glyph-zoom-preview-vs-export.png`, mask `shatter-f43-diff.png`). So the earlier conclusion (clip edge) is only the smaller part; the larger part is rotated text rasterisation.

Variants tried on the real designs (temporary switch in `ShatterReveal.tsx`, export only, reverted; mismatch % at frames 31 / 34 / 43):
| Variant | shatter-reveal | scene-shatter-reveal |
| --- | --- | --- |
| current | 0.93 / 0.97 / 1.09 | 1.23 / 1.27 / 1.39 |
| `clip-path: inset(0)` instead of `overflow:hidden` | 0.93 / 0.97 / 1.10 | 1.23 / 1.27 / 1.39 |
| separate blurred shadow copy while fragments move too | not better: 0.98 / 1.11 (34 / 43) | 1.28 / 1.43 |
| no text-shadow while moving | 3.09 / 4.17 (34 / 43) | 4.57 / 5.79 |
| svg `<text>` title | my placement was wrong (14% to 25%), not usable as tried |  |

Isolated probe (6 rotated fragments with the same structure, solid tile, text; `htmlprobe` export vs browser, mismatch % of the 640x360 frame): overflow 0.84, no clip 0.93, `mask-image` 1.17, `will-change:transform` 1.05, `translateZ(0)` 1.12, `text-rendering:geometricPrecision` 1.33, `clip-path` 0.78, svg `<text>` 0.70. A mask is worse than the overflow clip; no CSS variant removes the difference, because it comes from how the renderer rasterises any rotated content. Not tried: pre-rasterising each fragment to a canvas (the renderer would still resample the rotated bitmap, and the preview, which must not change, would differ from it by construction). The designs stay WEAK at 1.09% and 1.27% (worst frame, 12 frames over the whole clip); settled frames are 0.02% and 0.37%.

## Task B: endCardLogoDelay in a real MP4: verified
Numbers in `EXPORT_VERIFICATION.md`, section "End-card logo delay in a real full MP4". Delay 0 and 2 MP4s: both 150 frames, 5.000 s video, 5.013 s AAC, identical audio level (-21.1 dB mean), full decode ok. At ghost frame 109 the card logo is at 0.33 of full level without the delay and 0.04 with it, in preview, still and MP4 alike (MP4 within 0.1 to 6.7 levels of the preview across frames 104 to 121; no frame offset).

## Proposed matrix row changes (not applied)
- Text designs shatter-reveal / scene-shatter-reveal: stay WEAK; restate the cause as "rotated glyph and fragment edges are rasterised slightly heavier by the web renderer (82% of mismatch pixels are glyph edges); clip type (overflow, clip-path, mask) makes no difference".
- End-card ghost / `endCardLogoDelay`: "verified in 50 still frames" becomes "verified in a full decoded MP4 (frames 104 to 121, audio and video length unchanged)".

## Not done
Shatter designs under 1.0%; Firefox, WebKit, Safari; other frame rates and aspect ratios for the MP4 check; real source video; listening to audio.
