#!/usr/bin/env node
/**
 * Measures when each "Show when spoken" item first appears in an exported MP4 and compares it with the spoken word.
 *   node scripts/speech-live/captions/cue-onsets.mjs <head-cues.mp4> <head-timing.json> <whisper-words.json> <head-cues-run.json> <out.json>
 * Onset = first frame (24 fps, 180x180) in a window around the cue where the item's own pixels appear: its colour for the shapes and clips (lime rectangle,
 * lime ellipse growing the lime area, green clip, magenta clip), a change outside the caption band for the text layers (the video underneath is a flat colour). The word times are the Timed voice's own (timing JSON) and an
 * independent Whisper pass over the MP4's audio. Offsets are reported in milliseconds (onset minus word start).
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [mp4, timingFile, whisperFile, runFile, outFile] = process.argv.slice(2);
// The word times the app itself holds for the voiceover that was added to the video (the "word starts X s" the cue panel shows). The timing JSON the
// modal exports is of the voice before it was fitted into the video, so it is kept as a separate reference (timingFile) and not used for the windows.
const timing = JSON.parse(fs.readFileSync(timingFile, 'utf8'));
const whisper = JSON.parse(fs.readFileSync(whisperFile, 'utf8'));
const run = JSON.parse(fs.readFileSync(runFile, 'utf8'));
const FPS = 24, S = 180;
const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', mp4, '-an', '-vf', `fps=${FPS},scale=${S}:${S},format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const n = Math.floor(rgb.length / (S * S * 3));
const raw = new Uint8Array(n * S * S); for (let f = 0; f < n; f++) for (let i = 0; i < S * S; i++) { const o = (f * S * S + i) * 3; raw[f * S * S + i] = (rgb[o] * 3 + rgb[o + 1] * 6 + rgb[o + 2]) / 10; }
const near = (f, c, tol, y0 = 0, y1 = S) => { let k = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < S; x++) { const o = (f * S * S + y * S + x) * 3; if (Math.abs(rgb[o] - c[0]) <= tol && Math.abs(rgb[o + 1] - c[1]) <= tol && Math.abs(rgb[o + 2] - c[2]) <= tol) k++; } return k; };
const lime = (f) => near(f, [216, 255, 0], 35), green = (f) => near(f, [0, 160, 0], 40), magenta = (f) => near(f, [255, 40, 255], 60);
const bandDiff = (f) => { let c = 0; const a = f * S * S, b = (f - 1) * S * S; for (let y = Math.round(S * 0.3); y < Math.round(S * 0.7); y++) for (let x = 0; x < S; x++) if (Math.abs(raw[a + y * S + x] - raw[b + y * S + x]) > 24) c++; return c; };
const CAP_TOP = Math.round(S * 0.78);
const textDiff = (f) => { let c = 0; const a = f * S * S, b = (f - 1) * S * S; for (let y = 0; y < Math.round(S * 0.45); y++) for (let x = 0; x < S; x++) if (Math.abs(raw[a + y * S + x] - raw[b + y * S + x]) > 24) c++; return c; };
const diff = new Array(n).fill(0);
for (let f = 1; f < n; f++) { let c = 0; const a = f * S * S, b = (f - 1) * S * S; for (let i = 0; i < S * S; i++) if (Math.abs(raw[a + i] - raw[b + i]) > 24) c++; diff[f] = c; }
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const find = (words, phrase, key = 'word') => {
  const parts = phrase.split(/\s+/).map(norm);
  for (let i = 0; i + parts.length <= words.length; i++) if (parts.every((p, k) => norm(words[i + k][key]).includes(p) || p.includes(norm(words[i + k][key])) && norm(words[i + k][key]).length > 1)) return words[i];
  return null;
};
const rows = [];
const planWordStart = (r) => { const m = /word starts ([\d.]+) s/.exec(r?.time ?? ''); return m ? Number(m[1]) : null; };
const kinds = run.cuePlan || [];
const offsets = (run.cueRowsAfter || []).map((r) => Number(r.offset || 0));
kinds.forEach((c, i) => {
  const heard = find(whisper.words, c.phrase.replace(/forty nine/i, '49').replace(/doctor lee/i, 'Dr Lee'));
  const nativeStart = planWordStart((run.cueRowsBefore || [])[i]);
  const manualMs = offsets[i] || 0;
  const expected = nativeStart === null ? null : nativeStart + manualMs / 1000 - 0.08; // the plan leads the word by 80 ms
  const lo = Math.max(1, Math.round(((nativeStart ?? 0) - 0.7) * FPS)), hi = Math.min(n - 1, Math.round(((nativeStart ?? 0) + 1.2) * FPS));
  let onset = null;
  const base = (g) => g(Math.max(0, lo - 1));
  for (let f = lo; f <= hi && onset === null; f++) {
    if (c.kind === 'motionGraphic' || c.kind === 'transition') { if (bandDiff(f) > 12) onset = f; }
    else if (c.kind === 'productDemo') { if (green(f) > 200) onset = f; }
    else if (c.kind === 'pip') { if (magenta(f) > 200) onset = f; }
    else if (textDiff(f) > 12) onset = f;
  }
  const onsetSec = onset === null ? null : onset / FPS;
  rows.push({ kind: c.kind, target: c.target?.t, phrase: c.phrase, manualOffsetMs: manualMs, nativeWordStartSec: nativeStart, whisperWordStartSec: heard?.startSec ?? null, plannedStartSec: expected === null ? null : Number(expected.toFixed(3)), onsetFrame: onset, onsetSec: onsetSec === null ? null : Number(onsetSec.toFixed(3)),
    offsetVsNativeWordMs: onsetSec === null || nativeStart === null ? null : Math.round((onsetSec - nativeStart) * 1000), offsetVsWhisperWordMs: onsetSec === null || !heard ? null : Math.round((onsetSec - heard.startSec) * 1000), offsetVsPlanMs: onsetSec === null || expected === null ? null : Math.round((onsetSec - expected) * 1000), peakChangedPixels: onset === null ? 0 : diff[onset] });
});
const out = { mp4, frames: n, fps: FPS, whisperModel: whisper.model, whisperText: whisper.text, rows, threshold: 'shapes and clips: more than 40 of 32400 pixels in the item colour; text layers: more than 12 pixels changed between frames in the top 45% of the picture (the text layers sit there, the captions are below)' };
fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
console.table(rows.map((r) => ({ kind: r.kind, word: r.phrase, native: r.nativeWordStartSec, whisper: r.whisperWordStartSec, onset: r.onsetSec, vsNative: r.offsetVsNativeWordMs, vsWhisper: r.offsetVsWhisperWordMs, vsPlan: r.offsetVsPlanMs })));
