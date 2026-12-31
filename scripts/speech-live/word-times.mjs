#!/usr/bin/env node
/**
 * Independent word times of an audio file (Whisper base, word timestamps, Transformers.js on this machine; nothing leaves it).
 *   NODE_USE_ENV_PROXY=1 node scripts/speech-live/word-times.mjs <audio.wav|mp4> <out.json> [language]
 * Writes [{ word, startSec, endSec }] and the transcript.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pipeline } from '@huggingface/transformers';

const [file, out, lang = 'english'] = process.argv.slice(2);
if (!file || !out) { console.error('usage: word-times.mjs <audio> <out.json> [language]'); process.exit(2); }
const wav = `${out}.16k.wav`;
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', wav]);
const buf = fs.readFileSync(wav);
const samples = new Float32Array((buf.length - 44) / 2);
for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(44 + i * 2) / 32768;
const asr = await pipeline('automatic-speech-recognition', process.env.CUE_WHISPER || 'onnx-community/whisper-base_timestamped', { dtype: 'q8' });
const res = await asr(samples, { return_timestamps: 'word', language: lang, task: 'transcribe' });
fs.writeFileSync(out, JSON.stringify({ transcript: res.text, words: (res.chunks || []).map((c) => ({ word: c.text.trim(), startSec: c.timestamp[0], endSec: c.timestamp[1] })) }, null, 2));
fs.rmSync(wav, { force: true });
await asr.dispose?.();
