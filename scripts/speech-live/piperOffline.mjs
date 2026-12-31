#!/usr/bin/env node
/**
 * Piper root-cause bench (no browser): runs the SAME phonemiser wasm, the same phoneme->id rules (src/lib/editor/ml/vendor/piper/phonemeIds.js)
 * and the same model files as the app, on ONNX Runtime for Node, then lets Whisper listen. It finds causes fast; it never marks a voice as
 * working: only the real-browser run (voiceMatrix.mjs, then the Playwright spec) does that.
 *
 *   NODE_USE_ENV_PROXY=1 node scripts/speech-live/piperOffline.mjs <voiceKey|--disabled|--language xx> [--text "..."] [--espeak voice] [--legacy] [--keep]
 *   --legacy: use the phonemiser's own built-in ids (what the app did before the fix) to reproduce the failures.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { managedDir, assertFreeMB, removeManaged, MANAGED_ROOT } from './tempDirs.mjs';
import { PIPER_VOICE_ROWS } from '../../src/lib/editor/agent/piperVoices.js';
import { SAMPLE_LINES } from '../../src/lib/editor/agent/speechSamples.js';
import { PIPER_LINES } from './piperLines.mjs';
import { foldScript } from './scriptFold.mjs';
import { phonemesToIds, sentencesToIds, textToIds, splitSentences } from '../../src/lib/editor/ml/vendor/piper/phonemeIds.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const HF = process.env.PIPER_HF || 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main';
const WASM = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const CACHE = path.join(MANAGED_ROOT, 'piper-bench-cache');
fs.mkdirSync(CACHE, { recursive: true });

async function cached(url, name) {
  const f = path.join(CACHE, name);
  if (!fs.existsSync(f)) {
    // the shared model host answers 429 when asked quickly: wait and try again (up to 6 times) instead of stopping the whole run
    for (let attempt = 1; ; attempt++) {
      let r;
      try { r = await fetch(url); if (r.ok) { fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); break; } } catch (e) { if (attempt >= 6) throw e; r = { status: 0 }; } // a dropped connection is retried like a 429
      if (![0, 429, 500, 502, 503, 504].includes(r.status) || attempt >= 6) throw new Error(`${r.status} ${url}`);
      await new Promise((res) => setTimeout(res, 15000 * attempt));
    }
  }
  return f;
}

let phonemiser;
async function phonemize(lang, text) {
  if (!phonemiser) {
    globalThis.require = createRequire(import.meta.url); globalThis.__dirname = CACHE;
    const wasm = await cached(`${WASM}.wasm`, 'pp.wasm'), data = await cached(`${WASM}.data`, 'pp.data');
    const src = path.join(CACHE, 'pp.mjs');
    fs.copyFileSync(path.join(ROOT, 'src/lib/editor/ml/vendor/piper/piper-DeOu3H9E.js'), src);
    phonemiser = { mod: await import(src), wasm, data };
  }
  const lines = [];
  return new Promise(async (res, rej) => {
    const m = await phonemiser.mod.createPiperPhonemize({
      print: (l) => lines.push(JSON.parse(l)), printErr: (l) => rej(new Error(l)),
      locateFile: (l) => (l.endsWith('.wasm') ? phonemiser.wasm : l.endsWith('.data') ? phonemiser.data : l),
      wasmBinary: fs.readFileSync(phonemiser.wasm),
    });
    m.callMain(['-l', lang, '--input', JSON.stringify(splitSentences(text).map((t) => ({ text: t }))), '--espeak_data', '/espeak-ng-data']);
    res(lines);
  });
}

function wav(samples, rate) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return b;
}

const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\p{P}\p{S}\s\p{M}]+/gu, '');
function similarity(a, b) {
  const x = norm(a), y = norm(b); if (!x.length && !y.length) return 1;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) { const cur = [i]; for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = cur; }
  return 1 - prev[y.length] / Math.max(x.length, y.length);
}
const dn = new Intl.DisplayNames(['en'], { type: 'language' });
const wlang = (c) => ({ fa: 'persian', zh: 'chinese', no: 'norwegian' }[c] || dn.of(c).toLowerCase());
let asr;
async function listen(samples, rate, language) {
  if (!asr) { const { pipeline } = await import('@huggingface/transformers'); asr = await pipeline('automatic-speech-recognition', process.env.WHISPER_MODEL || 'onnx-community/whisper-small', { dtype: 'q8' }); }
  const ratio = rate / 16000, out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) { const p = i * ratio, k = Math.floor(p), f = p - k; out[i] = samples[k] * (1 - f) + (samples[k + 1] ?? samples[k]) * f; }
  let r = await asr(out, { language: wlang(language), task: 'transcribe' });
  if (/(\S+)(\s+\1){5,}/u.test(r.text)) r = await asr(out, { language: wlang(language), task: 'transcribe', no_repeat_ngram_size: 3, repetition_penalty: 1.3 }); // repetition-loop guard
  return r.text.trim();
}

async function one(row, ort, keepModel = false) {
  const [key, lang, locale, name, quality] = row;
  const dir = `${lang}/${locale}/${name}/${quality}`;
  const jsonF = await cached(`${HF}/${dir}/${key}.onnx.json`, `${key}.json`);
  const cfg = JSON.parse(fs.readFileSync(jsonF, 'utf8'));
  const text = opt('text') || PIPER_LINES[lang] || SAMPLE_LINES[lang] || SAMPLE_LINES.en;
  const espeak = opt('espeak') || cfg.espeak.voice;
  const textMode = cfg.phoneme_type === 'text';
  const ph = textMode ? [] : await phonemize(espeak, text.trim());
  let ids, skipped = [];
  if (flag('legacy') && !textMode) ids = ph.flatMap((x) => x.phoneme_ids); else ({ ids, skipped } = textMode ? textToIds(text.trim(), cfg.phoneme_id_map) : sentencesToIds(ph.map((x) => x.phonemes), cfg.phoneme_id_map));
  if (flag('diff')) { const legacy = ph.flatMap((x) => x.phoneme_ids || []); console.log(JSON.stringify({ key, identicalToLegacyIds: !textMode && legacy.join() === ids.join(), nSymbols: cfg.num_symbols, legacyMax: Math.max(...legacy), newMax: Math.max(...ids) })); return { key, diffOnly: true }; }
  const onnxF = await cached(`${HF}/${dir}/${key}.onnx`, `${key}.onnx`);
  const sess = await ort.InferenceSession.create(onnxF);
  const feeds = { input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([Number(opt('noise', cfg.inference.noise_scale)), cfg.inference.length_scale, Number(opt('noisew', cfg.inference.noise_w))]), [3]) };
  if (Object.keys(cfg.speaker_id_map || {}).length) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(opt('sid', 0))]), [1]);
  const row_ = { key, espeak, nSymbols: cfg.num_symbols, maxId: Math.max(...ids), skipped: [...new Set(skipped)].join(' ') };
  try {
    const out = await sess.run(feeds);
    const samples = out.output.data, rate = cfg.audio.sample_rate;
    if (flag('keep')) fs.writeFileSync(path.join(CACHE, `${key}.wav`), wav(samples, rate));
    const heard = await listen(samples, rate, lang);
    Object.assign(row_, { sec: +(samples.length / rate).toFixed(2), heard, similarity: +similarity(foldScript(lang, heard), foldScript(lang, text)).toFixed(2), phonemes: ph.map((x) => x.phonemes.join('')).join(' | ') });
  } catch (e) { row_.error = String(e.message).slice(0, 140); }
  if (!flag('keepmodel') && !keepModel) { for (const f of [onnxF]) fs.rmSync(f, { force: true }); }
  return row_;
}

assertFreeMB(Number(process.env.PIPER_NEED_MB || 1500), 'the Piper bench');
const ort = (await import('onnxruntime-node')).default ?? (await import('onnxruntime-node'));
let rows;
if (flag('disabled')) { const { VOICE_STATUS } = await import('../../src/lib/editor/agent/speechVoiceStatus.js'); const dis = Object.keys(VOICE_STATUS.disabled).filter((k) => k.startsWith('piper:')).map((k) => k.slice(6)); rows = PIPER_VOICE_ROWS.filter((r) => dis.includes(r[0])); }
else if (opt('language')) rows = PIPER_VOICE_ROWS.filter((r) => r[1] === opt('language'));
else rows = PIPER_VOICE_ROWS.filter((r) => args.includes(r[0]));
const repeat = Number(opt('repeat', 1));
for (const r of rows) for (let i = 0; i < repeat; i++) { let o; try { o = await one(r, ort, i < repeat - 1); } catch (e) { o = { key: r[0], error: `harness: ${String(e.message).slice(0, 140)}`, harness: true }; } console.log(JSON.stringify({ ...o, run: i + 1 })); }
