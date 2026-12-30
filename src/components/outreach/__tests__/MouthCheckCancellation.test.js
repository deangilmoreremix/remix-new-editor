// @vitest-environment jsdom
// VO-09 repair C: the greeting-vs-mouth check must never be stuck on "Checking..." when the recording, the greeting or the campaign changes
// while it runs; an outdated run is cancelled and forgotten, a new check can start at once, and an old result never replaces a newer one.
// The check stays advisory (nothing here blocks anything). Synthetic frames and audio only.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMouthSection } from '../MouthCheckSection.js';
import { speechEnvelope } from '../../../lib/outreach/mouthCheck.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const $ = (s) => document.querySelector(s);
const SR = 8000;
const audio = speechEnvelope(Float32Array.from({ length: 3 * SR }, (_, i) => (Math.floor((i / SR) * 8) % 2 === 0 ? 0.3 : 0.01)), SR);
const frames = (fn) => Array.from({ length: 30 }, (_, i) => { const t = (i + 0.5) / 10; return { t, mouth: fn(t) }; });
const still = frames(() => ({ jawOpen: 0.01, mouthClose: 0, mouthFunnel: 0, mouthPucker: 0 }));
const talking = frames((t) => ({ jawOpen: 0.02 + 0.16 * (Math.floor(t * 5.3) % 2 === 0 ? 1 : 0.1), mouthClose: 0, mouthFunnel: 0, mouthPucker: 0 }));
const store = { getItem: (k) => (k === 'outreach-vision-consent:face' ? '1' : null), setItem: () => {} };

/** A scan the test finishes by hand (and that honours the abort signal like the real one). */
function gate() {
  const runs = [];
  const scan = vi.fn((url, o) => new Promise((resolve, reject) => {
    const run = { url, signal: o.signal, resolve: (frames) => resolve({ frames, failed: 0 }) };
    o.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Stopped'), { name: 'AbortError' })));
    runs.push(run);
  }));
  return { scan, runs };
}

let state; let section; let g;
const redraw = () => document.body.replaceChildren(section.render());
function setup() {
  g = gate();
  state = { url: 'blob:rec-1', greeting: { url: 'g1.wav', seconds: 3 }, campaign: 'camp-1' };
  section = createMouthSection({
    el, button, getUrl: () => state.url, getGreeting: () => state.greeting, stamp: () => `${state.campaign}|${state.greeting?.url}|${state.greeting?.seconds}`,
    getVideoSeconds: () => 30, scan: g.scan, loadGreeting: async () => audio, ask: async () => true, rerender: redraw, storage: store,
  });
  redraw();
}
const start = async () => { $('[data-mouth-check-run]').click(); await vi.waitFor(() => expect(g.runs.length).toBeGreaterThan(0)); };
const startNth = async (n) => { $('[data-mouth-check-run]').click(); await vi.waitFor(() => expect(g.runs.length).toBe(n)); };
beforeEach(() => { document.body.replaceChildren(); });

describe('Greeting vs mouth: outdated runs', () => {
  it('RECORDING swapped mid-check: the run is cancelled, "Checking..." is gone, the button is enabled, and a new check can start', async () => {
    setup();
    await start();
    expect($('[data-mouth-check-run]').textContent).toBe('Checking\u2026');
    expect($('[data-mouth-check-run]').disabled).toBe(true);
    state.url = 'blob:rec-2'; redraw(); // the studio re-renders after the recording changed
    expect(g.runs[0].signal.aborted).toBe(true);
    expect($('[data-mouth-check-run]').textContent).toBe('Check greeting vs mouth');
    expect($('[data-mouth-check-run]').disabled).toBe(false);
    expect($('[data-mouth-cancel]')).toBeNull();
    expect(section.state()).toBeNull();
    // the old scan finishing late changes nothing and does not strand the section
    g.runs[0].resolve(talking); await new Promise((r) => setTimeout(r, 10));
    expect(section.state()).toBeNull();
    await startNth(2);
    g.runs[1].resolve(still);
    await vi.waitFor(() => expect(section.state()?.state).toBe('done'));
    expect(section.state().url).toBe('blob:rec-2');
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/Looks fine \(estimated\)/);
  });

  it('a run whose scan finishes AFTER the recording changed (no re-render in between) is dropped, not left "working" (the stuck state)', async () => {
    setup();
    await start();
    state.url = 'blob:rec-2'; // nothing re-renders
    g.runs[0].signal.addEventListener('abort', () => {}); // the scan ignores the abort and resolves anyway
    g.runs[0].resolve(talking);
    await vi.waitFor(() => expect(section.state()).toBeNull());
    expect($('[data-mouth-check-run]').disabled).toBe(false);
    expect($('[data-mouth-check-run]').textContent).toBe('Check greeting vs mouth');
  });

  it('GREETING changed mid-check: cancelled, cleared, and the next check measures the new greeting', async () => {
    setup();
    await start();
    state.greeting = { url: 'g2.wav', seconds: 2 }; redraw();
    expect(g.runs[0].signal.aborted).toBe(true);
    expect(section.state()).toBeNull();
    expect($('[data-mouth-check-run]').disabled).toBe(false);
    await startNth(2);
    g.runs[1].resolve(still);
    await vi.waitFor(() => expect(section.state()?.state).toBe('done'));
    expect(section.state().key).toContain('g2.wav');
  });

  it('CAMPAIGN changed mid-check (the stamp includes it): cancelled and cleared the same way', async () => {
    setup();
    await start();
    state.campaign = 'camp-2'; redraw();
    expect(g.runs[0].signal.aborted).toBe(true);
    expect($('[data-mouth-check-run]').disabled).toBe(false);
    expect(section.state()).toBeNull();
  });

  it('TWO OVERLAPPING runs: the old run can never overwrite the newer result, in either finishing order', async () => {
    setup();
    await start();
    state.url = 'blob:rec-2'; redraw(); // run 1 outdated
    await startNth(2); // run 2 started on the new recording
    // the old run completes AFTER the new one started: ignored
    g.runs[0].resolve(talking);
    await new Promise((r) => setTimeout(r, 10));
    expect(section.state()?.state).toBe('working');
    g.runs[1].resolve(still);
    await vi.waitFor(() => expect(section.state()?.state).toBe('done'));
    expect(section.state().url).toBe('blob:rec-2');
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/Looks fine \(estimated\)/);
    // and a late finish of the old run once the new result is shown is still ignored
    g.runs[0].resolve(talking);
    await new Promise((r) => setTimeout(r, 10));
    expect($('[data-outreach-mouth-check]').textContent).toMatch(/Looks fine \(estimated\)/);
    expect($('[data-outreach-mouth-check]').textContent).not.toMatch(/May look out of sync/);
  });

  it('clicking the button while an outdated run is still "working" starts a fresh run and aborts the old one', async () => {
    setup();
    await start();
    state.url = 'blob:rec-2'; // not re-rendered: the button looks disabled only after a render; call run() as the studio would on click
    section.run();
    await vi.waitFor(() => expect(g.runs).toHaveLength(2));
    expect(g.runs[0].signal.aborted).toBe(true);
    expect(g.runs[1].signal.aborted).toBe(false);
    g.runs[1].resolve(still);
    await vi.waitFor(() => expect(section.state()?.state).toBe('done'));
  });

  it('an unchanged run is NOT cancelled by a re-render, and Cancel still stops it (advisory: the customer is never blocked)', async () => {
    setup();
    await start();
    redraw();
    expect(g.runs[0].signal.aborted).toBe(false);
    expect(section.state().state).toBe('working');
    $('[data-mouth-cancel]').click();
    await vi.waitFor(() => expect(section.state()?.state).toBe('stopped'));
    expect($('[data-mouth-check-run]').disabled).toBe(false);
  });

  it('a finished result for an old recording is not shown for the new one', async () => {
    setup();
    await start();
    g.runs[0].resolve(talking);
    await vi.waitFor(() => expect(section.state()?.state).toBe('done'));
    state.url = 'blob:rec-2'; redraw();
    expect(section.state()).toBeNull();
    expect($('[data-outreach-mouth-check]').textContent).not.toMatch(/estimated\)/);
    expect($('[data-mouth-check-run]').disabled).toBe(false);
  });
});
