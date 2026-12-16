// Uploads the built reel (demo-reel.mp4, demo-reel.vtt, poster.webp, reel.json) to the public
// `tour-videos` bucket under reel/, where src/data/demoReel.js expects it.
//
//   node scripts/demo-reel/upload-reel.mjs --dry-run
//   SUPABASE_SERVICE_ROLE_KEY=... node scripts/demo-reel/upload-reel.mjs
//
// Reads DEMO_REEL_DIR (default node_modules/.cache/demo-reel/_reel). The key is read from the
// environment and never printed. Re-running replaces the files (upsert).
//
// If the mp4 is refused as too large, raise the bucket's file size limit (Supabase dashboard →
// Storage → tour-videos → Edit bucket), or the project-wide limit under Storage settings.
/* global URL, fetch */
import fs from 'node:fs';
import path from 'node:path';
import { DEMO_REEL_BASE } from '../../src/data/demoReel.js';

const dir = process.env.DEMO_REEL_DIR || 'node_modules/.cache/demo-reel/_reel';
const TYPES = { 'demo-reel.mp4': 'video/mp4', 'demo-reel.vtt': 'text/vtt', 'poster.webp': 'image/webp', 'reel.json': 'application/json' };
const files = Object.keys(TYPES).map((name) => ({ name, file: path.join(dir, name) }));
const missing = files.filter((f) => !fs.existsSync(f.file));
if (missing.length) { console.error(`Missing in ${dir}: ${missing.map((m) => m.name).join(', ')}. Run build-reel.mjs first.`); process.exit(1); }

console.log(files.map((f) => `${f.name}  ${(fs.statSync(f.file).size / 1048576).toFixed(1)} MB`).join('\n'));
if (process.argv.includes('--dry-run')) { console.log(`Dry run: would upload to ${DEMO_REEL_BASE}/`); process.exit(0); }

const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) { console.error('Set SUPABASE_SERVICE_ROLE_KEY.'); process.exit(2); }
const { origin, pathname } = new URL(DEMO_REEL_BASE);
const objectPath = pathname.split('/public/')[1]; // tour-videos/reel
// The mp4 goes first and the run stops at the first failure: the captions, chapters and poster
// describe the mp4, so they must never be replaced when the new mp4 did not upload.
for (const { name, file } of files) {
  const res = await fetch(`${origin}/storage/v1/object/${objectPath}/${name}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': TYPES[name], 'x-upsert': 'true', 'Cache-Control': 'max-age=3600' },
    body: fs.readFileSync(file),
  });
  if (!res.ok) {
    console.error(`FAIL ${name}: ${res.status} ${(await res.text()).slice(0, 160)}`);
    console.error('Stopped: the files not yet uploaded keep their previous version. Fix the error and run again.');
    process.exit(1);
  }
  console.log(`ok   ${name}`);
}
console.log('All uploaded.');
