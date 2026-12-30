#!/usr/bin/env node
/**
 * Independent word timestamps of a media file's audio (Whisper in Node, CPU): the reference the caption and cue checks compare against.
 *   NODE_USE_ENV_PROXY=1 node scripts/speech-live/captions/whisper-words.mjs <media> <out.json> [language=english]
 * Output: { model, text, words: [{ word, startSec, endSec }] }. WHISPER_WORDS_MODEL overrides the model (default whisper-small timestamped).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pipeline } from '@huggingface/transformers';

const [media, out, language = 'english'] = process.argv.slice(2);
if (!media || !out) { console.error('usage: whisper-words.mjs <media> <out.json> [language]'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-'));
const wav = path.join(tmp, 'a.wav');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', media, '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', wav]);
const buf = fs.readFileSync(wav);
const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
let off = 12, samples = null;
while (off < buf.length - 8) {
  const id = buf.toString('ascii', off, off + 4), size = dv.getUint32(off + 4, true);
  if (id === 'data') { const n = Math.floor(Math.min(size, buf.length - off - 8) / 2); samples = new Float32Array(n); for (let i = 0; i < n; i++) samples[i] = dv.getInt16(off + 8 + i * 2, true) / 32768; break; }
  off += 8 + size;
}
const model = process.env.WHISPER_WORDS_MODEL || 'onnx-community/whisper-small_timestamped';
const asr = await pipeline('automatic-speech-recognition', model, { dtype: 'q8' });
const r = await asr(samples, { language, task: 'transcribe', return_timestamps: 'word' });
const words = (r.chunks || []).map((c) => ({ word: String(c.text).trim(), startSec: Number(c.timestamp[0].toFixed(3)), endSec: Number((c.timestamp[1] ?? c.timestamp[0]).toFixed(3)) })).filter((w) => w.word);
fs.writeFileSync(out, JSON.stringify({ model, text: r.text.trim(), words }, null, 2));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(r.text.trim(), words.length);
