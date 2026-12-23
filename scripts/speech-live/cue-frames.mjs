#!/usr/bin/env node
/**
 * Checks, on an EXPORTED MP4, that each on-screen item appears when its words are spoken.
 *   node scripts/speech-live/cue-frames.mjs <video.mp4> <outDir> <cues.json> [langDir]
 * cues.json: [{ kind, startSec, spoken: "word heard", show: ["word the picture/text shows", ...] }]
 * For each cue: Whisper word times of the audio IN the MP4 (the spoken word), a frame just before and just after the planned time,
 * Tesseract on both (the shown word is read after, and not before), and the pixel change between them. Writes <outDir>/cue-frames.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pipeline } from '@huggingface/transformers';
import { createWorker } from 'tesseract.js';

const [video, outDir, cuesFile, langDir = '/tmp/c2/lang'] = process.argv.slice(2);
if (!video || !outDir || !cuesFile) { console.error('usage: cue-frames.mjs <video.mp4> <outDir> <cues.json> [langDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const cues = JSON.parse(fs.readFileSync(cuesFile, 'utf8'));
const run = (c, a) => execFileSync(c, a, { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024 });
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const near = (a, b) => { if (a === b) return true; if (Math.abs(a.length - b.length) > 1 || a.length < 4) return false; let i = 0, j = 0, miss = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++miss > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } } return miss + (a.length - i) + (b.length - j) <= 1; };
// fuzzy contains: OCR may misread a letter or two of a big word
const ocrHas = (text, word) => { const t = norm(text), w = norm(word); if (t.includes(w)) return true; if (w.length < 5) return false; for (let k = 0; k + w.length - 1 <= t.length; k++) { const s = t.slice(k, k + w.length); let miss = 0; for (let i = 0; i < w.length; i++) if (s[i] !== w[i]) miss++; if (miss <= Math.floor(w.length / 5)) return true; } return false; };

const wav = path.join(outDir, 'audio.wav');
run('ffmpeg', ['-y', '-v', 'error', '-i', video, '-vn', '-ac', '1', '-ar', '16000', wav]);
const buf = fs.readFileSync(wav);
const samples = new Float32Array((buf.length - 44) / 2);
for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(44 + i * 2) / 32768;
const asr = await pipeline('automatic-speech-recognition', process.env.CUE_WHISPER || 'onnx-community/whisper-base_timestamped', { dtype: 'q8' });
const out = await asr(samples, { return_timestamps: 'word', language: process.env.CUE_LANG || 'english', task: 'transcribe' });
const heard = (out.chunks || []).map((c) => ({ word: c.text.trim(), startSec: c.timestamp[0], endSec: c.timestamp[1] }));
await asr.dispose?.();

const worker = await createWorker(['eng'], 1, { langPath: langDir, gzip: false, cachePath: langDir, logger: () => {} });
const cropVf = (c, r = c.region) => (r ? `crop=iw*${r[2] - r[0]}:ih*${r[3] - r[1]}:iw*${r[0]}:ih*${r[1]},` : '');
const frame = async (t, name, c) => { const f = path.join(outDir, name); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, t)), '-i', video, '-frames:v', '1', ...((c?.ocrRegion || c?.region) ? ['-vf', cropVf(c, c.ocrRegion || c.region).replace(/,$/, '')] : []), f]); const r = await worker.recognize(fs.readFileSync(f)); return { file: path.basename(f), text: r.data.text.replace(/\s+/g, ' ').trim() }; };
const gray = (t, c) => run('ffmpeg', ['-v', 'error', '-ss', String(Math.max(0, t)), '-i', video, '-frames:v', '1', '-vf', `${cropVf(c)}scale=160:160,format=gray`, '-f', 'rawvideo', '-']);
const meanDiff = (a, b) => { let sum = 0; const n = Math.min(a.length, b.length); for (let k = 0; k < n; k++) sum += Math.abs(a[k] - b[k]); return sum / n; };
const THRESH = Number(process.env.CUE_PIXEL_THRESHOLD || 2);
const results = [];
for (const [i, c] of cues.entries()) {
  const words = [].concat(c.spoken || []);
  const hit = heard.filter((h) => words.some((w) => near(norm(h.word), norm(w)) || norm(h.word).includes(norm(w)))).sort((a, b) => Math.abs(a.startSec - c.startSec) - Math.abs(b.startSec - c.startSec))[0] ?? null;
  // pixel curve of the item's own region (or the whole frame): the first time it differs from the picture 0.6 s before the cue
  const baseT = Math.max(0, c.startSec - 0.6);
  const base = gray(baseT, c);
  const curve = [];
  for (let t = baseT; t <= c.startSec + 2.6; t += 0.2) curve.push({ t: +t.toFixed(2), diff: +meanDiff(base, gray(t, c)).toFixed(2) });
  const first = curve.find((x, k) => x.t > baseT && x.diff >= THRESH && (curve[k + 1] ? curve[k + 1].diff >= THRESH : true)); // must stay changed (a one-sample flicker is not the item)
  const appearsAt = first ? first.t : null;
  const tAfter = Math.min(c.startSec + 2.6, (appearsAt ?? c.startSec + (c.afterSec ?? 1.6)) + (c.settleSec ?? 1.0));
  const before = await frame(baseT, `cue${i}-${c.kind}-before.png`, c);
  const after = await frame(tAfter, `cue${i}-${c.kind}-after.png`, c);
  const shown = [].concat(c.show || []);
  const stableBefore = curve.filter((x) => x.t > baseT && x.t < (appearsAt ?? c.startSec) - 0.01 && x.t < c.startSec - 0.3).every((x) => x.diff < THRESH);
  const result = { ...c, heardAt: hit, offsetSec: hit ? +(c.startSec - hit.startSec).toFixed(2) : null, appearsAt, appearsAfterCueSec: appearsAt === null ? null : +(appearsAt - c.startSec).toFixed(2), stableBefore, before, after, afterT: +tAfter.toFixed(2), shownAfter: shown.filter((w) => ocrHas(after.text, w)), shownBefore: shown.filter((w) => ocrHas(before.text, w)), pixelChange: curve.length ? Math.max(...curve.map((x) => x.diff)) : 0, curve };
  result.verdict = appearsAt !== null && stableBefore && appearsAt - c.startSec >= -0.3 && appearsAt - c.startSec <= 2.2 && (!shown.length || result.shownAfter.length > 0 || c.ocrOptional) && !result.shownBefore.length ? 'PASS' : 'FAIL';
  results.push(result);
}
await worker.terminate();
fs.writeFileSync(path.join(outDir, 'cue-frames.json'), JSON.stringify({ video: path.basename(video), transcript: out.text, words: heard, cues: results }, null, 2));
console.log(JSON.stringify(results.map((r) => ({ kind: r.kind, startSec: r.startSec, heardAt: r.heardAt?.startSec ?? null, appearsAt: r.appearsAt, shownAfter: r.shownAfter, shownBefore: r.shownBefore, pixelChange: r.pixelChange, verdict: r.verdict })), null, 1));
