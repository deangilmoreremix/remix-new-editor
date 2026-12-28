#!/usr/bin/env node
// REN: preview placement == exported placement. The preview plays each audio item at the start the timing plan gives it (the timing-metadata file the same
// Export tab writes); this measures where sound really begins and ends in the exported file (ffmpeg silencedetect, independent of the app) and compares.
//   node scripts/speech-live/audioPlacementCheck.mjs --file out.mp4 --start 1.0 [--end 5.2] [--tol 0.15] [--noise -38] [--json out.json]
// Exit 0 when the first sound is within --tol seconds of --start (and the last sound within --tol of --end when given), else 1.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export function soundSpan(file, noiseDb = -38, minSilence = 0.25) {
  let err = '';
  try { execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', `silencedetect=noise=${noiseDb}dB:d=${minSilence}`, '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { err = String(e.stderr || ''); }
  if (!err) { try { err = execFileSync('sh', ['-c', `ffmpeg -hide_banner -nostats -i ${JSON.stringify(file)} -vn -af silencedetect=noise=${noiseDb}dB:d=${minSilence} -f null - 2>&1`], { encoding: 'utf8' }); } catch (e) { err = String(e.stdout || ''); } }
  const dur = Number((execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' })).trim());
  const silences = [];
  let open = null;
  for (const m of err.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    if (m[1] === 'start') open = Math.max(0, Number(m[2])); else if (open !== null) { silences.push([open, Number(m[2])]); open = null; }
  }
  if (open !== null) silences.push([open, dur]);
  // sound = the gaps between silences
  const sound = []; let cur = 0;
  for (const [a, b] of silences) { if (a - cur > 0.02) sound.push([cur, a]); cur = b; }
  if (dur - cur > 0.02) sound.push([cur, dur]);
  return { duration: dur, silences, sound, firstSoundSec: sound.length ? sound[0][0] : null, lastSoundSec: sound.length ? sound[sound.length - 1][1] : null };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = Object.fromEntries(process.argv.slice(2).reduce((acc, x, i, arr) => (x.startsWith('--') ? [...acc, [x.slice(2), arr[i + 1]]] : acc), []));
  if (!a.file || a.start === undefined) { console.error('usage: --file <media> --start <sec> [--end <sec>] [--tol 0.15] [--noise -38] [--json <path>]'); process.exit(2); }
  const tol = Number(a.tol ?? 0.15), r = soundSpan(a.file, Number(a.noise ?? -38));
  const startErr = r.firstSoundSec === null ? null : r.firstSoundSec - Number(a.start);
  const endErr = a.end !== undefined && r.lastSoundSec !== null ? r.lastSoundSec - Number(a.end) : null;
  const ok = startErr !== null && Math.abs(startErr) <= tol && (endErr === null || Math.abs(endErr) <= tol);
  const out = { file: a.file, expectedStartSec: Number(a.start), expectedEndSec: a.end === undefined ? null : Number(a.end), measuredFirstSoundSec: r.firstSoundSec, measuredLastSoundSec: r.lastSoundSec, startErrorSec: startErr, endErrorSec: endErr, toleranceSec: tol, ok, duration: r.duration, soundSegments: r.sound };
  if (a.json) fs.writeFileSync(a.json, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out));
  process.exit(ok ? 0 : 1);
}
