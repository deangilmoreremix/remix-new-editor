// tests/e2e/personalization-tour/slice.mjs
//
// Turns the raw recording into deliverables, using the chapter times the spec wrote to marks.json:
//   out/personalization-tour.mp4          the full tour (the unrecorded-story setup at the start is trimmed)
//   out/clips/NN-<chapter>.mp4            one short clip per feature chapter
// Needs ffmpeg on the PATH. Usage: node tests/e2e/personalization-tour/slice.mjs [outDir]

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const OUT = path.resolve(process.argv[2] || process.env.TOUR_OUT || 'tests/e2e/personalization-tour/out');
const raw = path.join(OUT, 'tour-raw.webm');
const { marks, setupEnd = 0, total } = JSON.parse(fs.readFileSync(path.join(OUT, 'marks.json'), 'utf8'));
if (!fs.existsSync(raw)) throw new Error(`missing ${raw}; run the recording first`);

const run = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.split('\n')[0]}`);
};
const enc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30', '-an', '-movflags', '+faststart'];

// Trim the setup (page load, module load) and the tail after the last chapter.
const first = marks.length ? Math.max(setupEnd, marks[0].start - 1.5) : 0;
run(['-ss', String(first), '-i', raw, ...(total ? ['-to', String(total - first)] : []), ...enc, path.join(OUT, 'personalization-tour.mp4')]);

fs.mkdirSync(path.join(OUT, 'clips'), { recursive: true });
marks.forEach((m, i) => {
  const start = Math.max(0, m.start - 0.3);
  const len = Math.max(1, m.end - start + 0.3);
  run(['-ss', String(start), '-i', raw, '-t', String(len), ...enc, path.join(OUT, 'clips', `${String(i + 1).padStart(2, '0')}-${m.key}.mp4`)]);
});
console.log(`wrote the tour and ${marks.length} clips to ${OUT}`);
