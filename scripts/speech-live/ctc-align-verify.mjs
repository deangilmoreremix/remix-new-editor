#!/usr/bin/env node
/**
 * Real-audio check of forced alignment: aligns a known script to a real speech WAV with the CTC model (onnxruntime-node, the same
 * model file the browser worker uses) and compares the word times with Whisper's word times (onnx-community/whisper-base_timestamped,
 * the model the app uses for transcribed timing).
 *
 * Usage: NODE_USE_ENV_PROXY=1 node scripts/speech-live/ctc-align-verify.mjs <out.json> <lang>=<wav>=<script> [...]
 *        CTC_DIR=<dir with en/model.onnx en/vocab.json es/...>  (default: the scratchpad copy of the pinned files)
 * Writes the per-word numbers; prints mean/max deviation. Whisper word times are themselves late by ~0.25 s on starts, so the
 * deviation is a consistency check between two methods, not an error against ground truth.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { forcedAlign, compareWordTimings, ctcModelFor } from '../../src/lib/editor/agent/ctcAlignCore.js';

const require = createRequire(import.meta.url);
const ort = require('onnxruntime-node');
const [out, ...jobs] = process.argv.slice(2);
if (!out || !jobs.length) { console.error('usage: ctc-align-verify.mjs <out.json> <lang>=<wav>=<script>...'); process.exit(2); }
const CTC_DIR = process.env.CTC_DIR || '/tmp/claude-0/s/371114032132/scratchpad/ctc';

function readWav(path) {
  const buf = fs.readFileSync(path); const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let off = 12, rate = 0;
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4), size = dv.getUint32(off + 4, true);
    if (id === 'fmt ') rate = dv.getUint32(off + 12, true);
    if (id === 'data') { const n = size / 2, s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = dv.getInt16(off + 8 + i * 2, true) / 32768; return { samples: s, sampleRate: rate }; }
    off += 8 + size;
  }
  throw new Error('no data chunk');
}
const resample = (s, sr, to = 16000) => { const r = sr / to, o = new Float32Array(Math.floor(s.length / r)); for (let i = 0; i < o.length; i++) { const p = i * r, k = Math.floor(p), f = p - k; o[i] = s[k] * (1 - f) + (s[k + 1] ?? s[k]) * f; } return o; };

/** Script words in order, each matched (LCS on letters) to a Whisper word; unmatched stay null. */
const norm = (w) => w.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '');
function matchWhisper(scriptWords, heard) {
  const a = scriptWords.map(norm), b = heard.map((h) => norm(h.word));
  const n = a.length, m = b.length; const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] && a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const hit = Array(n).fill(null); let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] && a[i] === b[j]) { hit[i] = heard[j]; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  return hit;
}

const { pipeline } = await import('@huggingface/transformers');
const asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base_timestamped', { dtype: 'q8' });
const LANG = { en: 'english', es: 'spanish', fr: 'french', de: 'german' };

const rows = [];
for (const job of jobs) {
  const [lang, wav, script] = job.split('=');
  const m = ctcModelFor(lang);
  const vocab = JSON.parse(fs.readFileSync(`${CTC_DIR}/${lang}/vocab.json`, 'utf8'));
  const t0 = Date.now();
  const session = await ort.InferenceSession.create(`${CTC_DIR}/${lang}/model.onnx`);
  const loadMs = Date.now() - t0;
  const { samples, sampleRate } = readWav(wav);
  const x16 = resample(samples, sampleRate);
  const runModel = async (input) => {
    const res = await session.run({ input_values: new ort.Tensor('float32', input, [1, input.length]) });
    const t = res.logits; return { logits: t.data, T: t.dims[1], V: t.dims[2] };
  };
  const t1 = Date.now();
  const f = await forcedAlign({ script, language: lang, samples: x16, sampleRate: 16000, vocab, runModel });
  const forcedMs = Date.now() - t1;
  const w = await asr(x16, { language: LANG[lang], task: 'transcribe', return_timestamps: 'word' });
  const heard = (w.chunks || []).map((c) => ({ word: c.text.trim(), startSec: c.timestamp[0], endSec: c.timestamp[1] ?? c.timestamp[0] + 0.2 })).filter((c) => c.word);
  const hit = matchWhisper(f.words.map((x) => x.word), heard);
  const paired = f.words.map((fw, i) => (hit[i] ? { word: fw.word, forced: [fw.startSec, fw.endSec].map((v) => +v.toFixed(3)), whisper: [hit[i].startSec, hit[i].endSec].map((v) => +v.toFixed(3)), confidence: fw.confidence } : { word: fw.word, forced: [fw.startSec, fw.endSec].map((v) => +v.toFixed(3)), whisper: null, confidence: fw.confidence }));
  const both = paired.filter((p) => p.whisper);
  const cmp = compareWordTimings(both.map((p) => ({ word: p.word, startSec: p.forced[0], endSec: p.forced[1] })), both.map((p) => ({ word: p.word, startSec: p.whisper[0], endSec: p.whisper[1] })));
  // signed start offset (whisper - forced): a consistent positive value is Whisper being late
  const signed = both.map((p) => p.whisper[0] - p.forced[0]); const meanSigned = signed.reduce((a, c) => a + c, 0) / (signed.length || 1);
  // independent check: where the audio itself first and last has energy (10 ms RMS windows above 8% of the loudest window)
  const win = 160, rms = []; for (let i = 0; i + win <= x16.length; i += win) { let e = 0; for (let k = 0; k < win; k++) e += x16[i + k] ** 2; rms.push(Math.sqrt(e / win)); }
  const pk = Math.max(...rms), onset = rms.findIndex((v) => v > 0.08 * pk) * 0.01, offset = (rms.length - 1 - [...rms].reverse().findIndex((v) => v > 0.08 * pk) + 1) * 0.01;
  // energy inside each word vs the quietest 20 ms found anywhere between two words (a boundary should sit where it is quiet)
  const rmsAt = (a, b) => { const i = Math.max(0, Math.floor(a / 0.01)), j = Math.min(rms.length, Math.ceil(b / 0.01)); let s = 0; for (let k = i; k < j; k++) s += rms[k]; return j > i ? s / (j - i) : 0; };
  const inside = f.words.map((fw) => rmsAt(fw.startSec, fw.endSec)); const med = [...inside].sort((p, q) => p - q)[inside.length >> 1];
  const edgeOnsetErr = +(f.words[0].startSec - onset).toFixed(3), edgeOffsetErr = +(f.words.at(-1).endSec - offset).toFixed(3);
  rows.push({ energyCheck: { audioFirstEnergySec: +onset.toFixed(3), forcedFirstWordStartMinusEnergy: edgeOnsetErr, audioLastEnergySec: +offset.toFixed(3), forcedLastWordEndMinusEnergy: edgeOffsetErr, medianWordRms: +med.toFixed(4) }, lang, model: m.id, modelFile: m.file, modelMB: m.sizeMB, audioSec: +(x16.length / 16000).toFixed(2), loadMs, forcedMs, framesPerSecond: f.framesPerSecond, scriptWords: f.total, forcedAligned: f.aligned, whisperMatched: both.length, forcedConfidenceMean: f.confidence, deviationVsWhisper: cmp, meanSignedStartWhisperMinusForced: +meanSigned.toFixed(3), notes: f.notes, words: paired });
  console.log(`${lang}: ${f.aligned}/${f.total} aligned, conf ${f.confidence}, Whisper matched ${both.length}; start dev mean ${cmp.start.mean}s max ${cmp.start.max}s; end dev mean ${cmp.end.mean}s max ${cmp.end.max}s; Whisper-forced start ${meanSigned.toFixed(3)}s; forced ${forcedMs} ms`);
}
fs.writeFileSync(out, JSON.stringify({ whisperModel: 'onnx-community/whisper-base_timestamped', rows }, null, 2));
