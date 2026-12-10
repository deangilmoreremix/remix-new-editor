import { describe, it, expect, vi } from 'vitest';
import {
  createGestureController, normaliseSettings, loadSettings, saveSettings, DEFAULT_MAP, DEFAULTS, strongestGesture, GESTURES, ACTIONS,
} from '../gestureControls.js';
import { createHintTracker, interpret, startLiveLoop } from '../liveCoach.js';
import { scanTimes, scanFrames, scanVideo, reportsFrom, modelsFor, modelDetectors } from '../vision/scan.js';
import { createVisionLoader, normalise, taskOptions } from '../vision/loader.js';
import { VISION_MODELS, downloadDetails, totalMb, modelList } from '../vision/models.js';
import { ensureVisionConsent, pendingModels } from '../vision/consent.js';
import { faceRead, faceFrame, hand } from './_visionFixtures.js';

const on = (over = {}) => ({ ...DEFAULTS, on: true, ...over });

describe('gesture controls', () => {
  it('is off until the person turns it on', () => {
    const onAction = vi.fn();
    const c = createGestureController(DEFAULTS, { onAction });
    for (let t = 0; t <= 5000; t += 100) c.update('Open_Palm', 0.99, t);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('acts only after the gesture has been held steady', () => {
    const onAction = vi.fn();
    const c = createGestureController(on(), { onAction });
    for (let t = 0; t < 1100; t += 100) expect(c.update('Thumb_Up', 0.95, t)).toBeNull();
    expect(c.update('Thumb_Up', 0.95, 1200)).toEqual({ action: 'markGood', gesture: 'Thumb_Up' });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('needs a longer hold to stop', () => {
    const c = createGestureController(on());
    let fired = null;
    for (let t = 0; t <= 2100; t += 100) fired = c.update('Closed_Fist', 0.95, t) || fired;
    expect(fired).toBeNull();
    expect(c.update('Closed_Fist', 0.95, 2300)).toEqual({ action: 'stop', gesture: 'Closed_Fist' });
  });

  it('does not act on a gesture the model is unsure of, or on "None"', () => {
    const c = createGestureController(on());
    for (let t = 0; t <= 4000; t += 100) { c.update('Open_Palm', 0.4, t); c.update('None', 0.99, t); }
    expect(c.update('Open_Palm', 0.4, 4100)).toBeNull();
  });

  it('starts the hold again when the gesture changes', () => {
    const c = createGestureController(on());
    for (let t = 0; t < 1000; t += 100) c.update('Thumb_Up', 0.95, t);
    c.update('Thumb_Down', 0.95, 1000);
    expect(c.update('Thumb_Down', 0.95, 1500)).toBeNull();
    expect(c.update('Thumb_Down', 0.95, 2300)?.action).toBe('markEdit');
  });

  it('forgives a very short gap but not a long one', () => {
    const c = createGestureController(on());
    for (let t = 0; t < 600; t += 100) c.update('Thumb_Up', 0.95, t);
    c.update('None', 0.9, 700); // a flicker
    expect(c.update('Thumb_Up', 0.95, 1300)?.action).toBe('markGood');
    const d = createGestureController(on());
    for (let t = 0; t < 600; t += 100) d.update('Thumb_Up', 0.95, t);
    d.update('None', 0.9, 700); d.update('None', 0.9, 1300); // a real gap
    expect(d.update('Thumb_Up', 0.95, 1400)).toBeNull();
  });

  it('keeps quiet after an action, and needs the gesture let go before it acts again', () => {
    const onAction = vi.fn();
    const c = createGestureController(on({ cooldownMs: 3000 }), { onAction });
    for (let t = 0; t <= 1300; t += 100) c.update('Thumb_Up', 0.95, t);
    for (let t = 1400; t <= 6000; t += 100) c.update('Thumb_Up', 0.95, t); // held on through the quiet time
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('waits when the recorder says it is not the moment', () => {
    const canRun = vi.fn(() => false); const onAction = vi.fn();
    const c = createGestureController(on(), { canRun, onAction });
    for (let t = 0; t <= 2000; t += 100) c.update('Open_Palm', 0.95, t);
    expect(canRun).toHaveBeenCalledWith('pause'); expect(onAction).not.toHaveBeenCalled();
  });

  it('reports how far the hold has got, and ignores a gesture mapped to nothing', () => {
    const progress = vi.fn();
    const c = createGestureController(on(), { onProgress: progress });
    c.update('Victory', 0.95, 0); c.update('Victory', 0.95, 600);
    expect(progress).toHaveBeenLastCalledWith({ gesture: 'Victory', action: 'countdown', fraction: 0.5 });
    const quiet = vi.fn();
    const d = createGestureController(on(), { onProgress: quiet });
    d.update('ILoveYou', 0.99, 0); d.update('ILoveYou', 0.99, 3000);
    expect(quiet).not.toHaveBeenCalledWith(expect.objectContaining({ gesture: 'ILoveYou' }));
  });

  it('can be set to run something on the "I love you" sign', () => {
    const c = createGestureController(on({ map: { ...DEFAULT_MAP, ILoveYou: 'markGood' } }));
    for (let t = 0; t < 1200; t += 100) c.update('ILoveYou', 0.95, t);
    expect(c.update('ILoveYou', 0.95, 1300)?.action).toBe('markGood');
  });
});

describe('gesture settings', () => {
  it('keeps known gestures and actions, and drops the rest', () => {
    const s = normaliseSettings({ on: true, map: { Open_Palm: 'stop', Thumb_Up: 'launch rockets', Bogus: 'pause' }, holdMs: 1, stopHoldMs: 99999 });
    expect(s.map.Open_Palm).toBe('stop'); expect(s.map.Thumb_Up).toBe(DEFAULT_MAP.Thumb_Up); expect(s.map.Bogus).toBeUndefined();
    expect(s.holdMs).toBe(500); expect(s.stopHoldMs).toBe(8000);
    expect(normaliseSettings({}).on).toBe(false);
  });
  it('keeps a stop at least as long as any other hold', () => {
    expect(normaliseSettings({ holdMs: 3000, stopHoldMs: 1000 }).stopHoldMs).toBeGreaterThanOrEqual(3000);
  });
  it('saves and loads, and survives a broken store', () => {
    const store = new Map(); const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    saveSettings({ on: true, map: { ...DEFAULT_MAP, Victory: 'pause' } }, storage);
    expect(loadSettings(storage)).toMatchObject({ on: true, map: { Victory: 'pause' } });
    expect(loadSettings({ getItem: () => '{not json' }).on).toBe(false);
    expect(loadSettings({ getItem: () => { throw new Error('blocked'); } }).on).toBe(false);
    expect(() => saveSettings({}, { setItem: () => { throw new Error('full'); } })).not.toThrow();
  });
  it('every gesture has an action, and every action is named', () => {
    expect(GESTURES.every((g) => Object.hasOwn(DEFAULT_MAP, g))).toBe(true);
    expect(Object.values(DEFAULT_MAP).every((a) => Object.hasOwn(ACTIONS, a))).toBe(true);
  });
  it('takes the strongest gesture among two hands', () => {
    expect(strongestGesture([{ gesture: { name: 'Thumb_Up', score: 0.6 } }, { gesture: { name: 'Open_Palm', score: 0.9 } }, { gesture: null }])).toEqual({ name: 'Open_Palm', score: 0.9 });
    expect(strongestGesture([])).toBeNull();
  });
});

describe('live hints settle before they show', () => {
  it('shows a hint only after it has held, and drops it only after it has gone', () => {
    const tr = createHintTracker({ showAfterMs: 1000, hideAfterMs: 800 });
    const tilt = [{ id: 'tilt', text: 'Level your head' }];
    expect(tr.update(tilt, 0)).toEqual([]);
    expect(tr.update(tilt, 600)).toEqual([]);
    expect(tr.update(tilt, 1100)).toEqual(tilt);
    expect(tr.update([], 1500)).toEqual(tilt);   // gone for a moment: still shown
    expect(tr.update([], 2000)).toEqual([]);     // gone for good
  });
  it('does not show a hint that flickers', () => {
    const tr = createHintTracker({ showAfterMs: 1000, hideAfterMs: 500 });
    const h = [{ id: 'low', text: 'x' }];
    tr.update(h, 0); tr.update([], 300); tr.update([], 900); // gone long enough to be forgotten
    expect(tr.update(h, 1000)).toEqual([]);
    expect(tr.update(h, 1900)).toEqual([]);
  });
  it('clears', () => { const tr = createHintTracker({ showAfterMs: 0 }); tr.update([{ id: 'a', text: 'a' }], 0); tr.clear(); expect(tr.update([], 1)).toEqual([]); });
});

describe('reading one live frame', () => {
  it('turns a frame into hints and the gesture seen', () => {
    const r = interpret({ faces: [faceRead({ cy: 0.78 })], hands: [{ ...hand({ y: 1.05 }), gesture: { name: 'Open_Palm', score: 0.9 } }] }, { lastFaceAt: 0, now: 100 });
    expect(r.hints.map((h) => h.id)).toEqual(expect.arrayContaining(['low', 'hand-cut']));
    expect(r.gesture).toEqual({ name: 'Open_Palm', score: 0.9 }); expect(r.hasFace).toBe(true);
  });
  it('counts how long the face has been gone', () => {
    expect(interpret({ faces: [], hands: [] }, { lastFaceAt: 0, now: 3000 }).hints[0].id).toBe('gone');
    expect(interpret({ faces: [], hands: [] }, { lastFaceAt: null, now: 3000 }).hints).toEqual([]);
  });
});

describe('the live loop', () => {
  const fakeClock = () => {
    let now = 0; const queue = [];
    return { clock: () => now, schedule: (fn, ms) => { const id = queue.push({ fn, at: now + ms }); return id; }, cancel: () => {}, run: async (n) => { for (let i = 0; i < n; i += 1) { const job = queue.shift(); if (!job) return; now = Math.max(now, job.at); await job.fn(); } }, queue };
  };
  const video = { readyState: 4, videoWidth: 640 };

  it('reads the models in video mode with times that only go up, and reports each reading', async () => {
    const c = fakeClock(); const calls = []; const readings = [];
    const vision = { run: async (kind, src, o) => { calls.push([kind, o.mode, o.ts]); return kind === 'face' ? { faces: [1] } : { hands: [2] }; } };
    const loop = startLiveLoop({ video, vision, onReading: (r) => readings.push(r), everyMs: 0, ...c });
    await c.run(3);
    expect(readings.length).toBe(3); expect(readings[0]).toMatchObject({ faces: [1], hands: [2] });
    const ts = calls.map((x) => x[2]);
    expect(ts.every((t, i) => i === 0 || t >= ts[i - 1])).toBe(true);
    expect(calls.every((x) => x[1] === 'VIDEO')).toBe(true);
    loop.stop();
  });

  it('stops when asked, and does not read a preview that has no picture yet', async () => {
    const c = fakeClock(); const run = vi.fn(async () => ({ faces: [], hands: [] }));
    const loop = startLiveLoop({ video: { readyState: 0, videoWidth: 0 }, vision: { run }, onReading: () => {}, ...c });
    await c.run(2); expect(run).not.toHaveBeenCalled();
    loop.stop(); await c.run(2); expect(run).not.toHaveBeenCalled();
  });

  it('reports a model that fails, once, and does not keep retrying', async () => {
    const c = fakeClock(); const onError = vi.fn();
    const vision = { run: async () => { throw new Error('no model'); } };
    startLiveLoop({ video, vision, onReading: () => {}, onError, everyMs: 0, ...c });
    await c.run(5);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe('the scan', () => {
  it('spreads the times over the recording and keeps a long one to the cap', () => {
    const t = scanTimes(10, { fps: 4, maxFrames: 100 });
    expect(t.length).toBeGreaterThan(30); expect(t[0]).toBeGreaterThan(0); expect(t[t.length - 1]).toBeLessThan(10);
    expect(scanTimes(600, { fps: 6, maxFrames: 150 })).toHaveLength(150);
    expect(scanTimes(0)).toEqual([]); expect(scanTimes(0.5, { fps: 6 }).length).toBeGreaterThan(0);
  });

  it('maps the cards to the models they need, one gesture model for the hands', () => {
    expect(modelsFor(['face', 'hands', 'pose']).sort()).toEqual(['face', 'gesture', 'pose']);
    expect(modelsFor(['hands'])).toEqual(['gesture']); expect(modelsFor(['face', 'face'])).toEqual(['face']);
  });

  it('runs each chosen detector on each frame and reports progress', async () => {
    const seen = []; const progress = vi.fn();
    const { frames, failed } = await scanFrames({
      times: [1, 2, 3], grab: async (t) => ({ t }), onProgress: progress,
      detect: { face: async (f) => { seen.push(['face', f.t]); return [faceRead({})]; }, hands: async () => [hand()] },
    });
    expect(frames).toHaveLength(3); expect(failed).toBe(0);
    expect(frames[0].faces).toHaveLength(1); expect(frames[0].hands).toHaveLength(1); expect(frames[0].poses).toEqual([]);
    expect(progress).toHaveBeenCalledTimes(3); expect(progress.mock.calls[2][0]).toMatchObject({ done: 3, total: 3 });
  });

  it('counts a frame it could not read and carries on', async () => {
    const { frames, failed } = await scanFrames({ times: [1, 2, 3], grab: async (t) => (t === 2 ? null : { t }), detect: { face: async () => [faceRead({})] } });
    expect(failed).toBe(1); expect(frames).toHaveLength(3); expect(frames[1].faces).toEqual([]);
    const r = await scanFrames({ times: [1, 2], grab: async () => ({}), detect: { face: async () => { throw new Error('bad frame'); } } });
    expect(r.failed).toBe(2);
  });

  it('stops when told to', async () => {
    const ctl = new AbortController();
    const p = scanFrames({ times: [1, 2, 3, 4], grab: async (t) => { if (t === 2) ctl.abort(); return {}; }, detect: { face: async () => [] }, signal: ctl.signal });
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('gives every report from one pass', () => {
    const frames = Array.from({ length: 10 }, (_, i) => ({ ...faceFrame(i * 0.5, {}), hands: [hand()], poses: [] }));
    const r = reportsFrom(frames, { width: 1280, height: 720, duration: 5 });
    expect(r.face.state).toBe('ok'); expect(r.track.length).toBe(10); expect(r.hands.share).toBe(1); expect(r.pose.state).toBe('unsure');
    expect(reportsFrom(frames, { kinds: ['face'] }).hands).toBeUndefined();
  });

  it('scans a whole recording with the pieces it is given', async () => {
    const prepare = vi.fn(async () => {});
    const closed = vi.fn();
    const grabber = () => ({ size: async () => ({ width: 1280, height: 720, duration: 6 }), grab: async (t) => ({ t }), close: closed });
    const r = await scanVideo('blob:x', { kinds: ['face'], grabber, vision: { prepare, run: async () => ({ faces: [faceRead({})] }) } });
    expect(prepare).toHaveBeenCalledWith(['face'], expect.anything());
    expect(r.frames.length).toBeGreaterThan(10); expect(r.face.state).toBe('ok'); expect(r.track.length).toBeGreaterThan(10);
    expect(closed).toHaveBeenCalled();
  });

  it('says so for a recording with no length, and still closes the video', async () => {
    const closed = vi.fn();
    await expect(scanVideo('blob:x', { grabber: () => ({ size: async () => ({ duration: 0 }), close: closed }), detect: {} })).rejects.toThrow(/no length/);
    expect(closed).toHaveBeenCalled();
  });

  it('builds detectors only for the chosen kinds', () => {
    expect(Object.keys(modelDetectors(['face', 'pose'], { vision: {} })).sort()).toEqual(['face', 'pose']);
  });
});

describe('the models', () => {
  it('has the exact published sizes and says what was and was not checked', () => {
    expect(VISION_MODELS.face.bytes).toBe(3_758_596);
    expect(VISION_MODELS.gesture.bytes).toBe(8_373_440); expect(VISION_MODELS.pose.bytes).toBe(5_777_746);
    expect(VISION_MODELS.face.licence).toBe('verified'); expect(VISION_MODELS.pose.licence).toBe('verified');
    expect(VISION_MODELS.gesture.licence).toBe('unverified');
    expect(Object.values(VISION_MODELS).every((m) => m.url.startsWith('https://storage.googleapis.com/mediapipe-models/'))).toBe(true);
    expect(VISION_MODELS.hand).toBeUndefined(); // hands come from the gesture model
  });
  it('totals the download and warns about the unverified licence', () => {
    expect(totalMb(['face', 'gesture', 'pose'])).toBe(18);
    expect(downloadDetails(['face']).join(' ')).not.toMatch(/licence/i);
    expect(downloadDetails(['face', 'gesture']).join(' ')).toMatch(/gesture model card could not be verified/);
    expect(modelList(['nope', 'face'])).toHaveLength(1);
  });
});

describe('asking before downloading', () => {
  const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
  it('asks for what is not agreed yet, remembers a yes, and asks again only for new models', async () => {
    const storage = memory(); const ask = vi.fn(async () => true);
    await ensureVisionConsent(['face'], { ask, storage });
    expect(ask).toHaveBeenCalledTimes(1); expect(ask.mock.calls[0][0]).toMatchObject({ keys: ['face'], mb: 4 });
    await ensureVisionConsent(['face'], { ask, storage }); expect(ask).toHaveBeenCalledTimes(1);
    await ensureVisionConsent(['face', 'pose'], { ask, storage });
    expect(ask).toHaveBeenCalledTimes(2); expect(ask.mock.calls[1][0].keys).toEqual(['pose']);
    expect(pendingModels(['face', 'pose'], storage)).toEqual([]);
  });
  it('downloads nothing on a no, and asks again next time', async () => {
    const storage = memory(); const ask = vi.fn(async () => false);
    await expect(ensureVisionConsent(['gesture'], { ask, storage })).rejects.toMatchObject({ name: 'AbortError' });
    expect(pendingModels(['gesture'], storage)).toHaveLength(1);
  });
  it('treats no way to ask as a no, and a blocked store as not agreed', async () => {
    await expect(ensureVisionConsent(['face'], { storage: memory() })).rejects.toMatchObject({ name: 'AbortError' });
    expect(pendingModels(['face'], { getItem: () => { throw new Error('blocked'); } })).toHaveLength(1);
  });
});

describe('the loader', () => {
  class Task { constructor(kind, o) { this.kind = kind; this.o = o; this.closed = false; } close() { this.closed = true; } }
  const fakeRuntime = () => {
    const made = [];
    const mk = (kind) => ({ createFromOptions: async (fs, o) => { const t = new Task(kind, o); made.push(t); return t; } });
    const face = mk('face'); const gesture = mk('gesture'); const pose = mk('pose');
    Object.assign(Task.prototype, {
      detect() { return this.kind === 'face' ? { faceLandmarks: [[{ x: 0.1, y: 0.2, z: 0 }]], faceBlendshapes: [{ categories: [{ categoryName: 'mouthSmileLeft', score: 0.7 }] }], facialTransformationMatrixes: [{ data: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] } : { landmarks: [[{ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }]] }; },
      detectForVideo() { return this.detect(); },
      recognize() { return { landmarks: [[{ x: 0.3, y: 0.3, z: 0 }]], handedness: [[{ categoryName: 'Left', score: 0.99 }]], gestures: [[{ categoryName: 'Thumb_Up', score: 0.88 }]] }; },
      recognizeForVideo() { return this.recognize(); },
    });
    return { made, runtime: async () => ({ vision: { FaceLandmarker: face, GestureRecognizer: gesture, PoseLandmarker: pose }, fileset: {} }) };
  };

  it('turns each library result into plain data', () => {
    const { runtime, made } = fakeRuntime();
    return createVisionLoader({ runtime, fetchBytes: async () => new Uint8Array(4) }).run('face', {}).then((r) => {
      expect(r.faces[0]).toMatchObject({ pts: [{ x: 0.1, y: 0.2 }], blend: { mouthSmileLeft: 0.7 }, matrix: expect.any(Array) });
      expect(made[0].o.outputFaceBlendshapes).toBe(true); expect(made[0].o.outputFacialTransformationMatrixes).toBe(true);
      expect(made[0].o.runningMode).toBe('IMAGE');
    });
  });

  it('gives hands with side and gesture from the gesture model, and bodies from the pose model', async () => {
    const { runtime } = fakeRuntime(); const v = createVisionLoader({ runtime, fetchBytes: async () => new Uint8Array(4) });
    expect((await v.run('gesture', {})).hands[0]).toMatchObject({ side: 'Left', gesture: { name: 'Thumb_Up', score: 0.88 } });
    expect((await v.run('pose', {})).poses[0].pts[0]).toMatchObject({ x: 0.5, v: 0.9 });
  });

  it('starts each task once per mode, and uses the video calls in video mode', async () => {
    const { runtime, made } = fakeRuntime(); const v = createVisionLoader({ runtime, fetchBytes: async () => new Uint8Array(4) });
    await Promise.all([v.run('face', {}), v.run('face', {}), v.run('face', {}, { mode: 'VIDEO', ts: 5 })]);
    expect(made.filter((t) => t.kind === 'face')).toHaveLength(2);
    expect(made.find((t) => t.o.runningMode === 'VIDEO')).toBeDefined();
    expect(v.loaded('face')).toBe(true); expect(v.loaded('pose')).toBe(false);
  });

  it('checks the exact size and reports the download as it goes', async () => {
    const { runtime } = fakeRuntime(); const fetchBytes = vi.fn(async (url, bytes, o) => { o.onProgress(0.5); return new Uint8Array(4); });
    const progress = vi.fn();
    await createVisionLoader({ runtime, fetchBytes }).prepare(['face', 'pose'], { onProgress: progress });
    expect(fetchBytes.mock.calls[0][1]).toBe(VISION_MODELS.face.bytes); expect(fetchBytes.mock.calls[1][1]).toBe(VISION_MODELS.pose.bytes);
    expect(progress.mock.calls.some(([p]) => /Downloading the face model.*50%/.test(p.message))).toBe(true);
  });

  it('closes tasks, and tries again after a failed start', async () => {
    const { runtime, made } = fakeRuntime(); let fail = true;
    const v = createVisionLoader({ runtime, fetchBytes: async () => { if (fail) { fail = false; throw new Error('offline'); } return new Uint8Array(4); } });
    await expect(v.run('face', {})).rejects.toThrow('offline');
    await v.run('face', {}); expect(made).toHaveLength(1);
    v.close(); await new Promise((r) => setTimeout(r, 0)); expect(made[0].closed).toBe(true); expect(v.loaded('face')).toBe(false);
  });

  it('rejects a task it does not know, and a request already cancelled', async () => {
    const { runtime } = fakeRuntime(); const v = createVisionLoader({ runtime, fetchBytes: async () => new Uint8Array(4) });
    await expect(v.get('hand')).rejects.toThrow(/Unknown vision task/);
    const ctl = new AbortController(); ctl.abort();
    await expect(v.run('face', {}, { signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('copes with empty results', () => {
    expect(normalise('face', null)).toEqual({ faces: [] }); expect(normalise('gesture', undefined)).toEqual({ hands: [] }); expect(normalise('pose', null)).toEqual({ poses: [] });
    expect(normalise('face', {})).toEqual({ faces: [] });
    expect(() => taskOptions('hand', new Uint8Array(1), 'IMAGE')).toThrow(/Unknown/);
  });
});
