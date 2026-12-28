// scripts/timeline-demo/publish-clips.mjs
//
// Turns the recorded Timeline Editor clips into small web copies the site can serve:
//   input : node_modules/.cache/timeline-demo/{chapters.json,narrated/NN-<id>.mp4}   (capture:timeline-demo, cut:timeline-demo, then narrate:timeline-demo)
//   output: public/timeline-demo/<id>.mp4 + <id>.poster.webp                       (720p, mono AAC narration, faststart)
//           src/data/timelineClips.json  (file, poster and seconds filled in; hand-written fields are kept)
//   SILENT=1 : silent clips (the help videos recorded by tests/e2e/help-videos/record2.mjs): TIMELINE_DEMO_DIR=<dir>/out2 holds chapters.json and
//              clips/NN-<id>.mp4 with no audio track; the copies are written without audio and checked to have one video stream only.
// Re-running overwrites the copies. Usage: npm run publish:timeline-demo
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const CACHE = process.env.TIMELINE_DEMO_DIR || path.join(ROOT, 'node_modules/.cache/timeline-demo');
const OUT = path.join(ROOT, 'public/timeline-demo');
const AUDIO_KBPS = process.env.AUDIO_KBPS || '64'; // drop to 48 if the total passes 30 MB
const SILENT = process.env.SILENT === '1';
const MANIFEST = path.join(ROOT, 'src/data/timelineClips.json');

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${(r.stderr || '').split('\n').filter(Boolean).slice(-2).join(' | ')}`);
  return r.stdout;
};

const { chapters } = JSON.parse(fs.readFileSync(path.join(CACHE, 'chapters.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
fs.mkdirSync(OUT, { recursive: true });

let totalBytes = 0;
chapters.forEach((c, i) => {
  const entry = manifest.clips.find((x) => x.id === c.id);
  if (!entry) { console.log(`skip ${c.id}: not in ${path.relative(ROOT, MANIFEST)}`); return; }
  const src = SILENT
    ? path.join(CACHE, 'clips', fs.readdirSync(path.join(CACHE, 'clips')).find((f) => f.endsWith(`-${c.id}.mp4`)) || `missing-${c.id}.mp4`)
    : path.join(CACHE, 'narrated', `${String(i + 1).padStart(2, '0')}-${c.id}.mp4`);
  const mp4 = path.join(OUT, `${c.id}.mp4`);
  const poster = path.join(OUT, `${c.id}.poster.webp`);
  run('ffmpeg', ['-loglevel', 'error', '-y', '-i', src, '-vf', 'scale=1280:-2,fps=30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27',
    '-pix_fmt', 'yuv420p', ...(SILENT ? ['-an'] : ['-c:a', 'aac', '-b:a', `${AUDIO_KBPS}k`, '-ac', '1']), '-movflags', '+faststart', mp4]);
  const streams = run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', mp4]).trim().split('\n').sort().join(',');
  const wanted = SILENT ? 'video' : 'audio,video';
  if (streams !== wanted) throw new Error(`${c.id}: expected stream(s) ${wanted}, got ${streams}`);
  run('ffmpeg', ['-loglevel', 'error', '-y', '-ss', '2', '-i', mp4, '-frames:v', '1', '-vf', 'scale=1280:-2', '-quality', '82', poster]);
  const seconds = Math.round(Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]).trim()));
  entry.file = `${c.id}.mp4`;
  entry.poster = `${c.id}.poster.webp`;
  entry.seconds = seconds;
  const size = fs.statSync(mp4).size + fs.statSync(poster).size;
  totalBytes += size;
  console.log(`${c.id.padEnd(22)} ${String(seconds).padStart(4)}s  ${(size / 1048576).toFixed(1)} MB`);
});

// Hover preview for the landing page's Studio Demos tile: a few seconds from three headline clips, silent (-an, it autoplays on hover) and small.
// [clip id, start second, length]. Starts are chosen where the clip is showing the feature being used.
const PREVIEW = [['lower-thirds', 22, 2.4], ['lead-generator', 52, 2.4], ['list-builder', 30, 2.4]];
if (PREVIEW.every(([id]) => fs.existsSync(path.join(OUT, `${id}.mp4`)))) {
  const inputs = PREVIEW.flatMap(([id, ss, t]) => ['-ss', String(ss), '-t', String(t), '-i', path.join(OUT, `${id}.mp4`)]);
  const chain = PREVIEW.map((_, i) => `[${i}:v]scale=480:-2,fps=24,setsar=1[v${i}]`).join(';');
  const preview = path.join(OUT, 'timeline-editor-preview.mp4');
  run('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', `${chain};${PREVIEW.map((_, i) => `[v${i}]`).join('')}concat=n=${PREVIEW.length}:v=1:a=0[v]`,
    '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '31', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', preview]);
  console.log(`${'preview loop'.padEnd(22)}       ${(fs.statSync(preview).size / 1024).toFixed(0)} KB`);
}

fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`\nTotal ${(totalBytes / 1048576).toFixed(1)} MB in ${path.relative(ROOT, OUT)}; manifest updated.`);
