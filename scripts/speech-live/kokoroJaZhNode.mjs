#!/usr/bin/env node
/**
 * Node-side proof for the Japanese and Mandarin Kokoro voices (jf_*, jm_*, zf_*, zm_*): the JavaScript text front ends in
 * src/lib/editor/ml/kokoroJaFrontend.js and kokoroZhFrontend.js make the phonemes, the real Kokoro-82M v1.0 q8 model (ONNX Runtime, CPU) speaks them,
 * and Whisper-small listens with the language FORCED to Japanese / Chinese. Metric: character-level similarity = 1 - CER (edit distance over
 * characters / longer length) after removing punctuation and spaces, writing digits as kanji numerals on both sides and (Chinese only) converting
 * Whisper's Traditional characters to Simplified with OpenCC on both sides (a script choice, not a pronunciation difference: 點 and 点 are the same word).
 * A voice passes only at >= 0.70, the same threshold as every other voice in voiceMatrix.mjs. Nothing is loosened for CJK.
 *   node scripts/speech-live/kokoroJaZhNode.mjs [--voices jf_alpha,zf_xiaobei] [--out docs/evidence/smart-speech/kokoro-ja-zh/node-run.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { SAMPLE_LINES } from '../../src/lib/editor/agent/speechSamples.js';
import { jaToPhonemes, fromKuromoji } from '../../src/lib/editor/ml/kokoroJaFrontend.js';
import { zhToPhonemes } from '../../src/lib/editor/ml/kokoroZhFrontend.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
const OUT = path.resolve(ROOT, arg('--out') || 'docs/evidence/smart-speech/kokoro-ja-zh/node-run.json');
const WAV_DIR = process.env.JAZH_WAVS || path.join(os.tmpdir(), 'ss-managed', 'jazh-node-wavs');
const THRESHOLD = 0.7;
const JA = ['jf_alpha', 'jf_gongitsune', 'jf_nezumi', 'jf_tebukuro', 'jm_kumo'];
const ZH = ['zf_xiaobei', 'zf_xiaoni', 'zf_xiaoxiao', 'zf_xiaoyi', 'zm_yunjian', 'zm_yunxi', 'zm_yunxia', 'zm_yunyang'];
// natural lines with a name and a number; the app's own sample line is also spoken and reported
const LINES = {
  ja: [['natural', 'こんにちは、田中さん。今日は3時に東京駅で会いましょう。'], ['app-sample', SAMPLE_LINES.ja]],
  zh: [['natural', '你好，王明。今天下午3点，我们在北京火车站见面。'], ['app-sample', SAMPLE_LINES.zh]],
};
const want = arg('--voices') ? arg('--voices').split(',') : [...JA, ...ZH];

const digitsToHan = (s) => s.replace(/\d/g, (d) => '〇一二三四五六七八九'[+d]);
const toSimplified = (await import('opencc-js')).Converter({ from: 't', to: 'cn' });
const norm = (s, lang) => digitsToHan((lang === 'zh' ? toSimplified(String(s)) : String(s)).normalize('NFKC')).toLowerCase().replace(/[\p{P}\p{S}\s\p{M}]+/gu, '');
export function similarity(a, b, lang) {
  const x = norm(a, lang), y = norm(b, lang);
  if (!x.length && !y.length) return 1;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) { const cur = [i]; for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = cur; }
  return 1 - prev[y.length] / Math.max(x.length, y.length);
}

if (process.argv.includes('--rescore')) rescore(); else if (process.argv.includes('--listen')) await listen(); else await generate();

/** Re-score a finished run's saved transcripts with the current normaliser (no audio needed). */
function rescore() {
  const run = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  for (const r of run.rows) if (r.heard) { r.similarity = +similarity(r.heard, r.line, r.lang).toFixed(3); r.pass = r.similarity >= THRESHOLD; }
  fs.writeFileSync(OUT, JSON.stringify(run, null, 1));
  for (const r of run.rows) console.log(r.voice, r.kind, r.similarity, r.pass ? 'PASS' : 'fail');
}

async function generate() {
  fs.rmSync(WAV_DIR, { recursive: true, force: true }); fs.mkdirSync(WAV_DIR, { recursive: true });
  const req = createRequire(import.meta.url);
  const kuromoji = req('@sglkc/kuromoji'); const jieba = req('jieba-wasm'); const { pinyin } = req('pinyin-pro');
  const tk = await new Promise((res, rej) => kuromoji.builder({ dicPath: path.join(ROOT, 'node_modules/@sglkc/kuromoji/dict') }).build((e, t) => (e ? rej(e) : res(t))));
  const words = new Set(fs.readFileSync(path.join(ROOT, 'src/lib/editor/ml/kokoroJaWords.txt'), 'utf8').split('\n').filter(Boolean));
  const ja = (t) => jaToPhonemes(t, (s) => fromKuromoji(tk.tokenize(s)), words);
  const zh = (t) => zhToPhonemes(t, { segment: (s) => jieba.cut(s, true), syllables: (s) => pinyin(s, { toneType: 'num', type: 'array', v: true, toneSandhi: false, nonZh: 'removed' }) });
  const nested = path.join(path.dirname(fileURLToPath(import.meta.resolve('kokoro-js'))), '../node_modules/@huggingface/transformers');
  const { env } = await import(path.join(nested, 'dist/transformers.node.mjs'));
  env.cacheDir = process.env.HF_CACHE || '/tmp/claude-0/s/371114032132/scratchpad/hfcache';
  const { KokoroTTS } = await import('kokoro-js');
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
  const rows = [];
  for (const voice of want) {
    const lang = voice[0] === 'j' ? 'ja' : 'zh';
    for (const [kind, line] of LINES[lang]) {
      const t0 = Date.now();
      try {
        const ph = lang === 'ja' ? ja(line) : zh(line);
        const ids = tts.tokenizer(ph, { truncation: true }).input_ids;
        const audio = await tts.generate_from_ids(ids, { voice });
        const file = path.join(WAV_DIR, `${voice}-${kind}.wav`);
        await audio.save(file);
        rows.push({ voice, lang, kind, line, phonemes: ph, tokens: ids.dims?.at(-1), file, genSec: +((Date.now() - t0) / 1000).toFixed(1) });
      } catch (e) { rows.push({ voice, lang, kind, line, error: String(e.message || e) }); }
      console.log(rows.at(-1).error ? 'ERR' : 'gen', voice, kind);
    }
  }
  fs.writeFileSync(path.join(WAV_DIR, 'generated.json'), JSON.stringify(rows));
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--listen', '--out', OUT], { stdio: 'inherit', env: process.env });
  process.exit(r.status ?? 1);
}

async function listen() {
  const rows = JSON.parse(fs.readFileSync(path.join(WAV_DIR, 'generated.json'), 'utf8'));
  const { pipeline } = await import('@huggingface/transformers');
  const asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small', { dtype: 'q8' });
  const out = [];
  for (const w of rows) {
    if (w.error) { out.push(w); continue; }
    const buf = fs.readFileSync(w.file); const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const rate = dv.getUint32(24, true); const float = dv.getUint16(20, true) === 3; const bytes = dv.getUint16(34, true) / 8; const n = (buf.length - 44) / bytes;
    const f = new Float32Array(Math.floor(n / (rate / 16000)));
    for (let i = 0; i < f.length; i++) { const o = 44 + Math.floor((i * rate) / 16000) * bytes; f[i] = float ? dv.getFloat32(o, true) : dv.getInt16(o, true) / 32768; }
    const heard = (await asr(f, { language: w.lang === 'ja' ? 'japanese' : 'chinese', task: 'transcribe' })).text.trim();
    const similarityScore = +similarity(heard, w.line, w.lang).toFixed(3);
    out.push({ voice: w.voice, lang: w.lang, kind: w.kind, line: w.line, phonemes: w.phonemes, tokens: w.tokens, genSec: w.genSec, heard, similarity: similarityScore, pass: similarityScore >= THRESHOLD, durationSec: +(f.length / 16000).toFixed(2) });
    fs.rmSync(w.file, { force: true });
    console.log(w.voice, w.kind, similarityScore, heard);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), metric: 'character similarity = 1 - CER (punctuation/space removed, digits as kanji numerals on both sides)', threshold: THRESHOLD, whisper: 'onnx-community/whisper-small q8, language forced', model: 'onnx-community/Kokoro-82M-v1.0-ONNX q8 (ONNX Runtime CPU, Node)', rows: out }, null, 1));
}
