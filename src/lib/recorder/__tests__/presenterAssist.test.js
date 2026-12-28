import { describe, it, expect, vi } from 'vitest';
import { createPresenterAssist, canRunAction, loadCoach, saveCoach } from '../presenterAssist.js';
import { DEFAULTS, normaliseSettings } from '../../outreach/gestureControls.js';
import { faceRead, hand } from '../../outreach/__tests__/_visionFixtures.js';

const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } }; };

function rig({ coach = true, gestures = true, phase = 'recording', prompter = true, map } = {}) {
  const state = { phase, coach, gesture: normaliseSettings({ on: gestures, ...(map ? { map } : {}) }), prompter };
  const log = { hints: [], progress: [], actions: [], marks: [], calls: [], errors: [] };
  let feed = null; let stops = 0; let kinds = null;
  const loop = (o) => { feed = o; kinds = o.kinds; return { stop() { stops += 1; } }; };
  const a = createPresenterAssist({
    getVideo: () => ({}), getPhase: () => state.phase, prompterOn: () => state.prompter, takeSeconds: () => 42,
    coachOn: () => state.coach, gestureSettings: () => state.gesture, vision: {}, loop,
    actions: { pause: () => log.calls.push('pause'), resume: () => log.calls.push('resume'), stop: () => log.calls.push('stop'), countdown: () => log.calls.push('countdown'), nextLine: () => log.calls.push('next'), mark: (k, t) => log.marks.push([k, t]) },
    onHints: (h) => log.hints.push(h), onProgress: (p) => log.progress.push(p), onAction: (e) => log.actions.push(e), onError: (e) => log.errors.push(e),
  });
  const read = (now, { face = true, gesture = null } = {}) => feed.onReading({ now, faces: face ? [faceRead({})] : [], hands: gesture ? [{ ...hand({}), gesture: { name: gesture, score: 0.9 } }] : [] });
  return { a, state, log, read, stops: () => stops, kinds: () => kinds, feed: () => feed };
}

describe('canRunAction', () => {
  it('lets each action run only where it makes sense', () => {
    expect(canRunAction('countdown', { phase: 'setup' })).toBe(true);
    expect(canRunAction('countdown', { phase: 'recording' })).toBe(false);
    expect(canRunAction('stop', { phase: 'setup' })).toBe(false);
    expect(canRunAction('stop', { phase: 'paused' })).toBe(true);
    expect(canRunAction('pause', { phase: 'recording' })).toBe(true);
    expect(canRunAction('pause', { phase: 'review' })).toBe(false);
    expect(canRunAction('markGood', { phase: 'paused' })).toBe(false);
    expect(canRunAction('markEdit', { phase: 'recording' })).toBe(true);
    expect(canRunAction('nextLine', { phase: 'recording', prompterOn: false })).toBe(false);
    expect(canRunAction('nextLine', { phase: 'recording', prompterOn: true })).toBe(true);
    expect(canRunAction('mystery', { phase: 'recording' })).toBe(false);
  });
});

describe('createPresenterAssist', () => {
  it('does nothing and loads no model while both helps are off', () => {
    const r = rig({ coach: false, gestures: false });
    expect(r.a.sync()).toBe(false); expect(r.a.running()).toBe(false);
  });

  it('reads only the models that are switched on', () => {
    expect(rig({ coach: true, gestures: false }).a.sync()).toBe(true);
    const only = rig({ coach: true, gestures: false }); only.a.sync(); expect(only.kinds()).toEqual(['face']);
    const both = rig(); both.a.sync(); expect(both.kinds()).toEqual(['face', 'gesture']);
    const g = rig({ coach: false }); g.a.sync(); expect(g.kinds()).toEqual(['gesture']);
  });

  it('shows a hint only after it has held, and clears it once it is gone', () => {
    const r = rig({ gestures: false }); r.a.sync();
    r.read(0, { face: true }); r.read(100, { face: false }); r.read(1000, { face: false }); r.read(5000, { face: false });
    const shown = r.log.hints.filter((h) => h.length);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown[0][0].id).toBe('gone');
    r.read(5100, { face: true }); r.read(8000, { face: true });
    expect(r.log.hints[r.log.hints.length - 1]).toEqual([]);
  });

  it('a gesture must be held before it acts, and then acts once', () => {
    const r = rig({ coach: false }); r.a.sync();
    r.read(0, { gesture: 'Thumb_Up' }); r.read(500, { gesture: 'Thumb_Up' });
    expect(r.log.marks).toEqual([]);
    r.read(1300, { gesture: 'Thumb_Up' }); r.read(1500, { gesture: 'Thumb_Up' });
    expect(r.log.marks).toEqual([['good', 42]]);
    expect(r.log.actions).toEqual([{ action: 'markGood', gesture: 'Thumb_Up' }]);
  });

  it('thumbs down marks a part to edit', () => {
    const r = rig({ coach: false }); r.a.sync();
    for (let t = 0; t <= 1400; t += 200) r.read(t, { gesture: 'Thumb_Down' });
    expect(r.log.marks).toEqual([['edit', 42]]);
  });

  it('stopping needs the longer hold', () => {
    const r = rig({ coach: false }); r.a.sync();
    for (let t = 0; t <= 1500; t += 250) r.read(t, { gesture: 'Closed_Fist' });
    expect(r.log.calls).toEqual([]);
    for (let t = 1750; t <= 2600; t += 250) r.read(t, { gesture: 'Closed_Fist' });
    expect(r.log.calls).toEqual(['stop']);
  });

  it('an open palm pauses while recording and resumes while paused', () => {
    const r = rig({ coach: false }); r.a.sync();
    for (let t = 0; t <= 1400; t += 200) r.read(t, { gesture: 'Open_Palm' });
    expect(r.log.calls).toEqual(['pause']);
    r.state.phase = 'paused';
    for (let t = 5000; t <= 6400; t += 200) r.read(t, { gesture: 'Open_Palm' }); // let go in between: the cooldown has passed
    expect(r.log.calls).toEqual(['pause']); // held on through the quiet time: must be let go first
    r.read(7000, {}); r.read(7500, {});
    for (let t = 8000; t <= 9400; t += 200) r.read(t, { gesture: 'Open_Palm' });
    expect(r.log.calls).toEqual(['pause', 'resume']);
  });

  it('a gesture does nothing in a phase where its action does not fit', () => {
    const r = rig({ coach: false, phase: 'setup' }); r.a.sync();
    for (let t = 0; t <= 1400; t += 200) r.read(t, { gesture: 'Thumb_Up' });
    expect(r.log.marks).toEqual([]);
    for (let t = 5000; t <= 6400; t += 200) r.read(t, { gesture: 'Victory' });
    expect(r.log.calls).toEqual(['countdown']);
  });

  it('a mapped-to-nothing gesture does nothing, and a changed mapping is honoured on the next sync', () => {
    const r = rig({ coach: false }); r.a.sync();
    for (let t = 0; t <= 1400; t += 200) r.read(t, { gesture: 'ILoveYou' });
    expect(r.log.calls).toEqual([]);
    r.state.gesture = normaliseSettings({ on: true, map: { ILoveYou: 'nextLine' } });
    r.a.sync();
    for (let t = 0; t <= 1400; t += 200) r.read(t, { gesture: 'ILoveYou' });
    expect(r.log.calls).toEqual(['next']);
  });

  it('ignores readings during the countdown and in review', () => {
    const r = rig({ phase: 'review' }); r.a.sync();
    for (let t = 0; t <= 2600; t += 200) r.read(t, { gesture: 'Closed_Fist' });
    expect(r.log.calls).toEqual([]);
    r.state.phase = 'countdown';
    for (let t = 3000; t <= 6000; t += 200) r.read(t, { gesture: 'Victory' });
    expect(r.log.calls).toEqual([]);
  });

  it('stops the loop and clears the screen when switched off or when the model fails', () => {
    const r = rig(); r.a.sync();
    const before = r.stops();
    r.state.coach = false; r.state.gesture = normaliseSettings({ on: false });
    expect(r.a.sync()).toBe(false);
    expect(r.stops()).toBeGreaterThan(before);
    expect(r.a.running()).toBe(false);
    const f = rig(); f.a.sync();
    f.feed().onError(new Error('model failed'));
    expect(f.log.errors[0].message).toBe('model failed'); expect(f.a.running()).toBe(false);
  });
});

describe('remembered choices', () => {
  it('start off, and are remembered', () => {
    const s = mem();
    expect(loadCoach(s)).toBe(false); saveCoach(true, s); expect(loadCoach(s)).toBe(true); saveCoach(false, s); expect(loadCoach(s)).toBe(false);
    expect(DEFAULTS.on).toBe(false);
  });
});

describe('createPresenterAssist: eye-contact coach (VO-08)', () => {
  function rigGaze({ gazeOn = true, coach = false, gestures = false, phase = 'recording' } = {}) {
    const seen = []; let stopped = 0; let kinds = null; let feed = null; let model = 0;
    const state = { gazeOn, phase };
    const loop = (o) => { feed = o; kinds = o.kinds; model += 1; return { stop() {} }; };
    const a = createPresenterAssist({
      getVideo: () => ({}), getPhase: () => state.phase, coachOn: () => coach, gestureSettings: () => normaliseSettings({ on: gestures }), vision: {}, loop, actions: {},
      gaze: { on: () => state.gazeOn, onReading: (face, now, ph) => seen.push([face, now, ph]), onStop: () => { stopped += 1; } },
    });
    return { a, seen, state, kinds: () => kinds, feed: () => feed, stopped: () => stopped, loops: () => model };
  }
  it('is off by default (no gaze option): nothing starts', () => {
    const r = createPresenterAssist({ getVideo: () => ({}), getPhase: () => 'setup', coachOn: () => false, gestureSettings: () => normaliseSettings({ on: false }), vision: {}, loop: () => { throw new Error('should not start'); }, actions: {} });
    expect(r.sync()).toBe(false);
  });
  it('turning it on starts ONE face reading, shared with the hints (no second loop or model), and passes each face with its phase', () => {
    const r = rigGaze({ coach: true }); r.a.sync();
    expect(r.kinds()).toEqual(['face']); expect(r.loops()).toBe(1);
    r.feed().onReading({ now: 1000, faces: [faceRead({})], hands: [] });
    expect(r.seen.length).toBe(1); expect(r.seen[0][1]).toBe(1000); expect(r.seen[0][2]).toBe('recording'); expect(r.seen[0][0].pts.length).toBe(478);
    r.feed().onReading({ now: 1125, faces: [], hands: [] });
    expect(r.seen[1][0]).toBeNull(); // no face is passed on as null, not dropped
  });
  it('reads no face model when only gestures are on, and stops and resets cleanly', () => {
    const r = rigGaze({ gazeOn: false, gestures: true }); r.a.sync(); expect(r.kinds()).toEqual(['gesture']);
    const g = rigGaze(); g.a.sync(); const before = g.stopped(); g.a.stop(); expect(g.stopped()).toBe(before + 1); expect(g.a.running()).toBe(false);
  });
  it('does not feed the coach during the countdown or the review', () => {
    const r = rigGaze(); r.a.sync();
    r.state.phase = 'countdown'; r.feed().onReading({ now: 1, faces: [faceRead({})], hands: [] });
    r.state.phase = 'review'; r.feed().onReading({ now: 2, faces: [faceRead({})], hands: [] });
    expect(r.seen.length).toBe(0);
  });
});
