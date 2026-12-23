// src/lib/recorder/rnnoiseStream.js
//
// Run a recording's microphone sound through RNNoise while recording (an AudioWorklet), with the same safe way out as levelStream.js:
// no AudioWorklet, no WebAssembly, the model not agreed to or not downloadable, a worklet that does not report ready in time, or any
// other error returns the ORIGINAL stream untouched, so the take is recorded exactly as it would have been. Sound is processed on this
// device. The worklet adds about 20 ms of delay to the recorded sound (the picture is not delayed).
import workletUrl from './rnnoise.worklet.js?worker&url';
import { RATE, loadModelBytes, canRunLocally } from '../outreach/rnnoise.js';
import { cleanAmount } from '../outreach/rnnoiseEngine.js';

const NAME = 'rnnoise-suppressor';
const READY_MS = 4000;

/**
 * @returns {Promise<{ stream: MediaStream, cleaned: boolean, reason?: string, stop: () => void, setAmount: (a:number)=>void }>}
 */
export async function rnnoiseStream(stream, {
  amount = 0.8, agreed, loadBytes = loadModelBytes, canRun = canRunLocally,
  AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext,
  NodeCtor = globalThis.AudioWorkletNode,
  Stream = globalThis.MediaStream,
  moduleUrl = workletUrl, readyMs = READY_MS,
} = {}) {
  const passthrough = (reason) => ({ stream, cleaned: false, reason, stop() {}, setAmount() {} });
  const track = stream?.getAudioTracks?.()[0];
  if (!track) return passthrough('no sound');
  if (!AudioCtx || !NodeCtor || !Stream || !canRun()) return passthrough('this browser cannot run it');
  let ctx;
  try {
    const wasmBinary = await loadBytes(agreed === undefined ? {} : { agreed });
    ctx = new AudioCtx({ sampleRate: RATE }); // the model works at 48 kHz
    if (!ctx.audioWorklet?.addModule) throw new Error('no AudioWorklet');
    await ctx.audioWorklet.addModule(moduleUrl);
    const source = ctx.createMediaStreamSource(new Stream([track]));
    const node = new NodeCtor(ctx, NAME, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', processorOptions: { wasmBinary, amount: cleanAmount(amount) } });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('the noise remover did not start')), readyMs);
      node.port.onmessage = (e) => { if (e.data === 'ready') { clearTimeout(t); resolve(); } else if (e.data === 'failed') { clearTimeout(t); reject(new Error('the noise model would not start')); } };
    });
    const dest = ctx.createMediaStreamDestination();
    source.connect(node); node.connect(dest);
    await ctx.resume?.();
    const processed = dest.stream.getAudioTracks()[0];
    if (!processed) throw new Error('no processed track');
    const out = new Stream([...(stream.getVideoTracks?.() || []), processed]);
    out.sourceTracks = [...(stream.sourceTracks || []), track];
    out.stopMix = stream.stopMix;
    return {
      stream: out, cleaned: true,
      setAmount: (a) => { try { node.port.postMessage({ amount: cleanAmount(a) }); } catch { /* gone */ } },
      stop() { try { node.port.postMessage('destroy'); source.disconnect(); node.disconnect(); } catch { /* gone */ } ctx.close?.().catch?.(() => {}); },
    };
  } catch (err) {
    try { ctx?.close?.(); } catch { /* gone */ }
    return passthrough(err?.message || 'it could not start');
  }
}

/** Clean every source that has sound. `failed` is true when some source had sound but was recorded as it was; `reason` says why. */
export async function rnnoiseSources(sources, deps) {
  const stops = []; let cleaned = 0; let failed = false; let reason = '';
  const out = [];
  for (const s of sources) {
    if (!s.stream?.getAudioTracks?.().length) { out.push(s); continue; }
    const r = await rnnoiseStream(s.stream, deps);
    if (r.cleaned) { cleaned += 1; stops.push(r.stop); out.push({ ...s, stream: r.stream }); } else { failed = true; reason = reason || r.reason || ''; out.push(s); }
  }
  return { sources: out, stops, cleaned, failed, reason };
}
