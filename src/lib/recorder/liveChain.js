// src/lib/recorder/liveChain.js
//
// The microphone's live processing for a take, in ONE AudioContext: input gain (+ limiter) -> RNNoise noise removal -> voice leveler.
// Each stage used to open its own AudioContext and its own MediaStream hop, and every hop added about 16 to 20 ms, so the recorded sound
// ran 30 ms (noise removal alone) to about 97 ms (all three stages) behind the picture, which the recorder takes straight from the camera.
// One context has one input hop and one output hop whatever is switched on, and the delay of the chain can be told (the noise worklet's own
// delay is one frame), so the recorder holds the picture back by that much
// (delayVideo.js). The single stages (gainStream.js, rnnoiseStream.js, levelStream.js) stay for the microphone test and as the way out.
//
// Existing parts only: Web Audio, AudioWorklet, the RNNoise and leveler worklets. Nothing is uploaded. Every stage keeps its way out: a stage
// that cannot start is left out (and the reason is returned); if the context itself cannot be made the original stream is returned.
import levelUrl from './voiceLeveler.worklet.js?worker&url';
import noiseUrl from './rnnoise.worklet.js?worker&url';
import { clampGain } from './gainStream.js';
import { RATE, loadModelBytes, canRunLocally } from '../outreach/rnnoise.js';
import { cleanAmount, FRAME } from '../outreach/rnnoiseEngine.js';

/** How many of the context's render periods (baseLatency) the microphone-in plus recorder-out hops of a one-context chain add (measured on Chromium). */
export const HOPS_IN_PERIODS = 2.5;
/** The noise worklet's own delay: one frame is collected before it plays (the model's late answer is already aligned with the delayed original). Measured, see the tracker. */
export const NOISE_LATENCY_SAMPLES = FRAME;
const READY_MS = 4000;

/**
 * @param {MediaStream} stream  a stream whose first audio track is the microphone (it is not stopped by this)
 * @param {{ micGain?: number, rnnoise?: boolean, rnnoiseAmount?: number, voiceLeveler?: boolean }} settings  (the recorder's audio settings)
 * @param {object} [deps]  AudioCtx, Stream, NodeCtor, loadBytes, canRun, agreed, moduleUrls, readyMs
 * @returns {Promise<{ stream: MediaStream, applied: string[], skipped: string[], denoiseReason: string, levelFailed: boolean, latencyMs: number, setGain?: Function, setAmount?: Function, stop: () => void }>}
 */
export async function buildLiveChain(stream, settings = {}, deps = {}) {
  const {
    AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext,
    Stream = globalThis.MediaStream,
    NodeCtor = globalThis.AudioWorkletNode,
    loadBytes = loadModelBytes, canRun = canRunLocally, agreed,
    moduleUrls = { noise: noiseUrl, level: levelUrl }, readyMs = READY_MS,
  } = deps;
  const plain = { stream, applied: [], skipped: [], denoiseReason: '', levelFailed: false, latencyMs: 0, stop() {} };
  const track = stream?.getAudioTracks?.()[0];
  const gain = Math.abs(Number(settings.micGain ?? 1) - 1) >= 0.01 ? clampGain(settings.micGain) : 1;
  let wantNoise = !!settings.rnnoise; let wantLevel = !!settings.voiceLeveler;
  if (!track || !AudioCtx || !Stream || (gain === 1 && !wantNoise && !wantLevel)) return plain;
  let denoiseReason = '';
  if (wantNoise && (!NodeCtor || !canRun() || !('audioWorklet' in (AudioCtx.prototype || {})))) { wantNoise = false; denoiseReason = 'this browser cannot run it'; }
  if (wantLevel && (!NodeCtor || !('audioWorklet' in (AudioCtx.prototype || {})))) wantLevel = false;
  const levelFailedEarly = !!settings.voiceLeveler && !wantLevel;
  const skippedEarly = [...(settings.rnnoise && !wantNoise ? [`noise removal (${denoiseReason})`] : []), ...(levelFailedEarly ? ['voice leveler'] : [])];
  if (gain === 1 && !wantNoise && !wantLevel) return { ...plain, denoiseReason, levelFailed: levelFailedEarly, skipped: skippedEarly };

  let ctx;
  const tidy = [];
  const release = () => { for (const f of tidy.splice(0).reverse()) { try { f(); } catch { /* gone */ } } try { ctx?.close?.()?.catch?.(() => {}); } catch { /* gone */ } };
  try {
    // 48 kHz when the noise stage is used (the browser then does the rate conversion); otherwise the device's own rate.
    try { ctx = new AudioCtx({ ...(wantNoise ? { sampleRate: RATE } : {}), latencyHint: 'interactive' }); } catch { ctx = new AudioCtx(); }
    const source = ctx.createMediaStreamSource(new Stream([track]));
    tidy.push(() => source.disconnect());
    let cur = source; const applied = []; const skipped = [...skippedEarly.filter((s) => !s.startsWith('noise removal'))];
    const handle = {};
    if (gain !== 1) {
      const node = ctx.createGain(); node.gain.value = gain;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.08;
      cur.connect(node); node.connect(limiter); cur = limiter;
      handle.setGain = (v) => { try { node.gain.value = clampGain(v); } catch { /* gone */ } };
      tidy.push(() => { node.disconnect(); limiter.disconnect(); });
      applied.push('input gain');
    }
    let noise = null;
    if (wantNoise) {
      try {
        const wasmBinary = await loadBytes(agreed === undefined ? {} : { agreed });
        await ctx.audioWorklet.addModule(moduleUrls.noise);
        const node = new NodeCtor(ctx, 'rnnoise-suppressor', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', processorOptions: { wasmBinary, amount: cleanAmount(settings.rnnoiseAmount ?? 0.8) } });
        await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('the noise remover did not start')), readyMs);
          node.port.onmessage = (e) => { if (e.data === 'ready') { clearTimeout(t); resolve(); } else if (e.data === 'failed') { clearTimeout(t); reject(new Error('the noise model would not start')); } };
        });
        cur.connect(node); cur = node; noise = node;
        handle.setAmount = (a) => { try { node.port.postMessage({ amount: cleanAmount(a) }); } catch { /* gone */ } };
        tidy.push(() => { try { node.port.postMessage('destroy'); } catch { /* gone */ } node.disconnect(); });
        applied.push('noise removal');
      } catch (err) { denoiseReason = err?.message || 'it could not start'; skipped.push(`noise removal (${denoiseReason})`); }
    }
    let levelFailed = levelFailedEarly;
    if (wantLevel) {
      try {
        await ctx.audioWorklet.addModule(moduleUrls.level);
        const node = new NodeCtor(ctx, 'voice-leveler', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
        cur.connect(node); cur = node; tidy.push(() => node.disconnect()); applied.push('voice leveler');
      } catch { levelFailed = true; skipped.push('voice leveler'); }
    }
    if (!applied.length) { release(); return { ...plain, skipped, denoiseReason, levelFailed }; }
    const dest = ctx.createMediaStreamDestination();
    cur.connect(dest); tidy.push(() => dest.disconnect?.());
    await ctx.resume?.();
    const processed = dest.stream.getAudioTracks()[0];
    if (!processed) throw new Error('no processed track');
    const out = new Stream([...(stream.getVideoTracks?.() || []), processed]);
    // Stopping the take stops the original microphone too (the recorder stops every sourceTrack and every track of the stream).
    out.sourceTracks = [...(stream.sourceTracks || []), track];
    out.stopMix = stream.stopMix; // a mixer behind this stream (computer sound + microphone) is still closed with the take
    // The chain's own delay: the noise stage plus the context's input and output hops (about 2.5 render periods, calibrated on this app's own Chromium measurements: gain-only, noise-only and leveler-only takes; an estimate on other devices).
    const hops = Number(ctx.baseLatency) > 0 ? HOPS_IN_PERIODS * Number(ctx.baseLatency) * 1000 : 0;
    const latencyMs = (noise ? (NOISE_LATENCY_SAMPLES / ctx.sampleRate) * 1000 : 0) + hops;
    return { ...handle, stream: out, applied, skipped, denoiseReason, levelFailed, latencyMs, stop() { try { processed.stop(); } catch { /* gone */ } release(); } };
  } catch {
    release();
    return plain;
  }
}

/**
 * The chain for every source that has sound.
 * @returns {Promise<{ sources: object[], stops: (() => void)[], applied: number, denoiseReason: string, levelFailed: boolean, latencyMs: number, skipped: string[] }>}
 */
export async function buildLiveChains(sources, settings, deps) {
  const stops = []; const out = []; let applied = 0; let denoiseReason = ''; let levelFailed = false; let latencyMs = 0; const skipped = [];
  for (const s of sources) {
    if (!s.stream?.getAudioTracks?.().length) { out.push(s); continue; }
    const r = await buildLiveChain(s.stream, settings, deps);
    denoiseReason = denoiseReason || r.denoiseReason; levelFailed = levelFailed || r.levelFailed;
    for (const k of r.skipped) if (!skipped.includes(k)) skipped.push(k);
    if (r.applied.length) { applied += 1; stops.push(r.stop); latencyMs = Math.max(latencyMs, r.latencyMs); out.push({ ...s, stream: r.stream }); } else out.push(s);
  }
  return { sources: out, stops, applied, denoiseReason, levelFailed, latencyMs, skipped };
}
