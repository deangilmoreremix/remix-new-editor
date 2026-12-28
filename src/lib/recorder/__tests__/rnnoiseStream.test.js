import { describe, it, expect, vi } from 'vitest';
import { rnnoiseStream, rnnoiseSources } from '../rnnoiseStream.js';
import { AUDIO_DEFAULTS, loadAudioSettings, saveAudioSettings } from '../audio.js';

class FakeStream { constructor(tracks = []) { this.tracks = tracks; } getAudioTracks() { return this.tracks.filter((t) => t.kind === 'audio'); } getVideoTracks() { return this.tracks.filter((t) => t.kind === 'video'); } }
const mic = () => new FakeStream([{ kind: 'audio' }]);

function fakeAudio({ ready = 'ready', addModule = async () => {} } = {}) {
  const made = { closed: false, posted: [] };
  class Ctx {
    constructor(o) { made.opts = o; this.audioWorklet = { addModule }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createMediaStreamDestination() { return { stream: new FakeStream([{ kind: 'audio', processed: true }]) }; }
    resume() { return Promise.resolve(); }
    close() { made.closed = true; return Promise.resolve(); }
  }
  class Node {
    constructor(ctx, name, o) { made.name = name; made.options = o; this.port = { postMessage: (m) => made.posted.push(m) }; setTimeout(() => this.port.onmessage?.({ data: ready }), 0); }
    connect() {} disconnect() {}
  }
  return { Ctx, Node, made };
}
const deps = (f, extra = {}) => ({ AudioCtx: f.Ctx, NodeCtor: f.Node, Stream: FakeStream, moduleUrl: 'x.js', loadBytes: async () => new ArrayBuffer(10), canRun: () => true, ...extra });

describe('live noise removal falls back safely', () => {
  it('returns the original stream when there is no sound or no AudioWorklet', async () => {
    const s = mic();
    expect((await rnnoiseStream(new FakeStream(), deps(fakeAudio()))).stream).toBeInstanceOf(FakeStream);
    const r = await rnnoiseStream(s, { ...deps(fakeAudio()), NodeCtor: undefined });
    expect(r.cleaned).toBe(false); expect(r.stream).toBe(s);
  });
  it('returns the original when WebAssembly cannot run, or the model is not agreed to', async () => {
    const s = mic();
    expect((await rnnoiseStream(s, deps(fakeAudio(), { canRun: () => false }))).stream).toBe(s);
    const r = await rnnoiseStream(s, deps(fakeAudio(), { loadBytes: async () => { throw new Error('not been downloaded'); } }));
    expect(r.stream).toBe(s); expect(r.reason).toMatch(/not been downloaded/);
  });
  it('returns the original when the worklet module will not load or never reports ready', async () => {
    const s = mic();
    const f1 = fakeAudio({ addModule: async () => { throw new Error('boom'); } });
    expect((await rnnoiseStream(s, deps(f1))).stream).toBe(s); expect(f1.made.closed).toBe(true);
    const f2 = fakeAudio({ ready: 'failed' });
    expect((await rnnoiseStream(s, deps(f2))).cleaned).toBe(false);
    const f3 = fakeAudio({ ready: 'nothing' });
    expect((await rnnoiseStream(s, deps(f3, { readyMs: 20 }))).cleaned).toBe(false);
  });
  it('runs at 48 kHz, hands the model to the worklet, and keeps the picture', async () => {
    const f = fakeAudio(); const video = { kind: 'video' }; const s = new FakeStream([video, { kind: 'audio' }]);
    const r = await rnnoiseStream(s, deps(f, { amount: 0.6 }));
    expect(r.cleaned).toBe(true);
    expect(f.made.opts).toEqual({ sampleRate: 48000 });
    expect(f.made.options.processorOptions.amount).toBe(0.6);
    expect(r.stream.getVideoTracks()[0]).toBe(video);
    expect(r.stream.getAudioTracks()[0].processed).toBe(true);
    r.setAmount(0.2); expect(f.made.posted).toContainEqual({ amount: 0.2 });
    r.stop(); expect(f.made.closed).toBe(true);
  });
  it('reports which sources could not be cleaned', async () => {
    const f = fakeAudio(); const a = { prefix: 'a', stream: mic() }; const none = { prefix: 'v', stream: new FakeStream([{ kind: 'video' }]) };
    const ok = await rnnoiseSources([a, none], deps(f));
    expect(ok.cleaned).toBe(1); expect(ok.failed).toBe(false); expect(ok.sources[1]).toBe(none);
    const bad = await rnnoiseSources([a], deps(fakeAudio(), { canRun: () => false }));
    expect(bad.failed).toBe(true); expect(bad.sources[0]).toBe(a); expect(bad.reason).toMatch(/cannot run/);
  });
});

describe('recorder settings', () => {
  it('is off by default and the strength is remembered within 0..1', () => {
    expect(AUDIO_DEFAULTS.rnnoise).toBe(false);
    const store = new Map(); const st = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    saveAudioSettings({ ...AUDIO_DEFAULTS, rnnoise: true, rnnoiseAmount: 0.5 }, st);
    expect(loadAudioSettings(st)).toMatchObject({ rnnoise: true, rnnoiseAmount: 0.5 });
    saveAudioSettings({ rnnoiseAmount: 7 }, st);
    expect(loadAudioSettings(st).rnnoiseAmount).toBe(0.8);
    void vi;
  });
});
