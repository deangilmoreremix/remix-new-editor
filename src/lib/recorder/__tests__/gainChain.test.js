// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { gainStream, gainSources, clampGain, gainDb, gainLabel, GAIN_RANGE } from '../gainStream.js';
import { buildMicChain } from '../micChain.js';
import { loadAudioSettings, saveAudioSettings, AUDIO_DEFAULTS } from '../audio.js';

class Stream { constructor(tracks = []) { this.t = tracks; this.sourceTracks = undefined; } getAudioTracks() { return this.t.filter((x) => x.kind === 'audio'); } getVideoTracks() { return this.t.filter((x) => x.kind === 'video'); } }
const track = (kind = 'audio') => ({ kind, stop: vi.fn() });
function fakeCtx() {
  const made = [];
  class Ctx {
    constructor() { this.closed = false; made.push(this); this.nodes = []; }
    createMediaStreamSource() { return this.node('source'); }
    createGain() { const n = this.node('gain'); n.gain = { value: 1 }; return n; }
    createDynamicsCompressor() { const n = this.node('limiter'); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = { value: 0 }; return n; }
    createMediaStreamDestination() { const n = this.node('dest'); n.stream = new Stream([track()]); return n; }
    node(name) { const n = { name, connect: vi.fn(), disconnect: vi.fn() }; this.nodes.push(n); return n; }
    resume() { return Promise.resolve(); }
    close() { this.closed = true; return Promise.resolve(); }
  }
  return { Ctx, made };
}

describe('microphone gain', () => {
  it('clamps and labels the gain in dB', () => {
    expect(clampGain(10)).toBe(GAIN_RANGE[1]); expect(clampGain(0)).toBe(GAIN_RANGE[0]); expect(clampGain('x')).toBe(1);
    expect(Math.round(gainDb(2))).toBe(6); expect(gainLabel(1)).toMatch(/0 dB/); expect(gainLabel(2)).toBe('+6 dB');
  });
  it('is a straight pass-through at 1x or when Web Audio is missing', async () => {
    const s = new Stream([track()]);
    expect((await gainStream(s, 1, { AudioCtx: fakeCtx().Ctx, Stream })).stream).toBe(s);
    expect((await gainStream(s, 2, { AudioCtx: undefined, Stream })).gained).toBe(false);
  });
  it('builds gain -> limiter -> destination, keeps the picture track, and closes the context', async () => {
    const { Ctx, made } = fakeCtx(); const cam = track('video'); const mic = track();
    const r = await gainStream(new Stream([cam, mic]), 2, { AudioCtx: Ctx, Stream });
    expect(r.gained).toBe(true);
    const names = made[0].nodes.map((n) => n.name);
    expect(names).toEqual(['source', 'gain', 'limiter', 'dest']);
    expect(made[0].nodes[1].gain.value).toBe(2);
    expect(made[0].nodes[2].threshold.value).toBe(-3); expect(made[0].nodes[2].ratio.value).toBe(20); // the clip guard
    expect(r.stream.getVideoTracks()).toEqual([cam]); expect(r.stream.sourceTracks).toEqual([mic]);
    r.setGain(3); expect(made[0].nodes[1].gain.value).toBe(3);
    r.stop(); expect(made[0].closed).toBe(true);
  });
  it('falls back to the plain microphone when Web Audio throws', async () => {
    const s = new Stream([track()]);
    const r = await gainStream(s, 2, { AudioCtx: class { constructor() { throw new Error('no'); } }, Stream });
    expect(r.stream).toBe(s); expect(r.gained).toBe(false);
  });
  it('gainSources leaves sources without sound alone', async () => {
    const { Ctx } = fakeCtx(); const silent = { prefix: 'screen', stream: new Stream([track('video')]) }; const mic = { prefix: 'mic', stream: new Stream([track()]) };
    const r = await gainSources([silent, mic], 2, { AudioCtx: Ctx, Stream });
    expect(r.gained).toBe(1); expect(r.sources[0]).toBe(silent); expect(r.sources[1]).not.toBe(mic);
  });
  it('the gain setting is saved and read back within its own range, and rejects out-of-range values', () => {
    const mem = new Map(); const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    expect(AUDIO_DEFAULTS.micGain).toBe(1);
    saveAudioSettings({ ...AUDIO_DEFAULTS, micGain: 2.5 }, storage); expect(loadAudioSettings(storage).micGain).toBe(2.5);
    saveAudioSettings({ ...AUDIO_DEFAULTS, micGain: 40 }, storage); expect(loadAudioSettings(storage).micGain).toBe(1);
    saveAudioSettings({ ...AUDIO_DEFAULTS, rnnoiseAmount: 1.5 }, storage); expect(loadAudioSettings(storage).rnnoiseAmount).toBe(0.8); // 0..1 settings unchanged
  });
});

describe('microphone chain for the original-vs-enhanced test', () => {
  const mic = () => new Stream([track()]);
  it('runs nothing and reports nothing when every stage is off', async () => {
    const s = mic(); const r = await buildMicChain(s, { micGain: 1 });
    expect(r.stream).toBe(s); expect(r.applied).toEqual([]);
  });
  it('applies gain, noise removal and the leveler in that order and stops them in reverse', async () => {
    const order = []; const mk = (name, stream) => ({ stream, stop: () => order.push(`stop ${name}`) });
    const s = mic(); const g = mic(); const d = mic(); const l = mic();
    const r = await buildMicChain(s, { micGain: 2, rnnoise: true, rnnoiseAmount: 0.7, voiceLeveler: true }, {
      gainStream: async (x) => (order.push('gain'), { gained: true, ...mk('gain', g) }),
      denoiseModule: { rnnoiseStream: async (x, o) => (order.push(`denoise ${o.amount} <- ${x === g}`), { cleaned: true, ...mk('denoise', d) }) },
      levelModule: { levelStream: async (x) => (order.push(`level <- ${x === d}`), { leveled: true, ...mk('level', l) }) },
    });
    expect(r.stream).toBe(l); expect(r.applied).toEqual(['input gain', 'noise removal', 'voice leveler']);
    r.stop();
    expect(order).toEqual(['gain', 'denoise 0.7 <- true', 'level <- true', 'stop level', 'stop denoise', 'stop gain']);
  });
  it('says which stages could not run (AudioWorklet or WebAssembly missing) and keeps going', async () => {
    const s = mic();
    const r = await buildMicChain(s, { rnnoise: true, voiceLeveler: true }, {
      denoiseModule: { rnnoiseStream: async (x) => ({ stream: x, cleaned: false, reason: 'this browser has no AudioWorklet', stop() {} }) },
      levelModule: { levelStream: async (x) => ({ stream: x, leveled: false, stop() {} }) },
    });
    expect(r.stream).toBe(s); expect(r.applied).toEqual([]);
    expect(r.skipped).toEqual(['noise removal (this browser has no AudioWorklet)', 'voice leveler']);
  });
});
