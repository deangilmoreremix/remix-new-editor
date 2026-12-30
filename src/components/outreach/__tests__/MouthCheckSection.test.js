// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createEyeCheck } from '../../../components/outreach/EyeContactReport.js';
import { speechEnvelope } from '../../../lib/outreach/mouthCheck.js';
import { scanMouthWindow, greetingEnvelope } from '../../../lib/recorder/mouthScan.js';
import { fakeVision, fakeGrabber, meshFace } from '../../../lib/outreach/__tests__/_vo09Fakes.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const $ = (s) => document.querySelector(s);
const SR = 8000;
const audio = speechEnvelope(Float32Array.from({ length: 3 * SR }, (_, i) => (Math.floor((i / SR) * 8) % 2 === 0 ? 0.3 : 0.01)), SR);
const frames = (fn) => Array.from({ length: 30 }, (_, i) => { const t = (i + 0.5) / 10; return { t, mouth: fn(t) }; });
const still = frames(() => ({ jawOpen: 0.01, mouthClose: 0, mouthFunnel: 0, mouthPucker: 0 }));
const diff = frames((t) => ({ jawOpen: 0.02 + 0.16 * (Math.floor(t * 5.3) % 2 === 0 ? 1 : 0.1), mouthClose: 0, mouthFunnel: 0, mouthPucker: 0 }));

const follow = frames((t) => ({ jawOpen: 0.02 + 0.16 * (Math.floor(t * 8) % 2 === 0 ? 1 : 0.1), mouthClose: 0, mouthFunnel: 0, mouthPucker: 0 }));

function make({ result = still, consent = true, stored = {}, greeting = { url: 'g.wav', seconds: 3 }, options, getGreetings, hasGreetings, loadImpl, scanImpl } = {}) {
  const state = { url: 'blob:a', greeting };
  const store = { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = String(v); } };
  const scan = scanImpl || vi.fn(async (u, o) => { o.onProgress?.({ message: 'Checking the opening… 3 of 30 frames' }); return { frames: result, failed: 0 }; });
  const eyeScan = vi.fn();
  const ask = vi.fn(async () => consent);
  const loadGreeting = vi.fn(loadImpl || (async () => audio));
  const rerender = () => document.body.replaceChildren(ec.render());
  const ec = createEyeCheck({ el, button, getUrl: () => state.url, getDuration: () => 30, scan: eyeScan, ask, rerender, seek: () => true, storage: store,
    mouth: { getGreeting: () => state.greeting, getGreetings, hasGreetings, getVideoSeconds: () => 30, scan, loadGreeting, options } });
  rerender();
  return { ec, state, scan, eyeScan, ask, loadGreeting, stored };
}

describe('Greeting vs mouth section (VO-09, SYNTHETIC frames: no real face, no real voice)', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('sits inside the existing eye-contact card, runs only on request, and is off without the option', () => {
    const { scan, ask } = make();
    expect($('[data-outreach-eye-check] [data-outreach-mouth-check]')).toBeTruthy();
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/would play over a moving mouth/);
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/does not lip-sync or change your video/);
    expect(scan).not.toHaveBeenCalled(); expect(ask).not.toHaveBeenCalled();
    const bare = createEyeCheck({ el, button, getUrl: () => 'x', getDuration: () => 1, scan: vi.fn(), ask: vi.fn(), rerender: () => {}, seek: () => true });
    expect(bare.render().querySelector('[data-outreach-mouth-check]')).toBeNull();
  });

  it('needs a greeting first', () => {
    make({ greeting: null });
    expect($('[data-mouth-check-run]').disabled).toBe(true);
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/Make the greeting first/);
  });

  it('asks for the face-model consent (same key) then shows an estimated ok verdict and timeline for a still mouth', async () => {
    const { ec, ask, scan, stored, loadGreeting } = make();
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(ec.mouth.state()?.state).toBe('done'));
    expect(ask).toHaveBeenCalledTimes(1); expect(stored['outreach-vision-consent:face']).toBe('1');
    expect(scan.mock.calls[0][1].seconds).toBe(3); expect(loadGreeting.mock.calls[0][0]).toBe('g.wav');
    const t = $('[data-outreach-mouth-check]').textContent;
    expect(t).toMatch(/Looks fine \(estimated\)/); expect(t).toMatch(/mostly still/);
    expect($('[data-mouth-timeline]')).toBeTruthy(); expect($('[data-mouth-row]').children).toHaveLength(30);
    expect($('[data-mouth-advice]')).toBeNull();
  });

  it('a talking mouth out of step shows risky and the safe options as text, with no paid action switched on', async () => {
    const wired = vi.fn();
    const { ec } = make({ result: diff, stored: { 'outreach-vision-consent:face': '1' }, options: { 'name-card': wired, 'paid-lipsync': wired } });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(ec.mouth.state()?.state).toBe('done'));
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/May look out of sync \(estimated\)/);
    expect([...document.querySelectorAll('[data-mouth-option]')].map((n) => n.getAttribute('data-mouth-option'))).toEqual(['name-card', 'cover', 'rerecord-name', 'paid-lipsync']);
    expect(document.querySelector('[data-mouth-option="name-card"] button')).toBeTruthy();
    expect(document.querySelector('[data-mouth-option="paid-lipsync"] button')).toBeNull(); // information only
    expect(document.querySelector('[data-mouth-option="cover"] button')).toBeNull(); // no handler wired
    document.querySelector('[data-mouth-option="name-card"] button').click(); expect(wired).toHaveBeenCalledTimes(1);
  });

  it('declined consent never loads or scans anything', async () => {
    const { ec, scan, loadGreeting } = make({ consent: false });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(ec.mouth.state()?.state).toBe('error'));
    expect(scan).not.toHaveBeenCalled(); expect(loadGreeting).not.toHaveBeenCalled();
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/face model was not downloaded/);
  });

  it('a result belongs to its recording and greeting', async () => {
    const { ec, state } = make({ stored: { 'outreach-vision-consent:face': '1' } });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(ec.mouth.state()?.state).toBe('done'));
    state.greeting = { url: 'g2.wav', seconds: 3 }; document.body.replaceChildren(ec.render());
    expect(ec.mouth.state()).toBeNull();
  });
});

describe('per-prospect greetings, Cancel and advice buttons (SYNTHETIC)', () => {
  const quiet = speechEnvelope(new Float32Array(3 * SR).fill(0), SR);
  const set = (n, extra = {}) => ({ groups: Array.from({ length: n }, (_, i) => ({ url: `g${i}.wav`, seconds: i === 0 ? 3 : 2, ids: [`p${i}`], names: [`Prospect ${i}`] })), distinct: n, total: n, unchecked: 0, notChecked: 0, capped: false, ...extra });
  const consented = { 'outreach-vision-consent:face': '1' };

  it('scans the mouth ONCE over the longest greeting and reports the worst prospect with a count and the first affected', async () => {
    const m = make({ result: follow, stored: consented, getGreetings: () => set(3), loadImpl: async (u) => (u === 'g0.wav' ? audio : { ...audio, env: new Float32Array(audio.env.length).fill(0.2) }) });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(m.ec.mouth.state()?.state).toBe('done'));
    expect(m.scan).toHaveBeenCalledTimes(1); expect(m.scan.mock.calls[0][1].seconds).toBe(3); expect(m.loadGreeting).toHaveBeenCalledTimes(3);
    const t = $('[data-outreach-mouth-check]').textContent;
    expect(t).toMatch(/May look out of sync \(estimated\)/); expect(t).toMatch(/May look out of sync for 2 of 3 checked greetings \(3 prospects\)/);
    expect($('[data-mouth-affected]').textContent).toBe('First affected: Prospect 1, Prospect 2.');
  });
  it('a shorter greeting is judged on its own, shorter, window', async () => {
    const m = make({ result: diff, stored: consented, getGreetings: () => set(2) });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(m.ec.mouth.state()?.state).toBe('done'));
    const { worst } = m.ec.mouth.state().summary; expect(worst.result.series.t.length).toBeLessThanOrEqual(30);
  });
  it('says so when only the first 12 of many greetings were compared, and when some could not be read; falls back to the single greeting alone', async () => {
    const m = make({ stored: consented, getGreetings: () => set(2, { distinct: 40, notChecked: 38, capped: true }), loadImpl: async (u) => { if (u === 'g1.wav') throw new Error('x'); return audio; } });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(m.ec.mouth.state()?.state).toBe('done'));
    const notes = [...document.querySelectorAll('[data-mouth-note]')].map((n) => n.textContent).join(' ');
    expect(notes).toMatch(/Only the first 2 of 40 different greetings were compared \(38 prospects not checked\)/); expect(notes).toMatch(/1 greeting could not be read/);
    document.body.innerHTML = '';
    const solo = make({ stored: consented }); $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(solo.ec.mouth.state()?.state).toBe('done'));
    expect($('[data-mouth-summary]')).toBeNull(); expect(solo.loadGreeting).toHaveBeenCalledTimes(1);
  });
  it('the button is on when only per-prospect greetings exist; no greeting at all explains itself', async () => {
    make({ greeting: null, hasGreetings: () => true, getGreetings: () => set(1) });
    expect($('[data-mouth-check-run]').disabled).toBe(false);
    const m = make({ greeting: null, hasGreetings: () => true, stored: consented, getGreetings: () => set(0) });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(m.ec.mouth.state()?.state).toBe('error'));
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/no greeting to compare with/);
  });
  it('shows progress and a Cancel button; Cancel aborts the scan, which releases in its finally, and nothing is scored', async () => {
    let seen; let release;
    const scanImpl = vi.fn((u, o) => new Promise((resolve, reject) => { seen = o.signal; o.onProgress({ message: 'Checking the opening\u2026 4 of 30 frames' }); release = () => reject(Object.assign(new Error('Stopped'), { name: 'AbortError' })); o.signal.addEventListener('abort', release); }));
    const m = make({ stored: consented, scanImpl });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect($('[data-mouth-cancel]')).toBeTruthy());
    await vi.waitFor(() => expect($('[data-mouth-progress]').textContent).toMatch(/4 of 30 frames/));
    expect($('[data-mouth-check-run]').disabled).toBe(true);
    $('[data-mouth-cancel]').click(); expect(seen.aborted).toBe(true);
    await vi.waitFor(() => expect(m.ec.mouth.state()?.state).toBe('stopped'));
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/Stopped\. Nothing was checked/); expect($('[data-mouth-cancel]')).toBeNull(); expect($('[data-mouth-timeline]')).toBeNull();
    expect($('[data-mouth-check-run]').disabled).toBe(false);
  });
  it('advice buttons call the wired handlers with the affected ids; the paid lip-sync never gets a button', async () => {
    const card = vi.fn(); const rerec = vi.fn(); const paid = vi.fn();
    const m = make({ result: diff, stored: consented, getGreetings: () => set(2), options: { 'name-card': card, 'rerecord-name': rerec, 'paid-lipsync': paid, 'paid-lip-sync': paid } });
    $('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(m.ec.mouth.state()?.state).toBe('done'));
    expect(quiet.env.length).toBeGreaterThan(0);
    document.querySelector('[data-mouth-option="name-card"] button').click(); document.querySelector('[data-mouth-option="rerecord-name"] button').click();
    expect(card).toHaveBeenCalledWith({ affectedIds: ['p0', 'p1'] }); expect(rerec).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-mouth-option="cover"] button')).toBeNull(); expect(document.querySelector('[data-mouth-option="paid-lipsync"] button')).toBeNull(); expect(paid).not.toHaveBeenCalled();
  });
});

describe('mouthScan (browser side, with stand-ins: shared vision loader and frame grabber)', () => {
  it('reads only the window, one frame at a time, with the shared face task, and releases it and the video', async () => {
    const v = fakeVision({ read: () => [meshFace({ jawOpen: 0.1 })] }); const g = fakeGrabber();
    const r = await scanMouthWindow('v', { seconds: 2, vision: v, grabber: g.grabber });
    expect(r.frames).toHaveLength(20); expect(Math.max(...g.seen)).toBeLessThan(2); expect(r.frames[0].mouth.jawOpen).toBe(0.1);
    expect(v.hold).toHaveBeenCalledWith('face', 'IMAGE'); expect(v.prepare).toHaveBeenCalledWith(['face'], expect.anything());
    expect(v.run.mock.calls.every(([kind]) => kind === 'face')).toBe(true); // never a second kind (the one-face recorder task is not used)
    expect(v.release).toHaveBeenCalledTimes(1); expect(g.close).toHaveBeenCalledTimes(1);
  });
  it('reads the biggest face when several people are in the frame', async () => {
    const small = { ...meshFace({ jawOpen: 0.9 }), pts: meshFace().pts.map((p) => ({ x: 0.1 + (p.x - 0.5) * 0.2, y: 0.1 + (p.y - 0.4) * 0.2, z: 0 })) };
    const v = fakeVision({ read: () => [small, meshFace({ jawOpen: 0.05 })] });
    const r = await scanMouthWindow('v', { seconds: 1, vision: v, grabber: fakeGrabber().grabber });
    expect(r.frames[0].mouth.jawOpen).toBe(0.05);
  });
  it('releases even when stopped, and a face with no mouth scores is just no reading', async () => {
    const ctrl = new AbortController();
    const v = fakeVision({ read: () => [meshFace({})] }); const g = fakeGrabber({ at: async () => { ctrl.abort(); return {}; } });
    await expect(scanMouthWindow('v', { seconds: 2, vision: v, grabber: g.grabber, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(v.release).toHaveBeenCalledTimes(1); expect(g.close).toHaveBeenCalledTimes(1);
    const none = await scanMouthWindow('v', { seconds: 1, vision: fakeVision({ read: () => [meshFace({})] }), grabber: fakeGrabber().grabber });
    expect(none.frames.every((f) => f.mouth === null)).toBe(true);
  });
  it('a model that cannot load rejects and still releases the hold and the video', async () => {
    const v = fakeVision({ prepareError: new Error('model') }); const g = fakeGrabber();
    await expect(scanMouthWindow('v', { seconds: 1, vision: v, grabber: g.grabber })).rejects.toThrow('model');
    expect(v.release).toHaveBeenCalledTimes(1); expect(g.close).toHaveBeenCalledTimes(1);
  });
  it('gives the page a turn after every frame (scheduler.yield when present, else a macrotask)', async () => {
    const turns = [];
    const spy = vi.spyOn(globalThis, 'setTimeout').mockImplementation((fn, ms) => { turns.push(ms); fn(); return 0; });
    try { await scanMouthWindow('v', { seconds: 1, vision: fakeVision(), grabber: fakeGrabber().grabber }); } finally { spy.mockRestore(); }
    expect(turns.filter((m) => m === 0).length).toBeGreaterThanOrEqual(10);
    const y = vi.fn(async () => {}); globalThis.scheduler = { yield: y };
    try { await scanMouthWindow('v', { seconds: 1, vision: fakeVision(), grabber: fakeGrabber().grabber }); } finally { delete globalThis.scheduler; }
    expect(y).toHaveBeenCalledTimes(10);
  });
  it('a stop pressed between frames ends it at the next frame, and the greeting load is stopped too', async () => {
    const ctrl = new AbortController(); let reads = 0;
    const v = fakeVision(); const g = fakeGrabber({ at: async () => { reads += 1; if (reads === 3) ctrl.abort(); return {}; } });
    await expect(scanMouthWindow('v', { seconds: 5, vision: v, grabber: g.grabber, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toBe(3); expect(v.release).toHaveBeenCalledTimes(1); expect(g.close).toHaveBeenCalledTimes(1);
    await expect(greetingEnvelope('g', { fetchImpl: async () => { throw new Error('should not fetch'); }, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('decodes the greeting into an envelope on this device', async () => {
    const decode = async () => ({ getChannelData: () => new Float32Array(SR).fill(0.2), sampleRate: SR, duration: 1 });
    const e = await greetingEnvelope('g', { fetchImpl: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }), decode });
    expect(e.duration).toBe(1); expect(e.env[5]).toBeCloseTo(0.2, 3);
    await expect(greetingEnvelope('g', { fetchImpl: async () => ({ ok: false, status: 404 }) })).rejects.toThrow(/404/);
  });
});
