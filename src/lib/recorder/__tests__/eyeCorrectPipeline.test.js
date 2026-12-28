// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@mediapipe/tasks-vision/vision_wasm_internal.js?url', () => ({ default: '/loader.js' }));
vi.mock('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url', () => ({ default: '/engine.wasm' }));
import { effectsSettings, effectsActive, saveEffects, loadEffects, applyCameraEffects } from '../effects.js';
import { acquireFaceLandmarker, faceLandmarkerUsers } from '../eyeLandmarker.js';
import { FakeStream, FakeTrack } from './fakes.js';
import { makeFace, W, H } from './eyeFixtures.js';

// A page with a camera "video" and canvases that record what is done to them (jsdom has no canvas).
function makeDoc() {
  const canvases = [];
  const doc = {
    canvases,
    createElement(tag) {
      if (tag === 'video') {
        return { videoWidth: W, videoHeight: H, readyState: 4, muted: false, play: async () => {}, addEventListener() {}, removeAttribute() {}, pause() {}, srcObject: null };
      }
      const cv = { width: 0, height: 0, puts: 0, draws: 0 };
      cv.getContext = () => ({
        canvas: cv, save() {}, restore() {}, setTransform() {}, beginPath() {}, rect() {}, clip() {}, fillRect() {}, clearRect() {},
        drawImage() { cv.draws += 1; },
        getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(100) }),
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() { cv.puts += 1; },
      });
      cv.captureStream = () => new FakeStream([new FakeTrack('video')]);
      canvases.push(cv);
      return cv;
    },
  };
  return doc;
}
const camera = () => new FakeStream([new FakeTrack('video'), new FakeTrack('audio')]);
const fakeLandmarker = (faceOpts) => {
  const log = { detects: 0, released: 0 };
  return { log, handle: { stats: { lastMs: 12, count: 0, totalMs: 0 }, detect: () => { log.detects += 1; return { landmarks: makeFace(faceOpts), blendshapes: null }; }, release: () => { log.released += 1; } } };
};

beforeEach(() => { vi.useFakeTimers(); globalThis.MediaStream = FakeStream; });
afterEach(() => { vi.useRealTimers(); });

describe('eye adjustment settings', () => {
  it('is off by default, counts as an active effect when on, and is never remembered as on', () => {
    expect(effectsSettings().eyeCorrect).toBe(false);
    expect(effectsSettings({ eyeCorrect: 'yes' }).eyeCorrect).toBe(false); // only a real `true` turns it on
    expect(effectsActive(effectsSettings({ eyeCorrect: true }))).toBe(true);
    expect(effectsSettings({ eyeStrength: 9 }).eyeStrength).toBe(1);
    expect(effectsSettings().eyeStrength).toBeLessThanOrEqual(0.3); // a low default
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    saveEffects(effectsSettings({ eyeCorrect: true, eyeStrength: 0.5 }), storage);
    expect(JSON.parse(store.get('recorder-camera-effects')).eyeCorrect).toBe(false);
    expect(loadEffects(storage)).toMatchObject({ eyeCorrect: false, eyeStrength: 0.5 });
  });
});

describe('pipeline', () => {
  it('does not touch the model or the engine when the adjustment is off', async () => {
    const acquire = vi.fn();
    const fx = await applyCameraEffects(camera(), effectsSettings({ touchUp: 0.3 }), { document: makeDoc(), acquireLandmarker: acquire });
    await vi.advanceTimersByTimeAsync(500);
    expect(acquire).not.toHaveBeenCalled();
    expect(fx.eyeStatus()).toBeNull();
    fx.stop();
  });

  it('acquires the landmarker once, looks about 12 times a second (not every frame), edits the eyes and reports status', async () => {
    const { handle, log } = fakeLandmarker({ gx: 0.1 });
    const acquire = vi.fn(async () => handle);
    const statuses = [];
    const doc = makeDoc();
    const fx = await applyCameraEffects(camera(), effectsSettings({ eyeCorrect: true, eyeStrength: 1 }), { document: doc, acquireLandmarker: acquire, onEyeStatus: (s) => statuses.push(s) });
    await vi.advanceTimersByTimeAsync(2000);
    expect(acquire).toHaveBeenCalledTimes(1);
    // 2 s at about 80 ms: roughly 25 looks, far below the 60 draws a 30 fps loop makes.
    expect(log.detects).toBeGreaterThan(15);
    expect(log.detects).toBeLessThan(35);
    expect(doc.canvases.some((c) => c.puts > 0)).toBe(true); // the eye patches were written
    expect(statuses.at(-1)).toMatchObject({ state: 'correcting' });
    expect(statuses.at(-1).text).toMatch(/Small adjustment/);
    expect(fx.eyeStatus().state).toBe('correcting');
    expect(fx.eyeStats().frames).toBeGreaterThan(30);
    fx.stop();
  });

  it('reports a bypass reason and does not edit when the head is turned', async () => {
    const { handle } = fakeLandmarker({ gx: 0.1, turn: 0.3 });
    const doc = makeDoc();
    const fx = await applyCameraEffects(camera(), effectsSettings({ eyeCorrect: true, eyeStrength: 1 }), { document: doc, acquireLandmarker: async () => handle });
    await vi.advanceTimersByTimeAsync(2000);
    expect(fx.eyeStatus()).toMatchObject({ state: 'bypassed', reason: 'head_turn' });
    expect(fx.eyeStatus().text).toMatch(/Bypassed: Head turned too far/);
    const putsAtEnd = doc.canvases.reduce((n, c) => n + c.puts, 0);
    await vi.advanceTimersByTimeAsync(500);
    expect(doc.canvases.reduce((n, c) => n + c.puts, 0)).toBe(putsAtEnd); // no more edits once faded out
    fx.stop();
  });

  it('switching it off releases the landmarker and clears the status; stop releases everything', async () => {
    const a = fakeLandmarker({ gx: 0.1 });
    const doc = makeDoc();
    const statuses = [];
    const fx = await applyCameraEffects(camera(), effectsSettings({ eyeCorrect: true, touchUp: 0.2 }), { document: doc, acquireLandmarker: async () => a.handle, onEyeStatus: (s) => statuses.push(s) });
    await vi.advanceTimersByTimeAsync(600);
    await fx.update(effectsSettings({ eyeCorrect: false, touchUp: 0.2 }));
    expect(a.log.released).toBe(1);
    expect(statuses.at(-1)).toBeNull();
    const detects = a.log.detects;
    await vi.advanceTimersByTimeAsync(600);
    expect(a.log.detects).toBe(detects); // no more inference while off
    // Back on, then stop: released again, scratch canvases freed.
    await fx.update(effectsSettings({ eyeCorrect: true, touchUp: 0.2 }));
    await vi.advanceTimersByTimeAsync(600);
    fx.stop();
    expect(a.log.released).toBe(2);
    expect(doc.canvases.filter((c) => c.width === 0).length).toBeGreaterThan(0);
    const after = a.log.detects;
    await vi.advanceTimersByTimeAsync(600);
    expect(a.log.detects).toBe(after);
  });

  it('if the model cannot load the take is still recorded, as the camera shows it, and says why', async () => {
    const statuses = [];
    const fx = await applyCameraEffects(camera(), effectsSettings({ eyeCorrect: true }), { document: makeDoc(), acquireLandmarker: async () => { throw new Error('offline'); }, onEyeStatus: (s) => statuses.push(s) });
    await vi.advanceTimersByTimeAsync(300);
    expect(fx.stream.getVideoTracks()).toHaveLength(1);
    expect(statuses[0]).toMatchObject({ state: 'bypassed', reason: 'unavailable' });
    expect(statuses[0].text).toMatch(/recorded as it is/);
    fx.stop();
  });
});

describe('one-face landmarker (the adjustment\'s own task, same model file)', () => {
  const fakeVision = () => {
    const calls = { stamps: [], closed: 0, held: 0, released: 0, deferred: false, kinds: [], closedKinds: [] };
    const task = { detectForVideo: (_v, ts) => { calls.stamps.push(ts); return { faceLandmarks: [makeFace()], faceBlendshapes: [] }; } };
    let ts = -1; let idle = Infinity;
    return {
      calls, setIdle: (v) => { idle = v; },
      vision: {
        hold: (k, m) => { calls.held += 1; calls.kinds.push(`${k}:${m}`); let done = false; return () => { if (!done) { done = true; calls.released += 1; } }; },
        get: async (k, o) => { calls.kinds.push(`get ${k}:${o?.mode}`); return task; },
        stamp: (_k, _m, t) => { ts = Math.max(Math.round(t), ts + 1); return ts; },
        idleFor: () => idle,
        close: (k, m) => { calls.closed += 1; calls.closedKinds.push(`${k}:${m}`); },
      },
    };
  };
  it('asks the loader for the ONE-face task (kind face1), never the coach\'s four-face task, and closes only its own at the last release', async () => {
    const f = fakeVision();
    const a = await acquireFaceLandmarker({ vision: f.vision });
    const b = await acquireFaceLandmarker({ vision: f.vision });
    expect(faceLandmarkerUsers()).toBe(2);
    expect(a.detect({}, 100).landmarks).toHaveLength(478);
    a.release(); a.release(); // releasing twice is harmless
    expect(faceLandmarkerUsers()).toBe(1);
    b.release();
    expect(faceLandmarkerUsers()).toBe(0);
    expect(f.calls.held).toBe(2);
    expect(f.calls.released).toBe(2);
    expect(f.calls.closed).toBeGreaterThan(0);
    expect(b.detect({}, 200)).toBeNull(); // nothing after release
    expect(f.calls.kinds.every((k) => /face1:VIDEO$/.test(k))).toBe(true);
    expect(f.calls.kinds).toContain('get face1:VIDEO');
    expect(f.calls.closedKinds.every((k) => k === 'face1:VIDEO')).toBe(true);
  });
  it('closes its own task on release even when the live coach used the four-face task a moment ago', async () => {
    const f = fakeVision();
    const a = await acquireFaceLandmarker({ vision: f.vision });
    f.setIdle(100); // the coach is busy, on its own task
    a.release();
    expect(f.calls.closedKinds).toEqual(['face1:VIDEO']);
  });
  it('timestamps always grow, no face is reported as no landmarks, and a failed load releases its hold', async () => {
    const f = fakeVision();
    const a = await acquireFaceLandmarker({ vision: f.vision });
    a.detect({}, 500); a.detect({}, 500); a.detect({}, 400);
    expect(f.calls.stamps[1]).toBeGreaterThan(f.calls.stamps[0]);
    expect(f.calls.stamps[2]).toBeGreaterThan(f.calls.stamps[1]);
    a.release();
    const bad = { ...f.vision, get: async () => { throw new Error('x'); } };
    await expect(acquireFaceLandmarker({ vision: bad })).rejects.toThrow('x');
    expect(faceLandmarkerUsers()).toBe(0);
    expect(f.calls.held).toBe(2);
    expect(f.calls.released).toBe(2);
  });
  it('edits the biggest of several faces', async () => {
    const small = makeFace().map((p) => ({ x: 0.5 + (p.x - 0.5) * 0.3, y: 0.5 + (p.y - 0.5) * 0.3, z: 0 }));
    const big = makeFace();
    const vision = { hold: () => () => {}, get: async () => ({ detectForVideo: () => ({ faceLandmarks: [small, big], faceBlendshapes: [{ a: 1 }, { a: 2 }] }) }), stamp: (_k, _m, t) => t, idleFor: () => Infinity, close() {} };
    const h = await acquireFaceLandmarker({ vision });
    const r = h.detect({}, 1);
    expect(r.blendshapes).toEqual({ a: 2 });
    expect(r.landmarks[0].x).toBeCloseTo(big[0].x, 6);
    h.release();
  });
});
