// Sharing one running vision task between users (the live coach and the experimental eye adjustment share the face task).
import { describe, it, expect } from 'vitest';
import { createVisionLoader, taskOptions } from '../vision/loader.js';

class Task { constructor() { this.closed = false; this.stamps = []; } close() { this.closed = true; } detectForVideo(_s, ts) { this.stamps.push(ts); return { faceLandmarks: [] }; } }
const make = () => {
  const made = []; const options = []; const fetched = [];
  const runtime = async () => ({ vision: { FaceLandmarker: { createFromOptions: async (_f, o) => { const t = new Task(); made.push(t); options.push(o); return t; } } }, fileset: {} });
  return { made, options, fetched, loader: createVisionLoader({ runtime, fetchBytes: async (url) => { fetched.push(url); return new Uint8Array(4); } }) };
};

describe('shared vision task', () => {
  it('gives every VIDEO-mode call a later timestamp than the one before, whoever made it', async () => {
    const { made, loader } = make();
    await loader.run('face', {}, { mode: 'VIDEO', ts: 1000 });
    const a = loader.stamp('face', 'VIDEO', 1000, false); // another user, same millisecond
    const b = loader.stamp('face', 'VIDEO', 900, false); // an older clock
    await loader.run('face', {}, { mode: 'VIDEO', ts: 1000 });
    expect(a).toBeGreaterThan(1000); expect(b).toBeGreaterThan(a);
    expect(made[0].stamps[0]).toBe(1000);
    expect(made[0].stamps[1]).toBeGreaterThan(b);
  });

  it('keeps a held task open when a close is asked for, and frees it at the last release', async () => {
    const { made, loader } = make();
    await loader.get('face', { mode: 'VIDEO' });
    const r1 = loader.hold('face', 'VIDEO'); const r2 = loader.hold('face', 'VIDEO');
    loader.close('face', 'VIDEO');
    expect(made[0].closed).toBe(false); expect(loader.loaded('face', 'VIDEO')).toBe(true);
    r1(); r1(); // a release counts once
    expect(made[0].closed).toBe(false);
    r2();
    await Promise.resolve(); await Promise.resolve();
    expect(made[0].closed).toBe(true); expect(loader.loaded('face', 'VIDEO')).toBe(false);
  });

  it('forgets a waiting close when the task is asked for again, and closes at once when nothing holds it', async () => {
    const { made, loader } = make();
    await loader.get('face', { mode: 'VIDEO' });
    const r = loader.hold('face', 'VIDEO');
    loader.close('face', 'VIDEO');
    await loader.get('face', { mode: 'VIDEO' }); // the coach came back
    r();
    await Promise.resolve();
    expect(made[0].closed).toBe(false);
    loader.close('face', 'VIDEO');
    await Promise.resolve(); await Promise.resolve();
    expect(made[0].closed).toBe(true);
  });

  it('says how long ago the task was last used by a tracked caller', async () => {
    const { loader } = make();
    expect(loader.idleFor('face', 'VIDEO')).toBe(Infinity);
    await loader.run('face', {}, { mode: 'VIDEO', ts: 1 });
    expect(loader.idleFor('face', 'VIDEO')).toBeLessThan(500);
    loader.stamp('face', 'VIDEO', 5, false); // an untracked user does not refresh it
  });

  it('the one-face task (face1, for the eye adjustment) asks the library for numFaces 1; the coach\'s face task keeps 4', async () => {
    expect(taskOptions('face1', new Uint8Array(1), 'VIDEO').numFaces).toBe(1);
    expect(taskOptions('face', new Uint8Array(1), 'VIDEO').numFaces).toBe(4);
    const { options, loader } = make();
    await loader.get('face1', { mode: 'VIDEO' });
    await loader.get('face', { mode: 'VIDEO' });
    expect(options.map((o) => o.numFaces)).toEqual([1, 4]);
    expect(options.every((o) => o.runningMode === 'VIDEO')).toBe(true);
  });

  it('face1 and face are two running tasks on one model file: one download, separate clocks, separate holds and closes', async () => {
    const { made, fetched, loader } = make();
    await loader.get('face1', { mode: 'VIDEO' });
    await loader.get('face', { mode: 'VIDEO' });
    expect(made).toHaveLength(2);
    expect(new Set(fetched).size).toBe(1); // the same model URL (the cache then serves it)
    const a = loader.stamp('face1', 'VIDEO', 1000, false); const b = loader.stamp('face', 'VIDEO', 1000, false);
    expect(a).toBe(1000); expect(b).toBe(1000); // each task has its own strictly increasing clock
    expect(loader.stamp('face1', 'VIDEO', 1000, false)).toBe(1001);
    const release = loader.hold('face1', 'VIDEO');
    loader.close('face', 'VIDEO'); // the coach stops: only its own task goes
    await Promise.resolve(); await Promise.resolve();
    expect(made[1].closed).toBe(true); expect(made[0].closed).toBe(false);
    expect(loader.loaded('face', 'VIDEO')).toBe(false); expect(loader.loaded('face1', 'VIDEO')).toBe(true);
    loader.close('face1', 'VIDEO'); // held: waits
    expect(made[0].closed).toBe(false);
    release();
    await Promise.resolve(); await Promise.resolve();
    expect(made[0].closed).toBe(true);
  });

  it('with only the adjustment on, only the one-face task is created (no four-face task)', async () => {
    const { options, loader } = make();
    await loader.run('face1', {}, { mode: 'VIDEO', ts: 5 });
    expect(options).toHaveLength(1); expect(options[0].numFaces).toBe(1);
    expect((await loader.run('face1', {}, { mode: 'VIDEO', ts: 6 })).faces).toEqual([]);
  });
});
