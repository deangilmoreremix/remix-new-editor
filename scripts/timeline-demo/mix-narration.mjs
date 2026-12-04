// scripts/timeline-demo/mix-narration.mjs
//
// Lays the ElevenLabs narration lines onto the cut clips.
// Input : node_modules/.cache/timeline-demo/{chapters.json,steps.json,clips/NN-<id>.mp4,narration/<chapter>/<step>.mp3,narration/durations.json}
// Output: node_modules/.cache/timeline-demo/narrated/NN-<id>.mp4   (video copied, one mono AAC track, about -16 LUFS)
// Each line starts at the moment its step started (steps.json). Fails if a line runs past the next line or the end of the clip.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

const DIR = process.env.TIMELINE_DEMO_DIR || path.join(process.cwd(), 'node_modules/.cache/timeline-demo');
const fail = (msg) => { console.error(`mix-narration: ${msg}`); process.exit(1); };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (e) { return fail(`${f}: ${e.message}. Run the capture and narration-durations steps first.`); } };
const { chapters } = readJson('chapters.json');
const { steps } = readJson('steps.json');
const durations = readJson('narration/durations.json');
const only = (process.env.CHAPTERS || '').split(',').filter(Boolean);
const outDir = path.join(DIR, 'narrated');
fs.mkdirSync(outDir, { recursive: true });
const problems = [];

chapters.forEach((c, i) => {
  if (only.length && !only.includes(c.id)) return;
  const name = `${String(i + 1).padStart(2, '0')}-${c.id}`;
  const clip = path.join(DIR, 'clips', `${name}.mp4`);
  if (!fs.existsSync(clip)) return fail(`${path.relative(process.cwd(), clip)} not found. Run: npm run cut:timeline-demo`);
  const clipLen = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', clip]).toString());
  const lines = steps.filter((s) => s.chapter === c.id).map((s) => ({
    ...s, at: s.start - c.start, len: durations[c.id]?.[s.step], file: path.join(DIR, 'narration', c.id, `${s.step}.mp3`),
  }));
  lines.forEach((l, k) => {
    if (!l.len || !fs.existsSync(l.file)) problems.push(`${c.id}/${l.step}: audio missing`);
    if (l.at < -0.05) problems.push(`${c.id}/${l.step}: starts before the clip (${l.at.toFixed(2)}s)`);
    const next = lines[k + 1];
    const limit = next ? next.at : clipLen;
    if (l.len && l.at + l.len > limit + 0.05) problems.push(`${c.id}/${l.step}: line ends at ${(l.at + l.len).toFixed(2)}s but the ${next ? 'next line starts' : 'clip ends'} at ${limit.toFixed(2)}s`);
  });
  if (!lines.length) { problems.push(`${c.id}: no narrated steps in steps.json`); return; }
  const args = ['-loglevel', 'error', '-y', '-i', clip];
  lines.forEach((l) => args.push('-i', l.file));
  const delays = lines.map((l, k) => { const ms = Math.max(0, Math.round(l.at * 1000)); return `[${k + 1}:a]aformat=sample_rates=44100:channel_layouts=mono,adelay=${ms}:all=1[a${k}]`; });
  const mix = `${lines.map((_, k) => `[a${k}]`).join('')}amix=inputs=${lines.length}:normalize=0:dropout_transition=0,apad,atrim=0:${clipLen.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11[aout]`;
  args.push('-filter_complex', `${delays.join(';')};${mix}`, '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-ar', '44100', '-movflags', '+faststart', path.join(outDir, `${name}.mp4`));
  if (problems.length) return;
  const r = spawnSync('ffmpeg', args, { stdio: 'inherit' });
  if (r.status !== 0) return fail(`ffmpeg failed for ${c.id}`);
  console.log(`${path.relative(process.cwd(), path.join(outDir, `${name}.mp4`))}  ${lines.length} lines  ${clipLen.toFixed(1)}s`);
});
if (problems.length) { console.error(`mix-narration: ${problems.length} problem(s):\n  ${problems.join('\n  ')}`); process.exit(1); }
