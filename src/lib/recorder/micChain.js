// src/lib/recorder/micChain.js
//
// The microphone's processing chain as one call, used by the "Test my microphone" original-vs-enhanced listen: input gain, then
// RNNoise noise removal (denoiseStream.js), then the voice leveler (levelStream.js), exactly the stages a take uses, each with its own
// way out. Returns the processed stream plus what actually ran, so the panel can say so honestly.
import { gainStream } from './gainStream.js';

/**
 * @param {MediaStream} stream  a stream whose first audio track is the microphone (it is not stopped by this)
 * @param {{ micGain?: number, rnnoise?: boolean, rnnoiseAmount?: number, voiceLeveler?: boolean }} settings
 * @returns {Promise<{ stream: MediaStream, applied: string[], skipped: string[], stop: () => void }>}
 */
export async function buildMicChain(stream, settings = {}, deps = {}) {
  const applied = []; const skipped = []; const stops = [];
  let cur = stream;
  const gain = Number(settings.micGain ?? 1);
  if (Math.abs(gain - 1) >= 0.01) {
    const r = await (deps.gainStream || gainStream)(cur, gain, deps);
    if (r.gained) { cur = r.stream; stops.push(r.stop); applied.push('input gain'); } else skipped.push('input gain');
  }
  if (settings.rnnoise) {
    try {
      const { rnnoiseStream } = deps.denoiseModule || await import('./rnnoiseStream.js');
      const r = await rnnoiseStream(cur, { ...deps, amount: settings.rnnoiseAmount ?? 0.8 });
      if (r.cleaned) { cur = r.stream; stops.push(r.stop); applied.push('noise removal'); } else skipped.push(`noise removal (${r.reason || 'not available'})`);
    } catch (err) { skipped.push(`noise removal (${err?.message || 'could not load'})`); }
  }
  if (settings.voiceLeveler) {
    try {
      const { levelStream } = deps.levelModule || await import('./levelStream.js');
      const r = await levelStream(cur, deps);
      if (r.leveled) { cur = r.stream; stops.push(r.stop); applied.push('voice leveler'); } else skipped.push('voice leveler');
    } catch { skipped.push('voice leveler'); }
  }
  return { stream: cur, applied, skipped, stop: () => stops.reverse().forEach((f) => { try { f(); } catch { /* gone */ } }) };
}
