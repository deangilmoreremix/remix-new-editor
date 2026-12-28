// VO-09 follow-up: each prospect's own window, the start offset, and the better held still. Synthetic readings only (no real faces).
import { describe, expect, it, vi } from 'vitest';
import { greetingCoverTracks, coverWindow, coverEndsByContact } from '../../../lib/outreach/greetingCover.js';
import { scoreStill, pickStillTime, stillScanTimes } from '../../../lib/outreach/stillScore.js';
import { bestStillTime, prepareGreetingCover } from '../../../lib/outreach/greetingCoverRun.js';
import { timelineToComposition } from '../../../lib/editor/remotion/timelineToComposition.js';
import { defaultDraft, buildCampaignProject } from '../../../lib/outreach/draft.js';
import { fakeVision, fakeGrabber, meshFace } from './_vo09Fakes.js';

const ready = (cover) => {
  const d = defaultDraft();
  d.video = { url: 'https://store/rec.webm', duration: 20, hasAudio: true, type: 'both' };
  d.voice = { ...d.voice, mode: 'clone', cloneVoiceId: 'voice_abc123', consent: { at: '2026-11-15T00:00:00Z', userId: 'u1' }, fallbackUrl: 'https://store/g.mp3', fallbackDuration: 1.8 };
  d.cta = { enabled: true, label: 'Book', url: 'https://cal.com/me' };
  d.contacts = [{ id: 'c1', firstName: 'Ann', company: 'Acme', email: 'a@x.example' }, { id: 'c2', firstName: 'Bo', email: 'b@x.example' }, { id: 'c3', firstName: '', email: 'c@x.example' }];
  d.greetingCover = cover;
  return d;
};
const V = { c1: { url: 'https://store/a.mp3', duration: 3.2 }, c2: { url: 'https://store/b.mp3', duration: 1.4 }, c3: { url: 'https://store/c.mp3', duration: 0.3 } };
const layerFor = (project, id, profile) => timelineToComposition(project, { profile }).layers.find((l) => l.id === id);

describe('per-prospect window', () => {
  it('coverEndsByContact: own duration, capped by recording and first words; no duration keeps the campaign-wide end', () => {
    expect(coverEndsByContact({}, { a: { duration: 2 }, b: { duration: 30 }, c: {}, d: { duration: 0.3 } }, { videoSeconds: 10 })).toEqual({ a: 2, b: 10, d: 0 });
    expect(coverEndsByContact({ introEnd: 1.5 }, { a: { duration: 2 } }, { videoSeconds: 10 })).toEqual({ a: 1.5 });
    // a listed prospect with no greeting of their own hears the fallback: its measured length, else nothing (campaign-wide end)
    expect(coverEndsByContact({}, { a: { duration: 2 } }, { videoSeconds: 10, fallbackSeconds: 1.2, contactIds: ['a', 'z'] })).toEqual({ a: 2, z: 1.2 });
    expect(coverEndsByContact({}, { a: { duration: 2 } }, { videoSeconds: 10, fallbackSeconds: 0, contactIds: ['a', 'z'] })).toEqual({ a: 2 });
  });
  it('each prospect gets their own card and cover length; the prospect with no variant keeps the longest; too short means none', () => {
    const d = ready({ nameCard: { on: true }, mode: 'cutaway', cutaway: { asset: 'logo' } });
    d.contacts.push({ id: 'c4', firstName: 'Di', email: 'd@x.example' });
    const p = buildCampaignProject(d, { variants: V });
    const sec = (l) => l.durationInFrames / 30;
    expect(sec(layerFor(p, 'greeting-name-card', { id: 'c1', variables: { firstName: 'Ann' } }))).toBeCloseTo(3.2, 1);
    expect(sec(layerFor(p, 'greeting-name-card', { id: 'c2', variables: { firstName: 'Bo' } }))).toBeCloseTo(1.4, 1);
    expect(sec(layerFor(p, 'greeting-cutaway-plate', { id: 'c2', variables: { firstName: 'Bo' } }))).toBeCloseTo(1.4, 1);
    expect(sec(layerFor(p, 'greeting-name-card', { id: 'c4', variables: { firstName: 'Di' } }))).toBeCloseTo(1.8, 1); // no greeting of their own: the fallback's measured length (1.8 s)
    d.voice.fallbackDuration = 0; // not measured: campaign-wide
    expect(sec(layerFor(buildCampaignProject(d, { variants: V }), 'greeting-name-card', { id: 'c4', variables: { firstName: 'Di' } }))).toBeCloseTo(3.2, 1);
    expect(layerFor(p, 'greeting-name-card', { id: 'c3', variables: { firstName: '' } })).toBeUndefined(); // no first name: no card
    expect(layerFor(p, 'greeting-cutaway-plate', { id: 'c3', variables: { firstName: '' } })).toBeUndefined(); // 0.3 s greeting: nothing to cover
    expect(layerFor(p, 'greeting-name-card', null)).toBeTruthy(); // editor preview (no contact) keeps the campaign clip
  });
  it('never longer than the presenter\'s first words', () => {
    const p = buildCampaignProject(ready({ nameCard: { on: true }, introEnd: 2 }), { variants: V });
    expect(layerFor(p, 'greeting-name-card', { id: 'c1', variables: { firstName: 'Ann' } }).durationInFrames / 30).toBeCloseTo(2, 1);
  });
  it('a "same audio" campaign still gets nothing', () => {
    const d = ready({ nameCard: { on: true }, mode: 'cutaway' }); d.kind = 'same';
    expect(buildCampaignProject(d, { variants: V }).tracks.some((t) => /greeting/.test(t.id))).toBe(false);
  });
});

describe('start offset', () => {
  it('the cover starts where the voiceover starts (0 today) and is measured from there', () => {
    const d = ready({ nameCard: { on: true } });
    const p = buildCampaignProject(d, { variants: V });
    const voice = p.tracks.find((t) => t.id.startsWith('track-voiceover')).items[0];
    expect(voice.start).toBe(0);
    expect(p.tracks.find((t) => t.id === 'track-greeting-card').items[0].left).toBe(0);
  });
  it('with a later start the window is shifted, not stretched, and stays inside the recording', () => {
    expect(coverWindow({}, { greetingSeconds: 2, videoSeconds: 20, start: 1 })).toBe(2);
    expect(coverWindow({}, { greetingSeconds: 5, videoSeconds: 4, start: 1 })).toBe(3);
    expect(coverWindow({ introEnd: 2.5 }, { greetingSeconds: 5, videoSeconds: 20, start: 1 })).toBe(1.5);
    const t = greetingCoverTracks({ nameCard: { on: true } }, 20, { greetingSeconds: 2, videoSeconds: 20, greetingStart: 1, variants: { c1: { duration: 1 } } });
    const clip = t[0].items[0];
    expect(clip.left).toBeCloseTo(5, 5); expect(clip.width).toBeCloseTo(10, 5); expect(clip.endByContact.c1).toBe(2);
  });
});

const blend = (o) => ({ blend: { jawOpen: 0.02, mouthClose: 0, eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05, ...o } });
describe('still frame scoring', () => {
  it('prefers a closed mouth and open eyes; rejects an open mouth, a blink, no face', () => {
    expect(scoreStill(blend())).toBeGreaterThan(0.85);
    expect(scoreStill(blend({ jawOpen: 0.6 }))).toBe(null);
    expect(scoreStill(blend({ eyeBlinkLeft: 0.9 }))).toBe(null);
    expect(scoreStill(blend({ eyeBlinkRight: 0.9 }))).toBe(null);
    expect(scoreStill(null)).toBe(null); expect(scoreStill({})).toBe(null); expect(scoreStill({ blend: {} })).toBe(null);
    expect(scoreStill(blend({ jawOpen: 0.6, mouthClose: 0.55 }))).toBeGreaterThan(0.5); // lips sealed while the jaw reads open is a closed mouth
    expect(scoreStill({ blend: { categories: undefined } })).toBe(null);
  });
  it('accepts the raw category list too', () => {
    expect(scoreStill({ blendshapes: { categories: [{ categoryName: 'jawOpen', score: 0 }, { categoryName: 'eyeBlinkLeft', score: 0 }] } })).toBe(1);
  });
  it('picks the best frame, the earlier of near ties, and null when nothing qualifies', () => {
    const f = (t, o, face = true) => ({ t, faces: face ? [blend(o)] : [] });
    expect(pickStillTime([f(0.1, { jawOpen: 0.5 }), f(0.35, { jawOpen: 0.1 }), f(0.6, {}), f(0.85, {})])).toMatchObject({ at: 0.6 });
    expect(pickStillTime([f(0.1, { eyeBlinkLeft: 0.8 }), f(0.35, {}, false), f(0.6, { jawOpen: 0.9 })])).toBe(null);
    expect(pickStillTime([])).toBe(null); expect(pickStillTime(undefined)).toBe(null);
  });
  it('scans the first 2.5 s at a few fps, never past a short recording', () => {
    const t = stillScanTimes(20); expect(t[0]).toBe(0.1); expect(t[t.length - 1]).toBeLessThanOrEqual(2.5); expect(t.length).toBeGreaterThan(8);
    expect(stillScanTimes(1).every((x) => x <= 0.9)).toBe(true);
    expect(stillScanTimes(0.05)).toEqual([0.1]);
  });
});

describe('bestStillTime (consent, fall back, release)', () => {
  // frames: the faces each read gives ({ blend } shapes from `blend()`), through the studio's shared loader stand-in.
  const mk = (frames, over = {}) => {
    const vision = fakeVision({ read: (i) => { const f = frames[i % frames.length]; return f ? [meshFace(f.blend)] : []; }, prepareError: over.prepareError });
    const g = fakeGrabber({ seconds: 10, at: over.at });
    return { vision, g, deps: { vision, grabber: g.grabber } };
  };
  const mem = (pre = false) => { const m = pre ? { 'outreach-vision-consent:face': '1' } : {}; return { m, st: { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } } }; };
  const good = blend({}); const open = blend({ jawOpen: 0.9 });
  it('asks first; declined means no model is loaded and null', async () => {
    const m = mk([good]); const ask = vi.fn(async () => false); const s = mem();
    expect(await bestStillTime('u', { duration: 10, ask, storage: s.st, deps: m.deps })).toBe(null);
    expect(ask).toHaveBeenCalledTimes(1); expect(m.vision.prepare).not.toHaveBeenCalled(); expect(m.g.grabber).not.toHaveBeenCalled(); expect(s.m['outreach-vision-consent:face']).toBeUndefined();
  });
  it('with no ask function it behaves as declined', async () => {
    const m = mk([good]);
    expect(await bestStillTime('u', { duration: 10, storage: mem().st, deps: m.deps })).toBe(null); expect(m.vision.prepare).not.toHaveBeenCalled();
  });
  it('agreed: remembers the consent (the eye-check key), picks the closed-mouth frame, and releases the task and the hidden video', async () => {
    const m = mk([open, open, good, open]); const ask = vi.fn(async () => true); const s = mem();
    const r = await bestStillTime('u', { duration: 10, ask, storage: s.st, deps: m.deps });
    expect(r.at).toBeCloseTo(0.6, 5); expect(s.m['outreach-vision-consent:face']).toBe('1');
    expect(m.vision.hold).toHaveBeenCalledWith('face', 'IMAGE');
    expect(m.vision.release).toHaveBeenCalledTimes(1); expect(m.g.close).toHaveBeenCalledTimes(1);
  });
  it('already agreed: no question', async () => {
    const m = mk([good]); const ask = vi.fn();
    expect((await bestStillTime('u', { duration: 10, ask, storage: mem(true).st, deps: m.deps })).at).toBe(0.1); expect(ask).not.toHaveBeenCalled();
  });
  it('no face anywhere, a model that cannot load, or an unreadable video: null, and everything is released', async () => {
    const none = mk([null]);
    expect(await bestStillTime('u', { duration: 10, storage: mem(true).st, deps: none.deps })).toBe(null); expect(none.vision.release).toHaveBeenCalled(); expect(none.g.close).toHaveBeenCalled();
    const bad = mk([good], { prepareError: new Error('model') });
    expect(await bestStillTime('u', { duration: 10, storage: mem(true).st, deps: bad.deps })).toBe(null); expect(bad.g.close).toHaveBeenCalled(); expect(bad.vision.release).toHaveBeenCalled();
    const unreadable = mk([good], { at: async () => null });
    expect(await bestStillTime('u', { duration: 10, storage: mem(true).st, deps: unreadable.deps })).toBe(null);
  });
  it('stopping aborts and still releases', async () => {
    const m = mk([good]); const ac = new AbortController(); ac.abort();
    await expect(bestStillTime('u', { duration: 10, signal: ac.signal, storage: mem(true).st, deps: m.deps })).rejects.toMatchObject({ name: 'AbortError' });
    expect(m.vision.release).toHaveBeenCalledTimes(1); expect(m.g.close).toHaveBeenCalledTimes(1);
  });
});

describe('prepareGreetingCover uses the better frame', () => {
  const grab = () => vi.fn(async () => [{ toBlob: (cb) => cb(new Blob(['j'], { type: 'image/jpeg' })) }]);
  const base = (over) => ({ detectSilences: async () => [], speechStart: () => 0, grabFrames: grab(), ...over });
  it('grabs the chosen time and records it; falls back to 0.1 s exactly as before', async () => {
    const d = ready({ mode: 'freeze' }); const up = async () => 'https://store/s.jpg';
    const a = base({ bestStill: async () => ({ at: 0.85, score: 0.9 }) });
    const out = await prepareGreetingCover({ draft: d, upload: up, deps: a });
    expect(a.grabFrames.mock.calls[0][1]).toEqual([0.85]); expect(out.still.at).toBe(0.85);
    const b = base({ bestStill: async () => null });
    const out2 = await prepareGreetingCover({ draft: d, upload: up, deps: b });
    expect(b.grabFrames.mock.calls[0][1]).toEqual([0.1]); expect(out2.still.at).toBe(0.1);
  });
  it('the question and the storage are passed on; a campaign with no freeze never asks', async () => {
    const ask = vi.fn(); const bestStill = vi.fn(async () => null);
    await prepareGreetingCover({ draft: ready({ mode: 'cutaway' }), upload: vi.fn(), ask, deps: base({ bestStill }) });
    expect(bestStill).not.toHaveBeenCalled();
    await prepareGreetingCover({ draft: ready({ mode: 'freeze' }), upload: async () => 'https://s/x.jpg', ask, deps: base({ bestStill }) });
    expect(bestStill.mock.calls[0][1].ask).toBe(ask);
  });
});
