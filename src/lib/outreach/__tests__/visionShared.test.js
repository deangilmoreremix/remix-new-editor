// Sharing one running vision task between users (the live coach and the experimental eye adjustment share the face task).
import { describe, it, expect } from 'vitest';
import { createVisionLoader } from '../vision/loader.js';

class Task { constructor() { this.closed = false; this.stamps = []; } close() { this.closed = true; } detectForVideo(_s, ts) { this.stamps.push(ts); return { faceLandmarks: [] }; } }
const make = () => {
  const made = [];
  const runtime = async () => ({ vision: { FaceLandmarker: { createFromOptions: async () => { const t = new Task(); made.push(t); return t; } } }, fileset: {} });
  return { made, loader: createVisionLoader({ runtime, fetchBytes: async () => new Uint8Array(4) }) };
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
});
