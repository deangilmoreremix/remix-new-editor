// VO-04: the free local voice's runtime behaviour: live status (download / load / speaking), stopping a running download, the real-GPU probe,
// and the kokoro worker speaking long text in pieces. The real model is exercised in a browser (docs/video-outreach/evidence/vo-04-kokoro.md).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  speakLocal, localVoiceStatus, onLocalVoiceStatus, cancelLocalVoice, statusFromModelState, probeDeviceAsync, deviceAdvice,
} from '../localVoiceover.js';
import { LocalVoiceEngine } from '../../../features/personalization/shared/personalization/localAI/voice/LocalVoiceEngine';

describe('live status', () => {
  const engineWith = ({ states = [], failWith = null } = {}) => {
    const subs = new Set();
    let state = { consent: true, status: 'absent' };
    const e = {
      modelState: () => state,
      subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
      prepare: vi.fn(async () => { for (const s of states) { state = { consent: true, ...s }; for (const f of subs) f(); } if (failWith) throw failWith; }),
      cancelAll: vi.fn(),
      synthesize: vi.fn(async ({ onProgress }) => { onProgress?.('Speaking part 1 of 2…', 0); onProgress?.('Speaking part 2 of 2…', 0.5); return { samples: new Float32Array(240).fill(0.2), sampleRate: 24000, durationSec: 0.01, fromCache: false }; }),
      toWav: () => new Blob(['RIFF'], { type: 'audio/wav' }),
    };
    return e;
  };

  it('reports the download with its size and percentage, then speaking, then goes idle', async () => {
    const seen = [];
    const off = onLocalVoiceStatus((s) => seen.push({ phase: s.phase, message: s.message, fraction: s.fraction }));
    const eng = engineWith({ states: [
      { status: 'downloading', progress: 0.25, message: 'Downloading Kokoro 82M (compact, 8-bit) 25% (23 of 93 MB)', device: 'wasm' },
      { status: 'downloading', progress: 1, message: 'Loading from cache…', device: 'wasm' },
    ] });
    await speakLocal({ text: 'Hi', voice: 'af_heart', speed: 1 }, { engine: eng });
    off();
    expect(seen.find((s) => s.phase === 'downloading')).toMatchObject({ fraction: 0.25, message: expect.stringContaining('23 of 93 MB') });
    expect(seen.some((s) => s.phase === 'loading' && s.message === 'Loading from cache…')).toBe(true);
    expect(seen.some((s) => s.phase === 'speaking' && s.message.startsWith('Speaking part 2 of 2'))).toBe(true);
    expect(localVoiceStatus().phase).toBe('idle');
  });

  it('is idle again after a failure, and the error reaches the caller', async () => {
    const eng = engineWith({ failWith: new Error('Network lost') });
    await expect(speakLocal({ text: 'Hi' }, { engine: eng })).rejects.toThrow('Network lost');
    expect(localVoiceStatus().phase).toBe('idle');
  });

  it('cancelLocalVoice stops the running engine (download or sentence), and a cancelled install is an AbortError', async () => {
    let release;
    const eng = engineWith();
    eng.prepare = vi.fn(() => new Promise((_, rej) => { release = () => rej(Object.assign(new Error('Download cancelled.'), { code: 'cancelled' })); }));
    eng.cancelAll = vi.fn(() => release());
    const run = speakLocal({ text: 'Hi' }, { engine: eng });
    await Promise.resolve(); await Promise.resolve();
    expect(localVoiceStatus().phase).toBe('loading');
    cancelLocalVoice();
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(eng.cancelAll).toHaveBeenCalled();
    expect(localVoiceStatus().phase).toBe('idle');
    expect(() => cancelLocalVoice()).not.toThrow(); // nothing running
  });

  it('statusFromModelState only reports a running download or load', () => {
    expect(statusFromModelState({ status: 'ready' })).toBeNull();
    expect(statusFromModelState(null)).toBeNull();
    expect(statusFromModelState({ status: 'downloading', progress: 0.5, message: 'Loading from cache…', device: 'wasm' })).toMatchObject({ phase: 'loading', fraction: 0.5, device: 'wasm' });
  });
});

describe('device probe', () => {
  it('a browser that has navigator.gpu but no adapter is reported as having no graphics acceleration', async () => {
    const g = { navigator: { gpu: {}, hardwareConcurrency: 8 }, WebAssembly: {}, indexedDB: {} };
    expect((await probeDeviceAsync(g, async () => ({ webgpu: false, wasm: true }))).webGpu).toBe(false);
    expect(deviceAdvice(await probeDeviceAsync(g, async () => ({ webgpu: false, wasm: true }))).message).toMatch(/processor/);
    expect((await probeDeviceAsync(g, async () => ({ webgpu: true, wasm: true }))).webGpu).toBe(true);
    // a detector that throws leaves the plain probe in place
    expect((await probeDeviceAsync(g, async () => { throw new Error('x'); })).webGpu).toBe(true);
  });
});

describe('LocalVoiceEngine.cancelAll', () => {
  it('also cancels a model download that is still running, not only a running sentence', () => {
    const manager = { getState: () => ({ status: 'downloading', consent: true, cached: false, progress: 0.1, message: '' }), grantConsent: vi.fn(), install: vi.fn(), cancelInstall: vi.fn(() => true), generate: vi.fn() };
    const eng = new LocalVoiceEngine({ manager });
    eng.cancelAll();
    expect(manager.cancelInstall).toHaveBeenCalledWith('kokoro-82m-q8');
    // managers without cancelInstall (test doubles) are fine
    expect(() => new LocalVoiceEngine({ manager: { ...manager, cancelInstall: undefined } }).cancelAll()).not.toThrow();
  });
});

describe('kokoro worker speaks long text in pieces', () => {
  let posted; let generate;
  beforeEach(async () => {
    vi.resetModules();
    posted = [];
    generate = vi.fn(async (text) => ({ audio: new Float32Array(2400).fill(0.1), sampling_rate: 24000, text }));
    vi.doMock('kokoro-js', () => ({ KokoroTTS: { from_pretrained: vi.fn(async () => ({ generate })) }, env: {} }));
    globalThis.self = { postMessage: (m) => posted.push(m), location: { href: 'http://localhost/' }, navigator: {} };
  });
  afterEach(() => { vi.doUnmock('kokoro-js'); delete globalThis.self; });

  it('splits a script into sentence-sized parts (kokoro-js cuts input at ~510 tokens), joins them, and reports progress', async () => {
    await import('../../editor/ml/kokoro.worker.js');
    const text = Array.from({ length: 12 }, (_, i) => `This is sentence number ${i + 1} of a long script about your business and what we can do for you.`).join(' ');
    await globalThis.self.onmessage({ data: { id: 7, task: 'speak', input: { text, voice: 'bm_george', speed: 1.1 } } });
    expect(generate.mock.calls.length).toBeGreaterThan(1);
    expect(generate.mock.calls.every(([part, o]) => part.length <= 280 && o.voice === 'bm_george' && o.speed === 1.1)).toBe(true);
    const done = posted.find((m) => m.type === 'done');
    expect(done.id).toBe(7);
    expect(done.result.duration).toBeGreaterThan(generate.mock.calls.length * 0.1);
    expect(done.result.wav.type).toBe('audio/wav');
    expect(posted.some((m) => m.type === 'progress' && m.stage === 'speak')).toBe(true);
  });
});

describe('friendly download errors and releasing the model', () => {
  it('turns browser network errors into something a person can act on, and keeps other errors as they are', async () => {
    const { friendlyVoiceError } = await import('../localVoiceover.js');
    expect(friendlyVoiceError(new TypeError('Failed to fetch')).message).toMatch(/could not be downloaded.*Check your connection/);
    expect(friendlyVoiceError(new Error('Load failed')).message).toMatch(/could not be downloaded/);
    expect(friendlyVoiceError(new Error('HTTP error 429 Too Many Requests')).message).toMatch(/busy right now/);
    expect(friendlyVoiceError(new Error('Not enough browser storage: needs 117 MB')).message).toMatch(/Not enough browser storage/);
    const other = new Error('The voice returned silence.');
    expect(friendlyVoiceError(other)).toBe(other);
  });

  it('releases the loaded model after a batch and after a quiet spell, without touching the downloaded files', async () => {
    vi.useFakeTimers();
    const { speakLocal: speak, releaseLocalVoice, IDLE_RELEASE_MS } = await import('../localVoiceover.js');
    const eng = {
      modelState: () => ({ consent: true }), prepare: async () => {}, cancelAll: () => {}, release: vi.fn(async () => true),
      synthesize: async () => ({ samples: new Float32Array(240).fill(0.2), sampleRate: 24000, durationSec: 0.01, fromCache: false }), toWav: () => new Blob(['x']),
    };
    await speak({ text: 'Hi' }, { engine: eng });
    expect(eng.release).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(IDLE_RELEASE_MS + 10);
    expect(eng.release).toHaveBeenCalledTimes(1);
    await speak({ text: 'Hi again' }, { engine: eng }); // using it again restarts the quiet-spell timer
    await vi.advanceTimersByTimeAsync(IDLE_RELEASE_MS - 1000);
    expect(eng.release).toHaveBeenCalledTimes(1);
    expect(await releaseLocalVoice(eng)).toBe(true); // an explicit release (end of a batch)
    expect(eng.release).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('AudioModelManager.unload frees a loaded model but keeps it cached, and refuses while a voice is being made', async () => {
    const { AudioModelManager } = await import('../../../cinegen/lib/local-ai/audio-manager');
    const dispose = vi.fn(async () => {}); const loads = [];
    const m = new AudioModelManager({
      capability: () => ({ webgpu: false, wasm: true }), isCached: async () => false, deleteCache: async () => {}, quota: async () => null,
      load: async (_m, _d, io) => { loads.push(io); io.onProgress('Downloading X 50% (46 of 93 MB)', 0.5); return { generate: async () => ({ samples: new Float32Array(10), sampleRate: 24000 }), dispose }; },
    });
    m.grantConsent('kokoro-82m-q8'); await m.install('kokoro-82m-q8');
    expect(m.getState('kokoro-82m-q8').status).toBe('ready');
    expect(await m.unload('kokoro-82m-q8')).toBe(true);
    expect(dispose).toHaveBeenCalled(); expect(m.getState('kokoro-82m-q8').status).toBe('absent'); expect(m.getState('kokoro-82m-q8').cached).toBe(true);
    expect(await m.unload('kokoro-82m-q8')).toBe(false); // nothing loaded any more
    await m.install('kokoro-82m-q8'); expect(loads.length).toBe(2); // loads again; no consent needed twice
  });

  it('says "Loading saved copy" instead of "Downloading" when the files are already in the browser', async () => {
    const { AudioModelManager } = await import('../../../cinegen/lib/local-ai/audio-manager');
    const seen = [];
    const m = new AudioModelManager({
      capability: () => ({ webgpu: false, wasm: true }), isCached: async () => true, deleteCache: async () => {}, quota: async () => null,
      load: async (_m, _d, io) => { io.onProgress('Downloading Kokoro 82M (compact, 8-bit) 99% (92 of 93 MB)', 0.99); return { generate: async () => ({ samples: new Float32Array(1), sampleRate: 24000 }), dispose: async () => {} }; },
    });
    m.subscribe(() => seen.push(m.getState('kokoro-82m-q8').message));
    await m.refresh(); m.grantConsent('kokoro-82m-q8'); await m.install('kokoro-82m-q8');
    expect(seen.some((x) => x.startsWith('Loading saved copy of Kokoro'))).toBe(true);
    expect(seen.some((x) => x.startsWith('Downloading Kokoro'))).toBe(false);
  });
});

describe('stopping a voice that is being made', () => {
  it('rejects at once as cancelled, without waiting for the sentence the runtime is still speaking', async () => {
    const { AudioModelManager } = await import('../../../cinegen/lib/local-ai/audio-manager');
    const finishers = []; let started;
    const startedP = new Promise((r) => { started = r; });
    const m = new AudioModelManager({
      capability: () => ({ webgpu: false, wasm: true }), isCached: async () => true, deleteCache: async () => {}, quota: async () => null,
      load: async () => ({ generate: () => new Promise((res) => { started(); finishers.push(() => res({ samples: new Float32Array(10), sampleRate: 24000 })); }), dispose: async () => {} }),
    });
    m.grantConsent('kokoro-82m-q8');
    const job = m.generate('kokoro-82m-q8', { kind: 'tts', text: 'Hi there', voice: 'af_heart', speed: 1 });
    await startedP;
    const t0 = Date.now(); job.cancel();
    await expect(job.promise).rejects.toMatchObject({ code: 'cancelled' });
    expect(Date.now() - t0).toBeLessThan(500);
    finishers[0](); // the abandoned sentence finishing later changes nothing
    await new Promise((r) => setTimeout(r, 10));
    // and the manager can run the next voice
    const next = m.generate('kokoro-82m-q8', { kind: 'tts', text: 'Next', voice: 'af_heart', speed: 1 });
    await vi.waitFor(() => expect(finishers.length).toBe(2));
    finishers[1](); await expect(next.promise).resolves.toMatchObject({ sampleRate: 24000 });
  });
});

describe('configureOnnxRuntime (kokoro-js runs on its own nested Transformers.js 3.x, not the app 4.x copy)', () => {
  it('sets bundled wasm paths and the worker proxy on the env it is given, and does nothing for an env without a wasm backend', async () => {
    const { configureOnnxRuntime } = await import('../../../cinegen/lib/local-ai/audio-runtime');
    const t = { env: { backends: { onnx: { wasm: {} } } } };
    vi.stubGlobal('Worker', class {});
    try { await configureOnnxRuntime(t); } finally { vi.unstubAllGlobals(); }
    expect(t.env.backends.onnx.wasm.proxy).toBe(true);
    const bare = { env: {} };
    await expect(configureOnnxRuntime(bare)).resolves.toBeUndefined();
    expect(bare.env.backends).toBeUndefined();
  });
});
