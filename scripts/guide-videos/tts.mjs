#!/usr/bin/env node
// Turns the narration scripts into voiceover mp3 files that assemble.mjs already knows how to mux.
//   node scripts/guide-videos/tts.mjs [slug ...] [--dry-run] [--force]
// Needs ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID (pick the voice first and announce it before spending credits).
// Optional: ELEVENLABS_MODEL (default eleven_multilingual_v2).
// Writes scripts/guide-videos/audio/<slug>/{intro,<feature-id>,outro}.mp3 and durations.json
// (the recorder reads durations.json so each on-screen step lasts as long as its line).
/* global fetch */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, loadNarration, NARRATION_DIR } from './lib.mjs';

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));
const key = process.env.ELEVENLABS_API_KEY;
const voice = process.env.ELEVENLABS_VOICE_ID;
const model = process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';

const slugs = fs.readdirSync(NARRATION_DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5))
  .filter((s) => !only.length || only.includes(s));
const linesOf = (n) => [['intro', n.intro], ...Object.entries(n.features || {}), ['outro', n.outro]];
const chars = slugs.reduce((t, s) => t + linesOf(loadNarration(s)).reduce((a, [, x]) => a + x.length, 0), 0);
console.log(`${slugs.length} studios, ${chars} characters, model ${model}`);
if (dry) process.exit(0);
if (!key || !voice) { console.error('Set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID (or use --dry-run).'); process.exit(1); }

const seconds = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());

for (const slug of slugs) {
  const dir = path.join(ROOT, 'scripts/guide-videos/audio', slug);
  fs.mkdirSync(dir, { recursive: true });
  // Keep entries for files that are not regenerated, and write after every line so a failed request later in the run
  // never leaves durations.json out of step with the mp3s on disk.
  const durFile = path.join(dir, 'durations.json');
  let durations = {};
  try { durations = JSON.parse(fs.readFileSync(durFile, 'utf8')); } catch { /* none yet */ }
  for (const [id, text] of linesOf(loadNarration(slug))) {
    const file = path.join(dir, `${id}.mp3`);
    if (force || !fs.existsSync(file)) {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ text, model_id: model }),
      });
      if (!res.ok) { console.error(`✗ ${slug}/${id}: HTTP ${res.status}`); process.exit(1); }
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    }
    durations[id] = Number(seconds(file).toFixed(2));
    fs.writeFileSync(durFile, `${JSON.stringify(durations, null, 2)}\n`);
  }
  console.log(`✓ ${slug}: ${Object.keys(durations).length} lines`);
}
