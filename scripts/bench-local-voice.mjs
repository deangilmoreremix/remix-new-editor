// Measures the local voice model for real: load time, inference time, output duration, sample rate and whether the audio is silent.
// Node + onnxruntime-node (CPU), NOT a browser: browser WASM / WebGPU speed is a different number and is not measured here.
//
//   1. Download the files once (Node's fetch ignores proxies, so use curl):
//        M=models/onnx-community/Kokoro-82M-v1.0-ONNX; B=https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main
//        mkdir -p $M/onnx $M/voices; for f in config.json tokenizer.json tokenizer_config.json onnx/model_quantized.onnx voices/af_heart.bin; do curl -sL -o $M/$f $B/$f; done
//   2. node scripts/bench-local-voice.mjs ./models
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] || './models');
const kokoroDir = resolve('node_modules/kokoro-js');
const { KokoroTTS } = await import(pathToFileURL(`${kokoroDir}/dist/kokoro.js`).href);
const { env } = await import(pathToFileURL(`${kokoroDir}/node_modules/@huggingface/transformers/dist/transformers.node.mjs`).href);
env.localModelPath = `${root}/`; env.allowRemoteModels = false; env.allowLocalModels = true;

const t0 = Date.now();
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
console.log(JSON.stringify({ loadMs: Date.now() - t0 }));
const lines = ['Hi Alex!', 'Hi Alex, I made this for ABC Roofing in Austin. Book your free estimate today.', 'Hi Nguyen, this is for Cholula Foods.'];
for (const speed of [1, 1.25]) {
  for (const text of lines) {
    const s = Date.now();
    const a = await tts.generate(text, { voice: 'af_heart', speed });
    const ms = Date.now() - s;
    let peak = 0; let sum = 0;
    for (const v of a.audio) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
    const sec = a.audio.length / a.sampling_rate;
    const rms = Math.sqrt(sum / a.audio.length);
    console.log(JSON.stringify({ text, speed, ms, sampleRate: a.sampling_rate, seconds: +sec.toFixed(2), rms: +rms.toFixed(4), peak: +peak.toFixed(3), realTimeFactor: +(ms / 1000 / sec).toFixed(2), silent: rms < 1e-4 }));
  }
}
