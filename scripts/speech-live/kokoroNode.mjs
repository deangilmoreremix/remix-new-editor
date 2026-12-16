#!/usr/bin/env node
/**
 * Node side of the voice matrix for the free English Kokoro voices ("local" provider): the same model (onnx-community/Kokoro-82M-v1.0-ONNX, q8)
 * and the same voice style files as the app, run through kokoro-js on ONNX Runtime in Node. Separate process because kokoro-js ships its own
 * onnxruntime-node and cannot share a process with the project's Whisper runtime.
 *   node scripts/speech-live/kokoroNode.mjs <cases.json> <outDir>      cases: [{ id, voice, text }]  -> <outDir>/<id>.wav and <outDir>/kokoro-node.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [casesFile, outDir] = process.argv.slice(2);
const cases = JSON.parse(fs.readFileSync(casesFile, 'utf8'));
const nested = path.join(path.dirname(fileURLToPath(import.meta.resolve('kokoro-js'))), '../node_modules/@huggingface/transformers');
const { env } = await import(path.join(nested, 'dist/transformers.node.mjs'));
env.cacheDir = process.env.HF_CACHE || '/tmp/claude-0/s/371114032132/scratchpad/hfcache';
const { KokoroTTS } = await import('kokoro-js');
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
const out = [];
for (const c of cases) {
  const t0 = Date.now();
  const file = `${c.id.replace(/[^\w.-]+/g, '_')}.wav`;
  try {
    const audio = await tts.generate(c.text, { voice: c.voice });
    await audio.save(path.join(outDir, file));
    out.push({ id: c.id, file, genSec: +((Date.now() - t0) / 1000).toFixed(1) });
  } catch (e) { out.push({ id: c.id, file, genSec: +((Date.now() - t0) / 1000).toFixed(1), error: String(e.message || e) }); }
  console.log(out.at(-1).error ? 'ERR' : 'ok ', c.id);
}
fs.writeFileSync(path.join(outDir, 'kokoro-node.json'), JSON.stringify(out));
