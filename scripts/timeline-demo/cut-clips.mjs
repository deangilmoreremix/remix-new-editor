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
const fail = (msg) => { console.error(`cut-clips: ${msg}`); process.exit(1); };
const chaptersFile = path.join(DIR, 'chapters.json');
if (!fs.existsSync(chaptersFile)) fail(`${path.relative(process.cwd(), chaptersFile)} not found. Run: npm run capture:timeline-demo`);
let meta;
try { meta = JSON.parse(fs.readFileSync(chaptersFile, 'utf8')); } catch (e) { fail(`${path.relative(process.cwd(), chaptersFile)} is not valid JSON (${e.message}). Run: npm run capture:timeline-demo`); }
if (!meta || typeof meta.file !== 'string' || !meta.file) fail('chapters.json has no "file" (the master video name)');
if (!Array.isArray(meta.chapters) || !meta.chapters.length) fail('chapters.json has no chapters');
const seen = new Set();
meta.chapters.forEach((c, i) => {
  const where = `chapter #${i + 1} (${JSON.stringify(c && c.id)})`;
  // The id becomes part of a file name, so keep it to plain letters, digits and dashes.
  if (!c || typeof c.id !== 'string' || !/^[a-z0-9-]+$/.test(c.id)) fail(`${where} needs an id of lowercase letters, digits and dashes`);
  if (seen.has(c.id)) fail(`${where} repeats an earlier chapter id`);
  seen.add(c.id);
  if (!Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.start >= c.end) fail(`${where} needs numeric start < end (got start=${c.start}, end=${c.end}); a recording that stopped early leaves the last chapter open`);
});
const master = path.join(DIR, meta.file);
if (!fs.existsSync(master)) fail(`master video not found: ${path.relative(process.cwd(), master)}. Run: npm run capture:timeline-demo`);
const clips = path.join(DIR, 'clips');
fs.mkdirSync(clips, { recursive: true });

meta.chapters.forEach((c, i) => {
  const out = path.join(clips, `${String(i + 1).padStart(2, '0')}-${c.id}.mp4`);
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', c.start.toFixed(2), '-to', c.end.toFixed(2), '-i', master,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`ffmpeg failed for ${c.id}`);
  console.log(`${path.relative(process.cwd(), out)}  ${(c.end - c.start).toFixed(1)}s  ${c.title}`);
});
