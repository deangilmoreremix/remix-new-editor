// scripts/timeline-demo/cut-clips.mjs
//
// Cuts the Timeline Editor walkthrough master into one clip per chapter (feature).
// Input:  node_modules/.cache/timeline-demo/{master.mp4,chapters.json}  (from `npm run capture:timeline-demo`)
// Output: node_modules/.cache/timeline-demo/clips/<NN>-<chapter>.mp4    (H.264, same size as the master)
// Override the folder with TIMELINE_DEMO_DIR. Nothing here is committed.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const DIR = process.env.TIMELINE_DEMO_DIR || path.join(process.cwd(), 'node_modules/.cache/timeline-demo');
const meta = JSON.parse(fs.readFileSync(path.join(DIR, 'chapters.json'), 'utf8'));
const master = path.join(DIR, meta.file);
const clips = path.join(DIR, 'clips');
fs.mkdirSync(clips, { recursive: true });

meta.chapters.forEach((c, i) => {
  const out = path.join(clips, `${String(i + 1).padStart(2, '0')}-${c.id}.mp4`);
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', c.start.toFixed(2), '-to', c.end.toFixed(2), '-i', master,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`ffmpeg failed for ${c.id}`);
  console.log(`${path.relative(process.cwd(), out)}  ${(c.end - c.start).toFixed(1)}s  ${c.title}`);
});
