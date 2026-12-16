#!/usr/bin/env node
/**
 * Transcribes generated WAVs with a real Whisper model (Transformers.js, CPU) and compares with the text that was spoken.
 * Usage: NODE_USE_ENV_PROXY=1 node scripts/speech-live/whisper-verify.mjs <dir> <prefix> <samples.json>
 *   samples.json: { "<lang>": "<spoken text>" }   files read: <dir>/<prefix>-<lang>.wav   result: <dir>/<prefix>-whisper.json
 * Agreement shows the speech is intelligible. It is NOT proof of correct pronunciation.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from '@huggingface/transformers'
import { foldScript } from './scriptFold.mjs'

const [dir, prefix = 'speech', samplesFile] = process.argv.slice(2)
if (!dir || !samplesFile) { console.error('usage: whisper-verify.mjs <dir> <prefix> <samples.json>'); process.exit(2) }
const EXPECT = JSON.parse(fs.readFileSync(samplesFile, 'utf8'))
const LANG_NAME = { en: 'english', es: 'spanish', fr: 'french', de: 'german', ja: 'japanese', zh: 'chinese', hi: 'hindi', ar: 'arabic', ko: 'korean', it: 'italian', pt: 'portuguese', ru: 'russian', tr: 'turkish', nl: 'dutch', pl: 'polish', vi: 'vietnamese', id: 'indonesian', uk: 'ukrainian', el: 'greek', cs: 'czech', sv: 'swedish', fi: 'finnish', da: 'danish', hu: 'hungarian', ro: 'romanian', bg: 'bulgarian', hr: 'croatian', sk: 'slovak', sl: 'slovenian', et: 'estonian', lt: 'lithuanian', lv: 'latvian', is: 'icelandic', ka: 'georgian', sr: 'serbian', cy: 'welsh', ne: 'nepali', fa: 'persian', kk: 'kazakh', ca: 'catalan', no: 'norwegian', sw: 'swahili', lb: 'luxembourgish' }

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\p{P}\p{S}\s\p{M}]+/gu, '')
function similarity(a, b) {
  const x = norm(a), y = norm(b)
  if (!x.length && !y.length) return 1
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    const cur = [i]
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))
    prev = cur
  }
  return 1 - prev[y.length] / Math.max(x.length, y.length)
}
function readWav16k(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let off = 12, rate = 0
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4), size = dv.getUint32(off + 4, true)
    if (id === 'fmt ') rate = dv.getUint32(off + 12, true)
    if (id === 'data') {
      const n = size / 2, s = new Float32Array(n)
      for (let i = 0; i < n; i++) s[i] = dv.getInt16(off + 8 + i * 2, true) / 32768
      const ratio = rate / 16000, out = new Float32Array(Math.floor(n / ratio))
      for (let i = 0; i < out.length; i++) { const p = i * ratio, k = Math.floor(p), f = p - k; out[i] = s[k] * (1 - f) + (s[k + 1] ?? s[k]) * f }
      return out
    }
    off += 8 + size
  }
  throw new Error('no data chunk')
}

const model = process.env.WHISPER_MODEL || 'onnx-community/whisper-small'
const asr = await pipeline('automatic-speech-recognition', model, { dtype: 'q8' })
const rows = []
for (const [lang, expected] of Object.entries(EXPECT)) {
  const f = path.join(dir, `${prefix}-${lang}.wav`)
  if (!fs.existsSync(f)) continue
  const lc = lang.split('__').pop() // keys may be `<id>__<lang>` so one run can check many files of one language
  const audio = readWav16k(fs.readFileSync(f))
  let out = await asr(audio, { language: LANG_NAME[lc] ?? lc, task: 'transcribe' })
  // Whisper-small can fall into a repetition loop on languages it knows little of: decode once more with a repetition guard (the listener failing, not the voice)
  if (/(\S+)(\s+\1){5,}/u.test(out.text)) out = await asr(audio, { language: LANG_NAME[lc] ?? lc, task: 'transcribe', no_repeat_ngram_size: 3, repetition_penalty: 1.3 })
  rows.push({ lang, similarity: +similarity(foldScript(lc, out.text), foldScript(lc, expected)).toFixed(2), expected, heard: out.text.trim() })
}
fs.writeFileSync(path.join(dir, `${prefix}-whisper.json`), JSON.stringify({ model, rows }, null, 2))
for (const r of rows) console.log(`${r.lang}\t${r.similarity}\t${r.heard}`)
