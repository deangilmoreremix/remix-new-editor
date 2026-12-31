#!/usr/bin/env node
/**
 * Word start times heard in the audio of a file (Whisper base, word timestamps, free, local).
 *   node scripts/speech-live/word-times.mjs <audio-or-video> <out.json> [language=english]
 * Writes [{ word, startSec, endSec }]. Used to compare "when an item appears" with "when its word is spoken" in an exported MP4.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { pipeline } from '@huggingface/transformers';

const [input, out, language = 'english'] = process.argv.slice(2);
if (!input || !out) { console.error('usage: word-times.mjs <file> <out.json> [language]'); process.exit(2); }
const wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wt-')), 'a.wav');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', input, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
const buf = fs.readFileSync(wav);
const samples = new Float32Array((buf.length - 44) / 2);
for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(44 + i * 2) / 32768;
const asr = await pipeline('automatic-speech-recognition', process.env.CUE_WHISPER || 'onnx-community/whisper-base_timestamped', { dtype: 'q8' });
const res = await asr(samples, { return_timestamps: 'word', language, task: 'transcribe' });
await asr.dispose?.();
const words = (res.chunks || []).map((c) => ({ word: c.text.trim(), startSec: c.timestamp[0], endSec: c.timestamp[1] }));
fs.writeFileSync(out, JSON.stringify({ model: process.env.CUE_WHISPER || "onnx-community/whisper-base_timestamped", text: res.text, transcript: res.text, words }, null, 2));
fs.rmSync(path.dirname(wav), { recursive: true, force: true });
console.log(JSON.stringify({ words: words.length, text: res.text }));
