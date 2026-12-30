# Merge resolution log: develop (02d0c9def) + Remotion phase 2 branch (6ad9509b9)

## Why a plain `git merge` shows 73 conflicts

PR 578 was squash-merged into develop. A plain merge uses the old fork point as base, so every file the squash brought in looks added on both sides. The branch commit whose content equals the squash is `48661f968` (its blobs match develop's squash for the files checked). The merge tree was built with `git merge-tree --write-tree --merge-base=48661f968 origin/develop <branch>` (4 real conflicts), then committed with two parents (develop and the branch head). History therefore records both parents; only the base used for the content merge was chosen by hand.

## Real conflicts and what was kept

| File | develop did | branch did | Kept |
|---|---|---|---|
| `package.json` (`build` script) | raised vite `--max-old-space-size` 6144 to 8192 | raised it to 7168 | develop's 8192 (the larger of the two; the rest of the line is identical). |
| `src/data/askKb/personalizer.json` (featureList) | removed the "Free AI (on this device)" line (commit 163d79898 "Remove Free AI from the Personalizer"); reworded the brand line to "color" | added lines for animated WebP + Flip/Cube transition, Studio caption look button, typography and alignment | develop's brand line; our three new lines; the Free AI line dropped (develop removed the feature). |
| same file (featureExplanations) | rewrote the discovery wording; added bilingual captions and translation-check lines | added the animated WebP browser-support line, kept Free AI line | develop's four lines plus our WebP line; Free AI line dropped. |
| `preview/CaptionsLayer.tsx` imports | imports `displayScale` | imports `captionLineStarts` | both imported. |
| `preview/CaptionsLayer.tsx` caption layer | outer fill `zIndex: 900`; inner box `flexDirection: 'column', alignItems: 'center'` (for bilingual second line) | outer fill `zIndex: CAPTION_Z` (captions above overlay scrims); inner box unchanged | our `CAPTION_Z` outer fill and develop's column inner box. |
| `webExport.ts` (after `rasterizeSvgImages`) | final-mix safety limiter (`withMixLimiter`) producing `inputProps` | `transparent` option adds `transparent: true` to `inputProps` | both: limiter result first (`mixedProps`), then the transparent flag on top. |

## Follow-ups needed by the merge (not conflicts)

- `webExport.stall.test.ts` (ours) failed after the merge: the export now awaits a lazy `import('./localAI/audio/mixPlan')`, which never settles under fake timers. The test now mocks `../localAI/audio/mixPlan` (`withMixLimiter` returns the settings unchanged). Product code untouched.
- `src/data/askIndex.json` regenerated with `npm run build:ask-index` (develop's `lint` now includes `check:ask-index`). `npm run docs:studios` reported nothing to update.
- Matrix: `build-matrix.mjs` rebuilt, `validate-matrix.mjs` passes (253 rows).
- Dependencies develop added (for example `soundtouchjs`) were missing from the shared `node_modules`; they were installed into a hard-linked copy local to the worktree (`npm install --ignore-scripts`), not committed.

## Verification on the merged tree

`npm run lint` 0 errors (185 existing warnings; includes check:docs, check:ask-index, check:netlify); vitest on personalization, captionStudio and editor/remotion: all files pass; `npm run build` exit 0; real-Chromium export of `export2/specs-smoke.json` gave an MP4 that ffprobe reads as h264 1920x1080 30 fps 150 frames 5.0 s plus aac, and ffmpeg decodes it without errors.
