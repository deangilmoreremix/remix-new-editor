// Silent clips: writes narration/durations.json-style hold times ({ chapterId: { stepName: seconds } }) from the on-screen captions
// (tests/e2e/help-videos/captions.json) instead of from voice-over audio: about 60 ms a character, at least 2.5 s (see hold.mjs).
// The help-video recorder reads this file exactly as it reads the voice-over one. Usage: node scripts/timeline-demo/caption-durations.mjs [out.json]
import fs from 'node:fs';
import path from 'node:path';
import { captionHold } from '../../tests/e2e/help-videos/hold.mjs';

const captions = JSON.parse(fs.readFileSync('tests/e2e/help-videos/captions.json', 'utf8'));
const out = {};
for (const [chapter, steps] of Object.entries(captions)) {
  out[chapter] = {};
  for (const [step, line] of Object.entries(steps)) out[chapter][step] = captionHold(line);
}
const file = process.argv[2] || path.join(process.env.TIMELINE_DEMO_DIR || 'node_modules/.cache/timeline-demo', 'narration', 'durations-silent.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out, null, 2));
const total = Object.values(out).flatMap((c) => Object.values(c)).reduce((a, b) => a + b, 0);
console.log(`wrote ${file} (${total.toFixed(1)} s of caption holds)`);
