# Demo reel

The hero's **Watch What You Can Make** button opens one long video: the landing highlight reels,
every studio tour (each behind a title card, with chapters and captions), then the short feature clips.

```bash
node scripts/demo-reel/build-reel.mjs                    # build (needs ffmpeg; downloads the tours)
node scripts/demo-reel/build-reel.mjs --max-seconds 45   # shorter reel: first 45 s of each tour
node scripts/demo-reel/build-reel.mjs --refresh          # after re-recording a tour: re-download instead of using the cache
SUPABASE_SERVICE_ROLE_KEY=... node scripts/demo-reel/upload-reel.mjs
```

Output goes to `node_modules/.cache/demo-reel/_reel` (not committed): `demo-reel.mp4`, `demo-reel.vtt`,
`poster.webp`, `reel.json`. The upload target is `tour-videos/reel/` (see `src/data/demoReel.js`).
If the mp4 is refused as too large, raise the bucket's file size limit in Supabase.

The upload sends the mp4 first and stops at the first failure, so the captions and chapters are never
replaced when the new video did not upload.

Rebuild and re-upload whenever tours are added or re-recorded (use `--refresh` for re-recorded ones). Until the files are uploaded the
button falls back to scrolling to the showcase section.
