/**
 * Small PCM helpers shared by the audio tools in this folder (time stretch, noise reduction): decode any browser-playable file to mono
 * Float32 at a chosen rate, and write mono 16-bit WAV. Browser only for decoding (needs OfflineAudioContext); encodeWav16 is pure.
 */

const blobBytes = (b) => (typeof b.arrayBuffer === 'function' ? b.arrayBuffer() : new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(b); }));

/** Mono Float32 samples of an audio file or URL, resampled by the browser to `sampleRate`. Several channels are averaged. */
export async function decodeToMono(source, sampleRate = 48000) {
  const bytes = source instanceof Blob ? await blobBytes(source) : await (await fetch(source)).arrayBuffer();
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctx) throw new Error('This browser cannot decode audio here.');
  let buf;
  try { buf = await new Ctx(1, 1, sampleRate).decodeAudioData(bytes); } catch { throw new Error('That file could not be decoded as audio.'); }
  const n = buf.length;
  const out = new Float32Array(n);
  const ch = buf.numberOfChannels;
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ch; }
  return { samples: out, sampleRate: buf.sampleRate };
}

/** 16-bit mono PCM WAV. Samples are clamped to -1..1. */
export function encodeWav16(samples, sampleRate) {
  const n = samples.length;
  const dv = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true); dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, samples[i])); dv.setInt16(44 + i * 2, v < 0 ? v * 32768 : v * 32767, true); }
  return new Blob([dv], { type: 'audio/wav' });
}
