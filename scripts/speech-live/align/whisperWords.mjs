#!/usr/bin/env node
/**
 * Word times heard in an audio file by the same Whisper model the app uses for timing (onnx-community/whisper-base_timestamped, CPU).
 * Usage: NODE_USE_ENV_PROXY=1 node scripts/speech-live/align/whisperWords.mjs <file> <language code> <out.json> [more files...]
 * Several files after the first triple may be given as <file> <lang> <out.json> repeated. Words: [{ word, startSec, endSec }].
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { pipeline, env } from '@huggingface/transformers'

env.cacheDir = process.env.HF_CACHE || path.join(os.tmpdir(), 'ss-managed', 'align-hf-cache')
const args = process.argv.slice(2)
if (args.length < 3 || args.length % 3) { console.error('usage: whisperWords.mjs <file> <lang> <out.json> [...]'); process.exit(2) }
const LANG = { en: 'english', es: 'spanish', fr: 'french', de: 'german' }
const asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base_timestamped', { dtype: 'q8' })
const tmp = path.join(os.tmpdir(), `ww-${process.pid}.wav`)
for (let i = 0; i < args.length; i += 3) {
  const [file, lang, out] = args.slice(i, i + 3)
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', tmp])
  const buf = fs.readFileSync(tmp)
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let off = 12, samples
  while (off < buf.length - 8) { const id = buf.toString('ascii', off, off + 4), size = dv.getUint32(off + 4, true); if (id === 'data') { const n = size / 2; samples = new Float32Array(n); for (let k = 0; k < n; k++) samples[k] = dv.getInt16(off + 8 + k * 2, true) / 32768; break } off += 8 + size }
  const r = await asr(samples, { language: LANG[lang] ?? lang, task: 'transcribe', return_timestamps: 'word' })
  const words = (r.chunks || []).map((c) => ({ word: c.text.trim(), startSec: +c.timestamp[0].toFixed(3), endSec: +(c.timestamp[1] ?? c.timestamp[0]).toFixed(3) })).filter((w) => w.word)
  fs.writeFileSync(out, JSON.stringify({ file: path.basename(file), text: r.text.trim(), words }, null, 2))
  console.log(path.basename(file), '->', words.length, 'words:', r.text.trim().slice(0, 100))
}
fs.rmSync(tmp, { force: true })
