// VO-04 review fix (PR 632 thread: cancelled inference kept its slot): stopping a running generation rejects the caller at once, but the queue slot stays occupied until the
// runtime's own work really finishes. Two generations must never overlap on one runtime, and a late result is discarded.
import { describe, it, expect, vi } from 'vitest';
import { AudioModelManager, type ModelRuntime, type RawAudio } from '../../lib/local-ai/audio-manager';

const ID = 'kokoro-82m-q8';
const audio = (v: number): RawAudio => ({ samples: new Float32Array([v]), sampleRate: 24000 });

function setup() {
  let active = 0; let maxActive = 0; let disposedDuring = false; let disposed = false;
  const gates: Array<{ done: (a: RawAudio) => void; fail: (e: unknown) => void }> = [];
  const rt: ModelRuntime = {
    generate: () => new Promise<RawAudio>((resolve, reject) => {
      active += 1; maxActive = Math.max(maxActive, active);
      gates.push({
        done: (a) => { active -= 1; resolve(a); },
        fail: (e) => { active -= 1; reject(e); },
      });
    }),
    dispose: async () => { disposed = true; if (active > 0) disposedDuring = true; },
  };
  const mgr = new AudioModelManager({
    capability: () => ({ webgpu: false, wasm: true }),
    isCached: async () => true,
    deleteCache: async () => undefined,
    quota: async () => null,
    load: async () => rt,
  });
  mgr.grantConsent(ID);
  return { mgr, gates, stats: () => ({ maxActive, disposedDuring, disposed }) };
}
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };
const req = { kind: 'tts' as const, text: 'hi', voice: 'af_heart', speed: 1 };

describe('AudioModelManager: cancelled work keeps its slot', () => {
  it('rejects the caller at once on cancel but does not start the next job until the cancelled work finishes', async () => {
    const { mgr, gates, stats } = setup();
    const a = mgr.generate(ID, req); const b = mgr.generate(ID, req);
    await tick();
    expect(gates.length).toBe(1); // only A is running; B is queued
    a.cancel();
    await expect(a.promise).rejects.toMatchObject({ code: 'cancelled' }); // caller is released promptly
    await tick();
    expect(mgr.busy).toBe(true);  // ...but the slot is still held
    expect(gates.length).toBe(1); // B has not started
    gates[0].done(audio(1));      // the cancelled work finally ends
    await tick();
    expect(gates.length).toBe(2); // now B starts
    gates[1].done(audio(2));
    await expect(b.promise).resolves.toMatchObject({ sampleRate: 24000 });
    expect(stats().maxActive).toBe(1);
  });

  it('never runs two jobs at once, and discards the cancelled job late result', async () => {
    const { mgr, gates, stats } = setup();
    const a = mgr.generate(ID, req); const b = mgr.generate(ID, req);
    await tick(); a.cancel(); await tick();
    gates[0].done(audio(9)); // late result of the cancelled job
    await expect(a.promise).rejects.toMatchObject({ code: 'cancelled' });
    await tick(); gates[1].done(audio(2));
    const out = await b.promise;
    expect(out.samples[0]).toBe(2);
    expect(stats().maxActive).toBe(1);
  });

  it('a late failure of the cancelled work is swallowed (no unhandled rejection) and still frees the slot', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const { mgr, gates } = setup();
    const a = mgr.generate(ID, req); const b = mgr.generate(ID, req);
    await tick(); a.cancel(); await tick();
    gates[0].fail(new Error('aborted inside the runtime'));
    await tick();
    expect(gates.length).toBe(2);
    gates[1].done(audio(3));
    await b.promise;
    await tick();
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('unload and remove wait for the cancelled work: the runtime is never disposed during inference', async () => {
    const { mgr, gates, stats } = setup();
    const a = mgr.generate(ID, req);
    await tick();
    expect(await mgr.unload(ID)).toBe(false); // busy
    const removing = mgr.remove(ID);
    await expect(a.promise).rejects.toMatchObject({ code: 'cancelled' });
    await tick();
    expect(stats().disposed).toBe(false); // still waiting for the inference to end
    gates[0].done(audio(1));
    await removing;
    expect(stats().disposed).toBe(true);
    expect(stats().disposedDuring).toBe(false);
  });
});

describe('AudioModelManager.unload: state is patched before the runtime is disposed', () => {
  it('a concurrent install that publishes downloading/ready during dispose is not overwritten by "absent"', async () => {
    let releaseDispose: () => void = () => undefined;
    let loads = 0;
    const mk = (): ModelRuntime => ({ generate: async () => audio(1), dispose: () => new Promise<void>((r) => { releaseDispose = r; }) });
    const mgr = new AudioModelManager({
      capability: () => ({ webgpu: false, wasm: true }), isCached: async () => true, deleteCache: async () => undefined, quota: async () => null,
      load: async () => { loads += 1; return loads === 1 ? mk() : { generate: async () => audio(2), dispose: async () => undefined }; },
    });
    mgr.grantConsent(ID);
    await mgr.install(ID);
    expect(mgr.getState(ID).status).toBe('ready');
    const unloading = mgr.unload(ID); // dispose of the first runtime is now pending
    await tick();
    await mgr.install(ID); // a new install runs while the old runtime is still being disposed
    expect(mgr.getState(ID).status).toBe('ready');
    releaseDispose();
    expect(await unloading).toBe(true);
    expect(mgr.getState(ID).status).toBe('ready'); // old code: the late patch set it back to 'absent'
  });
});
