// scripts/personalization-tour/build-web-assets.mjs
//
// Turns the raw output of the personalization tour recording (tests/e2e/personalization-tour/out/, gitignored,
// made by slice.mjs) into the small web files the site serves from public/personalization-tour/:
//
//   tour.mp4, tour.poster.webp, tour.vtt         the full walkthrough and its captions
//   clips/NN-<key>.mp4, clips/NN-<key>.webp      one short clip and poster per chapter
//
// Encoding: 1280x720, H.264, no audio (the recording is silent), +faststart, so each file is a few hundred KB.
// Captions: one cue per chapter, from the chapter title and summary in src/data/personalizationTour.js.
//
//   node scripts/personalization-tour/build-web-assets.mjs [srcDir] [destDir]
//
// Needs ffmpeg and ffprobe on the PATH. It prints each file's duration so src/data/personalizationTour.js can be
// kept in step (tests/personalization-tour.test.js checks the two agree).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const SRC = path.resolve(process.argv[2] || path.join(ROOT, 'tests/e2e/personalization-tour/out'));
const DEST = path.resolve(process.argv[3] || path.join(ROOT, 'public/personalization-tour'));

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${(r.stderr || '').split('\n').filter(Boolean).pop()}`);
  return r.stdout;
};
const ffmpeg = (args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const duration = (file) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());

const ENCODE = ['-vf', 'scale=1280:-2,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-r', '30', '-an', '-movflags', '+faststart'];
const encodeVideo = (input, output) => ffmpeg(['-i', input, ...ENCODE, output]);
// A frame from a moment where the UI is on screen, not the fade-in.
const poster = (input, output, at = 1.5) => ffmpeg(['-ss', String(at), '-i', input, '-frames:v', '1', '-vf', 'scale=1280:-2', '-c:v', 'libwebp', '-quality', '78', output]);

const pad = (n, w = 2) => String(n).padStart(w, '0');
const stamp = (s) => {
  const ms = Math.round(s * 1000);
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
};

const { PERSONALIZATION_TOUR } = await import(pathToFileURL(path.join(ROOT, 'src/data/personalizationTour.js')).href);
const marks = JSON.parse(fs.readFileSync(path.join(SRC, 'marks.json'), 'utf8'));
const tourFile = path.join(SRC, 'personalization-tour.mp4');
if (!fs.existsSync(tourFile)) throw new Error(`missing ${tourFile}; record and slice the tour first`);

fs.mkdirSync(path.join(DEST, 'clips'), { recursive: true });
const out = { full: null, chapters: {} };

// Full tour
encodeVideo(tourFile, path.join(DEST, 'tour.mp4'));
poster(tourFile, path.join(DEST, 'tour.poster.webp'));
out.full = duration(path.join(DEST, 'tour.mp4'));

// Captions: one cue per chapter, timed like slice.mjs trims the tour (it starts 1.5s before the first chapter).
const first = marks.marks.length ? Math.max(marks.setupEnd || 0, marks.marks[0].start - 1.5) : 0;
const cues = [];
for (const m of marks.marks) {
  const chapter = PERSONALIZATION_TOUR.chapters.find((c) => c.key === m.key);
  if (!chapter) throw new Error(`chapter "${m.key}" is in marks.json but not in src/data/personalizationTour.js`);
  const start = Math.max(0, m.start - first);
  const end = Math.min(out.full, m.end - first);
  if (end > start) cues.push(`${stamp(start)} --> ${stamp(end)}\n${chapter.title}. ${chapter.summary}`);
}
fs.writeFileSync(path.join(DEST, 'tour.vtt'), `WEBVTT\n\n${cues.join('\n\n')}\n`);

// Chapter clips
for (const chapter of PERSONALIZATION_TOUR.chapters) {
  const raw = path.join(SRC, 'clips', chapter.file);
  if (!fs.existsSync(raw)) throw new Error(`missing ${raw}`);
  const base = chapter.file.replace(/\.mp4$/, '');
  encodeVideo(raw, path.join(DEST, 'clips', `${base}.mp4`));
  poster(raw, path.join(DEST, 'clips', `${base}.webp`), Math.min(1.5, duration(raw) / 2));
  out.chapters[chapter.key] = duration(path.join(DEST, 'clips', `${base}.mp4`));
}

let bytes = 0;
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => { const p = path.join(dir, e.name); e.isDirectory() ? walk(p) : (bytes += fs.statSync(p).size); });
walk(DEST);
console.log(JSON.stringify({ full: Number(out.full.toFixed(1)), chapters: Object.fromEntries(Object.entries(out.chapters).map(([k, v]) => [k, Number(v.toFixed(1))])), totalMB: Number((bytes / 1e6).toFixed(2)) }, null, 2));
