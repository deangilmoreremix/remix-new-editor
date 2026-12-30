#!/usr/bin/env node
/**
 * Measures a rendered MP4 against what it should show and say, for one recipient. Nothing is trusted from the app: it reads the exported file.
 *   NODE_USE_ENV_PROXY=1 node scripts/speech-live/sync-measure.mjs <video.mp4> <spec.json> <outDir> <langDir with eng.traineddata>
 * spec.json: { items: [{ label, word, text, plannedSec? }], forbidden: [strings of OTHER recipients], spoken: [words the line must contain] }
 *  - Whisper word times of the audio inside the MP4 (when each item's first word is heard)
 *  - the picture changes (12 fps frame differences) near that word: the first frame at which the item appears, OCR'd at +0.5 s to confirm WHICH text it is
 *    and at -0.4 s before the change to confirm it was not there yet
 *  - OCR of one frame per second over the whole video must contain none of `forbidden` (another recipient's name, business, offer, call to action)
 *  - the transcript must contain none of `forbidden` and all of `spoken`
 *  - ffprobe: audio and video stream durations
 * Writes <outDir>/measure.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pipeline } from '@huggingface/transformers';
import { createWorker } from 'tesseract.js';

const [video, specFile, outDir, langDir] = process.argv.slice(2);
if (!video || !specFile || !outDir || !langDir) { console.error('usage: sync-measure.mjs <video.mp4> <spec.json> <outDir> <langDir>'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const run = (c, a) => execFileSync(c, a, { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024 });
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const lev1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, miss = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++miss > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } } return miss + (a.length - i) + (b.length - j) <= 1; };

const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', video]).toString());
const v = probe.streams.find((s) => s.codec_type === 'video'), a = probe.streams.find((s) => s.codec_type === 'audio');
const durations = { videoSec: Number(v.duration), audioSec: Number(a.duration), formatSec: Number(probe.format.duration), fps: v.r_frame_rate };

const wav = path.join(outDir, 'measure-audio.wav');
run('ffmpeg', ['-y', '-v', 'error', '-i', video, '-vn', '-ac', '1', '-ar', '16000', wav]);
const buf = fs.readFileSync(wav);
const samples = new Float32Array((buf.length - 44) / 2);
for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(44 + i * 2) / 32768;
const asr = await pipeline('automatic-speech-recognition', process.env.CUE_WHISPER || 'onnx-community/whisper-base_timestamped', { dtype: 'q8' });
const out = await asr(samples, { return_timestamps: 'word', language: 'english', task: 'transcribe' });
const heard = (out.chunks || []).map((c) => ({ word: c.text.trim(), startSec: c.timestamp[0], endSec: c.timestamp[1] }));
const transcript = out.text;

const FPS = 12, N = 160;
const raw = run('ffmpeg', ['-v', 'error', '-i', video, '-vf', `fps=${FPS},scale=${N}:${N},format=gray`, '-f', 'rawvideo', '-']);
const nFrames = Math.floor(raw.length / (N * N));
const diffs = [];
for (let f = 1; f < nFrames; f++) { let s = 0; for (let i = 0; i < N * N; i++) s += Math.abs(raw[f * N * N + i] - raw[(f - 1) * N * N + i]); diffs.push({ t: f / FPS, diff: s / (N * N) }); }

const ocrWorker = await createWorker(['eng'], 1, { langPath: langDir, gzip: false, cachePath: langDir, logger: () => {} });
const frameAt = (t, name) => { const f = path.join(outDir, `${name}.png`); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, t)), '-i', video, '-frames:v', '1', f]); return f; };
const ocr = async (f) => (await ocrWorker.recognize(fs.readFileSync(f))).data.text.replace(/\s+/g, ' ').trim();

const items = [];
const STEP = 1 / FPS;
for (const it of spec.items) {
  const hit = heard.find((h) => norm(h.word) === norm(it.word)) || heard.find((h) => lev1(norm(h.word), norm(it.word)));
  const row = { label: it.label, word: it.word, expectedText: it.text, plannedSec: it.plannedSec ?? null, heardSec: hit ? +hit.startSec.toFixed(2) : null, firstVisibleSec: null };
  if (hit) {
    // the first frame (12 per second, from 1.0 s before the word to 2.5 s after it) whose text contains this item's words: read with OCR, so it is WHICH text, not just "something changed"
    const want = norm(it.text); const key = want.slice(0, Math.max(4, want.length - 3));
    const from = Math.max(0, hit.startSec - 1.0), to = Math.min(durations.videoSec - 0.05, hit.startSec + 2.5);
    let prevText = '';
    for (let t = from; t <= to; t += STEP) {
      const text = await ocr(frameAt(t, `${it.label}-scan`));
      if (norm(text).includes(key)) { row.firstVisibleSec = +t.toFixed(2); row.ocrAfter = text; row.ocrBefore = prevText; row.notThereBefore = !norm(prevText).includes(key); break; }
      prevText = text;
    }
    fs.rmSync(path.join(outDir, `${it.label}-scan.png`), { force: true });
    if (row.firstVisibleSec != null) {
      row.offsetSec = +(row.firstVisibleSec - hit.startSec).toFixed(2);
      row.shownAfter = true;
      if (it.plannedSec != null) row.plannedVsFirstVisibleSec = +(row.firstVisibleSec - it.plannedSec).toFixed(2);
      frameAt(row.firstVisibleSec, `${it.label}-first-visible`);
    } else row.shownAfter = false;
  }
  items.push(row);
}

// leakage: one frame per second, every text of another recipient must be absent
const secs = Math.floor(durations.videoSec);
const sweep = [];
for (let t = 0.5; t < secs; t += 1) sweep.push({ t, text: await ocr(frameAt(t, `sweep-${String(Math.round(t)).padStart(2, '0')}`)) });
for (const f of fs.readdirSync(outDir)) if (/^sweep-/.test(f)) fs.rmSync(path.join(outDir, f));
const allOcr = norm(sweep.map((s) => s.text).join(' '));
const leaks = (spec.forbidden || []).filter((f) => allOcr.includes(norm(f)) || norm(transcript).includes(norm(f)));
const missingSpoken = (spec.spoken || []).filter((w) => !norm(transcript).includes(norm(w)) && !heard.some((h) => lev1(norm(h.word), norm(w))));
await ocrWorker.terminate();
const result = { video: path.basename(video), durations, transcript, heard, items, sweepOcr: sweep, leaks, missingSpoken, avDriftSec: +Math.abs(durations.audioSec - durations.videoSec).toFixed(3) };
fs.writeFileSync(path.join(outDir, 'measure.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ durations, items: items.map(({ label, heardSec, firstVisibleSec, offsetSec, shownAfter, notThereBefore, plannedVsFirstVisibleSec }) => ({ label, heardSec, firstVisibleSec, offsetSec, shownAfter, notThereBefore, plannedVsFirstVisibleSec })), leaks, missingSpoken, transcript }, null, 1));
