#!/usr/bin/env node
// OCR one full frame every <stepSec> seconds of an exported MP4 and list forbidden words found (recipient isolation / no leaked text).
//   node scripts/speech-live/ocr-sweep.mjs <video.mp4> <out.json> <forbidden,comma,list> [stepSec] [langDir]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createWorker } from 'tesseract.js';
const [video, out, forb, step = '1', langDir = '/tmp/c2/lang'] = process.argv.slice(2);
const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], { encoding: 'utf8' }));
const w = await createWorker(['eng'], 1, { langPath: langDir, gzip: false, cachePath: langDir, logger: () => {} });
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const words = forb.split(',').map((x) => x.trim()).filter(Boolean);
const frames = [];
for (let t = 0.2; t < dur; t += Number(step)) {
  const png = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', video, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], { maxBuffer: 1 << 28 });
  const text = (await w.recognize(png)).data.text.replace(/\s+/g, ' ').trim();
  frames.push({ t: +t.toFixed(2), text, found: words.filter((x) => norm(text).includes(norm(x))) });
}
await w.terminate();
const leaks = frames.filter((f) => f.found.length);
fs.writeFileSync(out, JSON.stringify({ video, forbidden: words, framesChecked: frames.length, leaks: leaks.map((f) => ({ t: f.t, found: f.found })), frames }, null, 1));
console.log(`${video}: ${frames.length} frames, leaks: ${leaks.length}`);
