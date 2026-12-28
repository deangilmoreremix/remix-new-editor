// Test helper: the recorder modal now builds its microphone chain with liveChain.js (one audio context). The modal tests fake the audio graph, so
// this stands in for liveChain.buildLiveChains by running the (faked) single stages in the same order: gain, noise removal, voice leveler.
export function chainFromStages({ gainSources, rnnoiseSources, levelSources }) {
  return async (sources, settings, deps = {}) => {
    let cur = sources; const stops = []; const skipped = []; let denoiseReason = ''; let levelFailed = false; let applied = 0;
    if (gainSources && Math.abs((settings.micGain ?? 1) - 1) >= 0.01) { const r = await gainSources(cur, settings.micGain); cur = r.sources; stops.push(...r.stops); applied += r.stops.length ? 1 : 0; }
    if (settings.rnnoise) {
      const r = await rnnoiseSources(cur, { amount: settings.rnnoiseAmount ?? 0.8, ...deps }); cur = r.sources; stops.push(...r.stops); applied += r.cleaned ? 1 : 0;
      if (r.failed) { denoiseReason = r.reason || ''; skipped.push(`noise removal (${denoiseReason})`); }
    }
    if (settings.voiceLeveler) { const r = await levelSources(cur); cur = r.sources; stops.push(...r.stops); applied += r.leveled ? 1 : 0; levelFailed = !!r.failed; }
    return { sources: cur, stops, applied, denoiseReason, levelFailed, latencyMs: 0, skipped };
  };
}
