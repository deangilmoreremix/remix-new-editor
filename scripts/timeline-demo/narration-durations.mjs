// Measures every narration mp3 with ffprobe and writes narration/durations.json
// ({ chapterId: { stepName: seconds } }). The recorder reads it so each step lasts
// at least as long as its spoken line.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.env.TIMELINE_DEMO_DIR || 'node_modules/.cache/timeline-demo';
const dir = path.join(root, 'narration');
// NARRATION_SCRIPT points at another narration file (the production help videos use tests/e2e/help-videos/narration.json).
const script = JSON.parse(fs.readFileSync(process.env.NARRATION_SCRIPT || 'tests/e2e/timeline-demo/narration.json', 'utf8'));
const out = {};
let missing = 0;
for (const [chapter, steps] of Object.entries(script)) {
  out[chapter] = {};
  for (const step of Object.keys(steps)) {
    const file = path.join(dir, chapter, `${step}.mp3`);
    if (!fs.existsSync(file)) { console.error(`missing ${file}`); missing++; continue; }
    const s = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim();
    out[chapter][step] = Math.round(parseFloat(s) * 1000) / 1000;
  }
}
if (missing) { console.error(`${missing} narration files missing`); process.exit(1); }
fs.writeFileSync(path.join(dir, 'durations.json'), JSON.stringify(out, null, 2));
const total = Object.values(out).flatMap((c) => Object.values(c)).reduce((a, b) => a + b, 0);
console.log(`wrote ${path.join(dir, 'durations.json')} (${total.toFixed(1)}s of narration)`);
