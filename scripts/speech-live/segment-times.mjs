#!/usr/bin/env node
/**
 * Whisper segment times plus the last audible moment, for a dubbed file: where each heard segment starts and ends, and where the last sound stops.
 * Usage: node scripts/speech-live/segment-times.mjs <audio-or-video file> <language code> <out.json>
 * The last sound comes from ffmpeg silencedetect (energy, -35 dB, 0.25 s), which is more exact than Whisper's segment ends; both are written.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pipeline } from '@huggingface/transformers'

const [file, lang = 'en', out] = process.argv.slice(2)
if (!file || !out) { console.error('usage: segment-times.mjs <file> <lang> <out.json>'); process.exit(2) }
const LANG = { en: 'english', ja: 'japanese', zh: 'chinese', ar: 'arabic', es: 'spanish', fr: 'french' }
const tmp = path.join(path.dirname(out), `.seg-${path.basename(file)}.wav`)
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', tmp])
const buf = fs.readFileSync(tmp)
const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
let off = 12, samples
while (off < buf.length - 8) {
  const id = buf.toString('ascii', off, off + 4), size = dv.getUint32(off + 4, true)
  if (id === 'data') { const n = size / 2; samples = new Float32Array(n); for (let i = 0; i < n; i++) samples[i] = dv.getInt16(off + 8 + i * 2, true) / 32768; break }
  off += 8 + size
}
const asr = await pipeline('automatic-speech-recognition', process.env.WHISPER_MODEL || 'onnx-community/whisper-small', { dtype: 'q8' })
const r = await asr(samples, { language: LANG[lang] ?? lang, task: 'transcribe', return_timestamps: true })
const durationSec = samples.length / 16000
// ffmpeg writes silencedetect to stderr
const log = execFileSync('sh', ['-c', `ffmpeg -v info -i '${tmp}' -af silencedetect=noise=-35dB:d=0.25 -f null - 2>&1 || true`], { encoding: 'utf8' })
const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]))
const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]))
// the last sound ends where the final silence begins: the last silence that runs to the end of the file (ffmpeg closes it at the file end, so it may or may not have an end line)
const lastStart = starts.length ? starts[starts.length - 1] : null
const lastEnd = ends.length ? ends[ends.length - 1] : null
const trailing = lastStart !== null && (lastEnd === null || lastEnd < lastStart || lastEnd >= durationSec - 0.15)
const lastSoundSec = trailing ? lastStart : durationSec
const firstSoundSec = starts.length && starts[0] < 0.05 && ends.length ? ends[0] : 0
const chunks = (r.chunks || []).map((c) => ({ text: c.text.trim(), startSec: c.timestamp[0], endSec: c.timestamp[1] }))
fs.writeFileSync(out, JSON.stringify({ file: path.basename(file), lang, durationSec, text: r.text.trim(), chunks, whisperLastSegmentEndSec: chunks.length ? chunks[chunks.length - 1].endSec : null, lastSoundSec, firstSoundSec }, null, 2))
fs.rmSync(tmp, { force: true })
console.log(JSON.stringify({ file: path.basename(file), durationSec, lastSoundSec, whisperLastSegmentEndSec: chunks.at(-1)?.endSec }))
