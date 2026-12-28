#!/usr/bin/env node
/**
 * Independent check of a rendered MP4: when is a word HEARD (Whisper word timestamps on the exported audio), and when does the picture
 * change (frame differences of the exported video)? The cue is right when the picture changes at the time the word is heard.
 *
 * Usage: NODE_USE_ENV_PROXY=1 node scripts/speech-live/cue-check.mjs <video.mp4> <word> <outDir> [expectedCueSec]
 * Writes <outDir>/cue-check.json (word times, per-frame difference series, the change frame) and PNG frames around the change.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pipeline } from '@huggingface/transformers'

const [video, word, outDir, expected] = process.argv.slice(2)
if (!video || !word || !outDir) { console.error('usage: cue-check.mjs <video.mp4> <word> <outDir> [expectedCueSec]'); process.exit(2) }
fs.mkdirSync(outDir, { recursive: true })
const run = (c, a) => execFileSync(c, a, { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024 })

// 1. when the word is heard: Whisper (word timestamps) over the audio that is IN the MP4
const wav = path.join(outDir, 'cue-audio.wav')
run('ffmpeg', ['-y', '-v', 'error', '-i', video, '-vn', '-ac', '1', '-ar', '16000', wav])
const buf = fs.readFileSync(wav)
const samples = new Float32Array((buf.length - 44) / 2)
for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(44 + i * 2) / 32768
const asr = await pipeline('automatic-speech-recognition', process.env.CUE_WHISPER || 'onnx-community/whisper-base_timestamped', { dtype: 'q8' })
const out = await asr(samples, { return_timestamps: 'word', language: 'english', task: 'transcribe' })
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const heard = (out.chunks || []).map((c) => ({ word: c.text.trim(), startSec: c.timestamp[0], endSec: c.timestamp[1] }))
// one letter of spelling difference is accepted: Whisper spells by sound ("apointment")
const near = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, miss = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue } if (++miss > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++ } } return miss + (a.length - i) + (b.length - j) <= 1 }
const hit = heard.find((h) => norm(h.word) === norm(word)) || heard.find((h) => norm(h.word).includes(norm(word))) || heard.find((h) => near(norm(h.word), norm(word)))

// 2. when the picture changes: mean absolute difference between consecutive 12 fps frames (160x160 grey), over the whole exported video
const FPS = 12, N = 160
const raw = run('ffmpeg', ['-v', 'error', '-i', video, '-vf', `fps=${FPS},scale=${N}:${N},format=gray`, '-f', 'rawvideo', '-'])
const frames = Math.floor(raw.length / (N * N))
const diffs = []
for (let f = 1; f < frames; f++) {
  let sum = 0
  for (let i = 0; i < N * N; i++) sum += Math.abs(raw[f * N * N + i] - raw[(f - 1) * N * N + i])
  diffs.push({ t: f / FPS, diff: +(sum / (N * N)).toFixed(3) })
}
// the cue is the largest step in the window around where the word is heard (the picture also changes at other moments)
const around = hit ? diffs.filter((d) => Math.abs(d.t - hit.startSec) <= 1.0) : diffs
const peak = around.reduce((a, b) => (b.diff > a.diff ? b : a), around[0])
const result = { video, word, heard: hit ?? null, transcript: out.text, changeAtSec: peak?.t ?? null, changeDiff: peak?.diff ?? null, expectedCueSec: expected ? Number(expected) : null,
  offsetSec: hit && peak ? +(peak.t - hit.startSec).toFixed(2) : null, diffs }
fs.writeFileSync(path.join(outDir, 'cue-check.json'), JSON.stringify(result, null, 2))
if (peak) for (const [name, t] of [['before', peak.t - 0.5], ['after', peak.t + 0.3]]) run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, t)), '-i', video, '-frames:v', '1', path.join(outDir, `cue-frame-${name}.png`)])
console.log(JSON.stringify({ heard: hit, changeAtSec: result.changeAtSec, offsetSec: result.offsetSec, transcript: out.text }, null, 1))
