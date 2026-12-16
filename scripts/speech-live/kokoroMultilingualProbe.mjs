#!/usr/bin/env node
/**
 * Can the 54-voice Kokoro v1.0 speak its non-English voices with npm packages only?
 * kokoro-js 1.2.1 ships all 54 voice style files (node_modules/kokoro-js/voices) and exposes generate_from_ids(), but its text front end
 * always uses eSpeak's English. This probe replaces only that front end with the `phonemizer` package (eSpeak NG compiled to WASM) for the
 * languages eSpeak covers (the `phonemizer` package bundles English data only, so the full-language build `@echogarden/espeak-ng-emscripten` is used; set ESPEAK_DIR to its unpacked folder), runs the real model in Node (ONNX Runtime), and has Whisper listen. Writes docs/evidence/smart-speech/voice-matrix/kokoro-multilingual-probe.json.
 *   node scripts/speech-live/kokoroMultilingualProbe.mjs [--voices ef_dora,ff_siwis]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { SAMPLE_LINES } from '../../src/lib/editor/agent/speechSamples.js';
import { similarity } from './voiceMatrix.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/evidence/smart-speech/voice-matrix');
const KOKORO_CACHE = process.env.HF_CACHE || '/tmp/claude-0/s/371114032132/scratchpad/hfcache';
// voice prefix -> [Kokoro language, eSpeak voice, app language code]
const LANGS = { a: ['English (control: proves this probe itself works)', 'en-us', 'en'], e: ['Spanish', 'es', 'es'], f: ['French', 'fr-fr', 'fr'], h: ['Hindi', 'hi', 'hi'], i: ['Italian', 'it', 'it'], p: ['Portuguese (Brazil)', 'pt', 'pt'] };
const NOT_ESPEAK = { j: 'Japanese: misaki uses pyopenjtalk (Python/MeCab), no npm equivalent', z: 'Mandarin: misaki uses pypinyin + jieba (Python), no npm equivalent' };
const voicesDir = path.join(path.dirname(fileURLToPath(import.meta.resolve('kokoro-js'))), '../voices');
const all = fs.readdirSync(voicesDir).map((f) => f.replace('.bin', '')).filter((v) => v.includes('_'));
const want = (process.argv.includes('--voices') ? process.argv[process.argv.indexOf('--voices') + 1].split(',') : all.filter((v) => LANGS[v[0]] && v[0] !== 'a'));

fs.mkdirSync(OUT, { recursive: true });
const WAV_DIR = process.env.PROBE_WAVS;
if (process.argv.includes('--listen')) await listenStage(); else await generateStage();

async function generateStage() {
  // kokoro-js brings its own onnxruntime-node 1.21; loading the project's 1.30 in the same process crashes, so Whisper runs in a second process.
  const nested = path.join(path.dirname(fileURLToPath(import.meta.resolve('kokoro-js'))), '../node_modules/@huggingface/transformers');
  const { env } = await import(path.join(nested, 'dist/transformers.node.mjs'));
  const clean = (s) => s.replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').trim();
env.cacheDir = KOKORO_CACHE;
  const { KokoroTTS } = await import('kokoro-js');
  if (!process.env.ESPEAK_DIR) throw new Error('set ESPEAK_DIR to the unpacked @echogarden/espeak-ng-emscripten folder (npm pack it; GPL-3.0, 24 MB data)');
  const espeak = await (await import(path.join(process.env.ESPEAK_DIR, 'espeak-ng.js'))).default();
  // Spanish also gets misaki-js's experimental Spanish G2P (Apache-2.0, no eSpeak) when MISAKI_DIR and MISAKI_ES_DATA point at the unpacked npm packages
  const misakiEs = process.env.MISAKI_DIR ? await (await import(path.join(process.env.MISAKI_DIR, 'src/es-node.js'))).fromDir(process.env.MISAKI_ES_DATA) : null;
  const worker = new espeak.eSpeakNGWorker();
  const phonemize = async (text, voice) => { worker.set_voice(voice); worker.synth_ipa_(text, 'ipa.txt'); const r = espeak.FS.readFile('ipa.txt', { encoding: 'utf8' }); espeak.FS.unlink('ipa.txt'); return [r.replace(/_/g, '').replace(/\n/g, ' ').replace(/\([a-z-]+\)/g, '').replace(/tʃ/g, 'ʧ').replace(/dʒ/g, 'ʤ')]; };
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
const wavs = [];
for (const v of want) {
  const [name, esp, lang] = LANGS[v[0]];
  const line = SAMPLE_LINES[lang];
  const t0 = Date.now();
  try {
    const ph = lang === 'es' && misakiEs ? misakiEs(line) : clean((await phonemize(line, esp)).join(' '));
    const { input_ids } = tts.tokenizer(ph, { truncation: true });
    const audio = await tts.generate_from_ids(input_ids, { voice: v });
    const file = path.join(WAV_DIR, `kokoro-ml-${v}.wav`);
    await audio.save(file);
    wavs.push({ voice: v, lang, line, phonemes: ph, file, genSec: +((Date.now() - t0) / 1000).toFixed(1) });
  } catch (e) { wavs.push({ voice: v, lang, line, error: String(e.message || e) }); }
}
  fs.writeFileSync(path.join(WAV_DIR, 'generated.json'), JSON.stringify(wavs));
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--listen'], { stdio: 'inherit', env: process.env });
  process.exit(r.status ?? 1);
}

async function listenStage() {
  const wavs = JSON.parse(fs.readFileSync(path.join(WAV_DIR, 'generated.json'), 'utf8'));
const { pipeline } = await import('@huggingface/transformers');
const asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small', { dtype: 'q8' });
const names = new Intl.DisplayNames(['en'], { type: 'language' });
const rows = [];
for (const w of wavs) {
  if (w.error) { rows.push(w); continue; }
  const buf = fs.readFileSync(w.file); const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const rate = dv.getUint32(24, true); const float = dv.getUint16(20, true) === 3; const bytes = dv.getUint16(34, true) / 8; const n = (buf.length - 44) / bytes; const f = new Float32Array(Math.floor(n / (rate / 16000)));
  for (let i = 0; i < f.length; i++) { const o = 44 + Math.floor(i * rate / 16000) * bytes; f[i] = float ? dv.getFloat32(o, true) : dv.getInt16(o, true) / 32768; }
  const heard = (await asr(f, { language: names.of(w.lang).toLowerCase(), task: 'transcribe' })).text.trim();
  rows.push({ ...w, heard, similarity: +similarity(heard, w.line).toFixed(2), durationSec: +(f.length / 16000).toFixed(2) });
  fs.rmSync(w.file);
  console.log(w.voice, rows.at(-1).similarity, heard);
}
fs.writeFileSync(path.join(OUT, 'kokoro-multilingual-probe.json'), JSON.stringify({ at: new Date().toISOString(), package: 'kokoro-js 1.2.1 + phonemizer (eSpeak NG WASM)', model: 'onnx-community/Kokoro-82M-v1.0-ONNX q8, ONNX Runtime on CPU in Node', blocked: NOT_ESPEAK, rows }, null, 1));
}
