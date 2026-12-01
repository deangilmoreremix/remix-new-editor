// Builds the long "Watch What You Can Make" demo reel: the landing highlight reels, every studio
// tour (each behind a title card), then the short feature clips, joined into one mp4.
//
//   node scripts/demo-reel/build-reel.mjs                 full reel
//   node scripts/demo-reel/build-reel.mjs --limit 3       first 3 studios only (quick test)
//   node scripts/demo-reel/build-reel.mjs --max-seconds 45  keep only the first 45 s of each tour
//   node scripts/demo-reel/build-reel.mjs --refresh       re-download every tour (after re-recording)
//
// Tours are downloaded from the public `tour-videos` bucket into a cache (re-runs reuse it).
// Output (DEMO_REEL_DIR, default node_modules/.cache/demo-reel/_reel):
//   demo-reel.mp4, demo-reel.vtt (merged captions), poster.webp, reel.json (chapters)
// Everything is encoded like the tours (1440x900, 30 fps, H.264, no audio) so the final join is a
// fast stream copy. Upload with scripts/demo-reel/upload-reel.mjs.
/* global URL, fetch */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const LIMIT = Number(opt('--limit')) || Infinity;
const MAX_SECONDS = Number(opt('--max-seconds')) || 0;
// Downloaded tours are cached between runs; pass --refresh after re-recording a tour to fetch them again.
const REFRESH = args.includes('--refresh');

const here = (p) => new URL(p, import.meta.url);
const CACHE = process.env.DEMO_REEL_CACHE || 'node_modules/.cache/demo-reel';
const OUT = process.env.DEMO_REEL_DIR || path.join(CACHE, '_reel');
const FONT = process.env.GUIDE_FONT || '/usr/share/fonts/opentype/inter/Inter-Bold.otf';
const LANDING = fileURLToPathSafe(here('../../public/landing-videos/'));
const W = 1440;
const H = 900;
const CARD_SECONDS = 3;

// Landing clips: first the hero loop + feature reel, last the short feature clips (c01-…, c12-…).
const INTRO = ['a-hero-loop', 'b-feature-reel'];

function fileURLToPathSafe(u) { return decodeURIComponent(u.pathname); }
const ff = (a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
const dur = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, '\u2019').replace(/%/g, '\\%');
const pad = (n, w = 2) => String(n).padStart(w, '0');
const stamp = (s) => { const ms = Math.round(s * 1000); return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`; };
const parse = (t) => { const [h, m, s] = t.split(':'); return Number(h) * 3600 + Number(m) * 60 + Number(s); };

const guideVideos = JSON.parse(fs.readFileSync(here('../../src/data/guideVideos.json'), 'utf8'));
const index = JSON.parse(fs.readFileSync(here('../../src/data/studioGuideIndex.json'), 'utf8'));
const BASE = guideVideos.base;

// Order: the landing page's category order, then any tour not listed there.
const names = new Map();
const ordered = [];
for (const cat of index) for (const g of cat.guides || []) { names.set(g.slug, g.name); if (guideVideos.studios[g.slug]) ordered.push(g.slug); }
for (const slug of Object.keys(guideVideos.studios)) if (!ordered.includes(slug)) ordered.push(slug);
const slugs = [...new Set(ordered)].slice(0, LIMIT);
const nameOf = (slug) => names.get(slug) || slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

async function download(url, file) {
  if (!REFRESH && fs.existsSync(file) && fs.statSync(file).size > 0) return true;
  const res = await fetch(url);
  if (!res.ok) return false;
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return true;
}

async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await fn(queue.shift()); }));
}

fs.mkdirSync(OUT, { recursive: true });
const tmp = path.join(CACHE, '_tmp');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

// 1. Download tours + captions.
const tourDir = (s) => path.join(CACHE, 'tours', s);
const have = [];
await pool(slugs, 6, async (slug) => {
  fs.mkdirSync(tourDir(slug), { recursive: true });
  const ok = await download(`${BASE}/${slug}/tour.mp4`, path.join(tourDir(slug), 'tour.mp4'));
  if (!ok) { console.warn(`skip ${slug}: no tour.mp4`); return; }
  const vttPath = path.join(tourDir(slug), 'captions.vtt');
  const gotCaptions = await download(`${BASE}/${slug}/captions.vtt`, vttPath).catch(() => false);
  // After --refresh a cached captions file belongs to the old recording: drop it rather than reuse it.
  if (REFRESH && !gotCaptions) fs.rmSync(vttPath, { force: true });
  have.push(slug);
});
const studios = slugs.filter((s) => have.includes(s));
console.log(`downloaded ${studios.length}/${slugs.length} tours`);

// 2. Helpers that produce clips in the tour format.
const VIDEO_ARGS = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-r', '30', '-video_track_timescale', '15360', '-an'];

function card(file, big, small) {
  const text = (t, size, color, y) => `drawtext=fontfile=${FONT}:text='${esc(t)}':fontsize=${size}:fontcolor=${color}:x=(w-text_w)/2:y=${y}`;
  const vf = [text(small, 34, '0xd9ff00', 'h/2-110'), text(big, 84, 'white', 'h/2-40')].join(',');
  ff(['-f', 'lavfi', '-i', `color=c=0x0a0a0c:s=${W}x${H}:r=30:d=${CARD_SECONDS}`, '-vf', vf, ...VIDEO_ARGS, file]);
}

function normalize(src, file) {
  const vf = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x0a0a0c,setsar=1,fps=30`;
  ff(['-i', src, '-vf', vf, '-crf', '23', '-preset', 'veryfast', ...VIDEO_ARGS, file]);
}

function trim(src, file, seconds) {
  ff(['-i', src, '-t', String(seconds), '-c:v', 'libx264', '-crf', '23', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-r', '30', '-video_track_timescale', '15360', '-an', file]);
}

// 3. Assemble the part list, tracking chapters and captions.
const parts = [];
const chapters = [];
const cues = [];
let t = 0;
const add = (file) => { parts.push(file); const d = dur(file); t += d; return d; };

const landingFiles = (names2) => names2.map((n) => path.join(LANDING, `${n}.mp4`)).filter((f) => fs.existsSync(f));
const outro = fs.existsSync(LANDING)
  ? fs.readdirSync(LANDING).filter((f) => /^c\d\d-.*\.mp4$/.test(f)).sort().map((f) => path.join(LANDING, f))
  : [];

function landingSection(title, kicker, files, key) {
  if (!files.length) return;
  const c = path.join(tmp, `${key}-card.mp4`);
  card(c, title, kicker);
  chapters.push({ title, slug: key, start: t });
  add(c);
  files.forEach((f, i) => {
    const n = path.join(tmp, `${key}-${i}.mp4`);
    normalize(f, n);
    add(n);
  });
}

landingSection('What you can make', 'SMARTVIDEO', landingFiles(INTRO), 'intro');

studios.forEach((slug, i) => {
  const name = nameOf(slug);
  const c = path.join(tmp, `${slug}-card.mp4`);
  card(c, name, `STUDIO TOUR  ·  ${i + 1} OF ${studios.length}`);
  chapters.push({ title: name, slug, start: t });
  add(c);
  const src = path.join(tourDir(slug), 'tour.mp4');
  let tour = src;
  if (MAX_SECONDS && dur(src) > MAX_SECONDS) { tour = path.join(tmp, `${slug}-trim.mp4`); trim(src, tour, MAX_SECONDS); }
  const base = t;
  const vttFile = path.join(tourDir(slug), 'captions.vtt');
  if (fs.existsSync(vttFile)) {
    const limit = MAX_SECONDS || Infinity;
    for (const m of fs.readFileSync(vttFile, 'utf8').matchAll(/(\d\d:\d\d:\d\d\.\d+) --> (\d\d:\d\d:\d\d\.\d+)\n([^\n]+(?:\n[^\n]+)*?)(?:\n\n|\n?$)/g)) {
      if (parse(m[1]) < limit) cues.push([base + parse(m[1]), base + Math.min(parse(m[2]), limit), m[3]]);
    }
  }
  add(tour);
});

landingSection('More you can create', 'SMARTVIDEO', outro, 'outro');

// 4. Join (stream copy: every part has identical encoding) and write the sidecar files.
const list = path.join(tmp, 'list.txt');
fs.writeFileSync(list, parts.map((p) => `file '${path.resolve(p)}'`).join('\n') + '\n');
const meta = path.join(tmp, 'chapters.meta');
fs.writeFileSync(meta, ';FFMETADATA1\n' + chapters.map((c, i) => `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(c.start * 1000)}\nEND=${Math.round((chapters[i + 1]?.start ?? t) * 1000)}\ntitle=${c.title}\n`).join(''));
const out = path.join(OUT, 'demo-reel.mp4');
ff(['-f', 'concat', '-safe', '0', '-i', list, '-i', meta, '-map_metadata', '1', '-map_chapters', '1', '-c', 'copy', '-movflags', '+faststart', out]);

fs.writeFileSync(path.join(OUT, 'demo-reel.vtt'), 'WEBVTT\n\n' + cues.map(([a, b, x]) => `${stamp(a)} --> ${stamp(b)}\n${x}\n`).join('\n'));
ff(['-ss', '6', '-i', out, '-frames:v', '1', '-vf', 'scale=1280:-2', '-quality', '82', path.join(OUT, 'poster.webp')]);
fs.writeFileSync(path.join(OUT, 'reel.json'), JSON.stringify({ duration: Math.round(t), chapters: chapters.map((c) => ({ ...c, start: Math.round(c.start) })) }, null, 2) + '\n');
fs.rmSync(tmp, { recursive: true, force: true });

console.log(`✓ ${out}: ${studios.length} studios, ${(t / 60).toFixed(1)} min, ${(fs.statSync(out).size / 1048576).toFixed(0)} MB`);
