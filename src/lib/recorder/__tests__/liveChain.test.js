// @vitest-environment jsdom
// VO-06: the live microphone chain (gain -> noise removal -> leveler) runs in ONE AudioContext, reports its own delay, and the picture is held back by that delay.
// (Ported from the sibling app's test of the same name and adapted to this app's worklet-based stages.)
import { describe, it, expect, vi } from 'vitest';
import { buildLiveChain, buildLiveChains, NOISE_LATENCY_SAMPLES } from '../liveChain.js';
import { delayVideoTrack, delayStreamVideo, canDelayVideo } from '../delayVideo.js';

class Stream { constructor(tracks = []) { this.t = tracks; this.sourceTracks = undefined; } getAudioTracks() { return this.t.filter((x) => x.kind === 'audio'); } getVideoTracks() { return this.t.filter((x) => x.kind === 'video'); } getTracks() { return this.t; } }
const track = (kind = 'audio') => ({ kind, stop: vi.fn() });
function world({ baseLatency = 0.01, sampleRate = 48000, failModule = '' } = {}) {
  const made = [];
  class Ctx {
    constructor(o = {}) { this.o = o; this.sampleRate = o.sampleRate || sampleRate; this.baseLatency = baseLatency; this.closed = false; this.nodes = []; made.push(this); }
    node(name, extra = {}) { const n = { name, connect: vi.fn(), disconnect: vi.fn(), ...extra }; this.nodes.push(n); return n; }
    createMediaStreamSource() { return this.node('source'); }
    createGain() { return this.node('gain', { gain: { value: 1 } }); }
    createDynamicsCompressor() { const n = this.node('limiter'); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = { value: 0 }; return n; }
    createMediaStreamDestination() { return this.node('dest', { stream: new Stream([track()]) }); }
    resume() { return Promise.resolve(); }
    close() { this.closed = true; return Promise.resolve(); }
  }
  Ctx.prototype.audioWorklet = { addModule: async (url) => { if (failModule && String(url).includes(failModule)) throw new Error('blocked'); } };
  // A worklet node: the noise one answers "ready" (or "failed") like the real processor; the leveler needs no answer.
  const Node = (answer = 'ready') => class { constructor(ctx, name) { this.name = name; this.port = { postMessage: vi.fn() }; ctx.nodes.push(this); this.connect = vi.fn(); this.disconnect = vi.fn(); setTimeout(() => this.port.onmessage?.({ data: answer }), 0); } };
  return { Ctx, made, Node };
}
const mic = () => new Stream([track('video'), track('audio')]);
const deps = (w, extra = {}) => ({ AudioCtx: w.Ctx, Stream, NodeCtor: w.Node(), loadBytes: async () => new Uint8Array(1), canRun: () => true, moduleUrls: { noise: 'noise.js', level: 'level.js' }, ...extra });

describe('one AudioContext for the whole live chain', () => {
  it('gain + noise removal + leveler open exactly ONE context (they used to open three)', async () => {
    const w = world();
    const r = await buildLiveChain(mic(), { micGain: 2, rnnoise: true, voiceLeveler: true }, deps(w));
    expect(w.made).toHaveLength(1);
    expect(r.applied).toEqual(['input gain', 'noise removal', 'voice leveler']);
    expect(w.made[0].o.sampleRate).toBe(48000); // RNNoise's own rate, so the browser does the conversion
    expect(w.made[0].nodes.map((n) => n.name)).toEqual(expect.arrayContaining(['source', 'gain', 'limiter', 'rnnoise-suppressor', 'voice-leveler', 'dest']));
  });
  it('the chain reports its delay: the noise stage (one frame) plus the context hops (2.5 x baseLatency)', async () => {
    const r = await buildLiveChain(mic(), { rnnoise: true }, deps(world({ baseLatency: 0.01 })));
    expect(r.latencyMs).toBeCloseTo((NOISE_LATENCY_SAMPLES / 48000) * 1000 + 25, 3);
    expect(NOISE_LATENCY_SAMPLES).toBe(480);
    const g = await buildLiveChain(mic(), { micGain: 2 }, deps(world()));
    expect(g.latencyMs).toBeCloseTo(25, 3);
  });
  it('is a pass-through (no context at all) when nothing is switched on', async () => {
    const w = world(); const s = mic();
    const r = await buildLiveChain(s, {}, deps(w));
    expect(r.stream).toBe(s); expect(w.made).toHaveLength(0); expect(r.latencyMs).toBe(0);
  });
  it('keeps the picture track and the original microphone (stopped with the take), and stop() closes the context', async () => {
    const w = world(); const s = mic();
    const r = await buildLiveChain(s, { voiceLeveler: true }, deps(w));
    expect(r.stream.getVideoTracks()).toEqual(s.getVideoTracks());
    expect(r.stream.sourceTracks).toContain(s.getAudioTracks()[0]);
    r.stop(); expect(w.made[0].closed).toBe(true);
  });
  it('a noise filter that will not start is left out with the reason; the other stages stay in the same context', async () => {
    const w = world();
    const r = await buildLiveChain(mic(), { micGain: 2, rnnoise: true }, deps(w, { NodeCtor: w.Node('failed') }));
    expect(r.applied).toEqual(['input gain']);
    expect(r.denoiseReason).toMatch(/noise model would not start/); expect(r.skipped[0]).toMatch(/^noise removal/);
    expect(w.made).toHaveLength(1);
  });
  it('a module that cannot load leaves that stage out and says why; a leveler failure is reported and the context is closed when nothing is left', async () => {
    const w = world({ failModule: '.js' });
    const r = await buildLiveChain(mic(), { rnnoise: true, voiceLeveler: true }, deps(w));
    expect(r.applied).toEqual([]); expect(r.denoiseReason).toMatch(/blocked/); expect(r.levelFailed).toBe(true);
    expect(w.made.every((c) => c.closed)).toBe(true);
  });
  it('without WebAssembly the noise stage is skipped with the browser reason and gain still works', async () => {
    const w = world();
    const r = await buildLiveChain(mic(), { micGain: 2, rnnoise: true }, deps(w, { canRun: () => false }));
    expect(r.applied).toEqual(['input gain']); expect(r.denoiseReason).toMatch(/cannot run/);
  });
  it('buildLiveChains: a source with no sound is left alone and the longest delay is reported', async () => {
    const w = world(); const silent = new Stream([track('video')]);
    const r = await buildLiveChains([{ prefix: 'webcam', stream: mic() }, { prefix: 'display', stream: silent }], { micGain: 2 }, deps(w));
    expect(r.applied).toBe(1); expect(r.sources[1].stream).toBe(silent); expect(r.latencyMs).toBeCloseTo(25, 3);
  });
});

describe('holding the picture back by the chain delay', () => {
  const frameFeed = () => {
    const frames = []; let push = () => {}; let ended = false;
    const readable = { getReader: () => ({ read: () => (frames.length ? Promise.resolve({ value: frames.shift(), done: false }) : ended ? Promise.resolve({ done: true }) : new Promise((res) => { push = () => res({ value: frames.shift(), done: false }); })), cancel: vi.fn() }) };
    return { readable, send: (f) => { frames.push(f); push(); }, end: () => { ended = true; } };
  };
  it('reports whether this browser can (insertable streams)', () => {
    expect(canDelayVideo({ Processor: class {}, Generator: class {} })).toBe(true);
    expect(canDelayVideo({})).toBe(false);
  });
  it('returns the original track unchanged when it cannot, when the delay is 0, or for an audio track', () => {
    const v = track('video');
    expect(delayVideoTrack(v, 40, {})).toMatchObject({ track: v, delayed: false });
    expect(delayVideoTrack(v, 0, { Processor: class {}, Generator: class {} })).toMatchObject({ track: v, delayed: false });
    expect(delayVideoTrack(track('audio'), 40, { Processor: class {}, Generator: class {} }).delayed).toBe(false);
  });
  it('holds each frame for the delay, in order, and closes frames still waiting on stop()', async () => {
    vi.useFakeTimers();
    try {
      const feed = frameFeed(); const written = []; let clock = 0;
      class Processor { constructor() { this.readable = feed.readable; } }
      class Generator { constructor() { this.writable = { getWriter: () => ({ write: async (f) => { written.push([f.id, clock]); }, close: vi.fn() }) }; this.stop = vi.fn(); } }
      const d = delayVideoTrack(track('video'), 40, { Processor, Generator, now: () => clock, later: (f, t) => setTimeout(() => { clock += t; f(); }, t) });
      expect(d.delayed).toBe(true);
      const f1 = { id: 1, close: vi.fn() }; const f2 = { id: 2, close: vi.fn() };
      feed.send(f1); await Promise.resolve(); await Promise.resolve();
      await vi.advanceTimersByTimeAsync(40);
      expect(written).toEqual([[1, 40]]);
      feed.send(f2); await Promise.resolve(); await Promise.resolve();
      d.stop(); expect(f2.close).toHaveBeenCalled(); // never written, so it is released
    } finally { vi.useRealTimers(); }
  });
  it('delayStreamVideo keeps the microphone track and what must be stopped with the take', () => {
    const cam = track('video'); const m = track('audio'); const s = new Stream([cam, m]); s.sourceTracks = [track('audio')]; s.stopMix = () => {};
    class Generator { constructor() { this.kind = 'video'; this.stop = vi.fn(); this.writable = { getWriter: () => ({ write: async () => {}, close() {} }) }; } }
    class Processor { constructor() { this.readable = { getReader: () => ({ read: () => new Promise(() => {}), cancel() {} }) }; } }
    const r = delayStreamVideo(s, 50, { Stream, Processor, Generator });
    expect(r.delayed).toBe(true); expect(r.stream.getAudioTracks()).toEqual([m]); expect(r.stream.getVideoTracks()[0]).not.toBe(cam);
    expect(r.stream.sourceTracks).toContain(cam); expect(r.stream.stopMix).toBe(s.stopMix);
    expect(delayStreamVideo(new Stream([m]), 50, { Stream, Processor, Generator }).delayed).toBe(false); // no picture, nothing to hold back
  });
});
