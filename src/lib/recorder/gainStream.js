// src/lib/recorder/gainStream.js
//
// Microphone input gain for the recorder: a GainNode followed by a fast limiter (DynamicsCompressorNode set up as a brick-wall
// at about -3 dBFS), so turning a quiet microphone up cannot clip. Plain Web Audio (no worklet, no WebAssembly), so it runs in every
// browser that has AudioContext. Like the other stages it has a way out: when anything is missing or fails the original stream is
// returned untouched. Nothing is uploaded.

export const GAIN_RANGE = Object.freeze([0.25, 4]); // x0.25 (-12 dB) .. x4 (+12 dB)
export const clampGain = (v, d = 1) => { const n = Number(v); return Number.isFinite(n) ? Math.min(GAIN_RANGE[1], Math.max(GAIN_RANGE[0], n)) : d; };
export const gainDb = (g) => 20 * Math.log10(clampGain(g));
export const gainLabel = (g) => { const d = Math.round(gainDb(g) * 10) / 10; return d === 0 ? '0 dB (as the microphone)' : `${d > 0 ? '+' : ''}${d} dB`; };

/**
 * @returns {Promise<{ stream: MediaStream, gained: boolean, stop: () => void }>}
 */
export async function gainStream(stream, gain, {
  AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext,
  Stream = globalThis.MediaStream,
} = {}) {
  const passthrough = { stream, gained: false, stop() {} };
  const g = clampGain(gain);
  const track = stream?.getAudioTracks?.()[0];
  if (!track || !AudioCtx || !Stream || Math.abs(g - 1) < 0.01) return passthrough;
  let ctx;
  try {
    ctx = new AudioCtx({ latencyHint: 'interactive' });
    const source = ctx.createMediaStreamSource(new Stream([track]));
    const node = ctx.createGain(); node.gain.value = g;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.08;
    const dest = ctx.createMediaStreamDestination();
    source.connect(node); node.connect(limiter); limiter.connect(dest);
    await ctx.resume?.();
    const processed = dest.stream.getAudioTracks()[0];
    if (!processed) throw new Error('no processed track');
    const out = new Stream([...(stream.getVideoTracks?.() || []), processed]);
    out.sourceTracks = [...(stream.sourceTracks || []), track];
    out.stopMix = stream.stopMix;
    return {
      stream: out, gained: true,
      setGain(v) { try { node.gain.value = clampGain(v); } catch { /* gone */ } },
      stop() { try { source.disconnect(); node.disconnect(); limiter.disconnect(); } catch { /* gone */ } processed.stop(); ctx.close?.().catch?.(() => {}); },
    };
  } catch {
    try { ctx?.close?.(); } catch { /* gone */ }
    return passthrough;
  }
}

/** Apply the gain to every source that has sound. */
export async function gainSources(sources, gain, deps) {
  const stops = []; let gained = 0; const out = [];
  for (const s of sources) {
    if (!s.stream?.getAudioTracks?.().length) { out.push(s); continue; }
    const r = await gainStream(s.stream, gain, deps);
    if (r.gained) { gained += 1; stops.push(r.stop); out.push({ ...s, stream: r.stream }); } else out.push(s);
  }
  return { sources: out, stops, gained };
}
