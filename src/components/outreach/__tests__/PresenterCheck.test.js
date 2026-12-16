// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPresenterCheck, summaryLines, arrowGlyph, limitsFor } from '../PresenterCheck.js';
import { renderEditorTools } from '../EditorTools.js';
import { blankEdit, normalizeEdit } from '../../../lib/outreach/editTools.js';
import { coverPlacement, thumbSettings } from '../../../lib/outreach/thumbnail.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const $ = (s) => document.querySelector(s);

import { hand } from '../../../lib/outreach/__tests__/_visionFixtures.js';
const frames = Array.from({ length: 12 }, (_, i) => ({ t: i * 0.5, faces: [], hands: [], poses: [] }));
const result = (extra = {}) => ({
  frames, failed: 0, width: 1280, height: 720, duration: 6, step: 0.5,
  face: { state: 'ok', total: 12, seen: 12, presence: 0.96, smile: { percent: 40, average: 0.3 }, blinks: { count: 3, reliable: true, perMinute: 18 }, notes: ['Move toward the middle.', 'An estimate from 12 of 12 frames.'], best: [{ t: 2.5, score: 90 }, { t: 4, score: 80 }] },
  hands: { state: 'ok', total: 12, seen: 0, share: 0, notes: ['No hands were seen. That is fine if you do not use them; if you do, keep them inside the picture.'], timeline: [], points: [] },
  pose: { state: 'ok', notes: ['Your shoulders are level and you sit near the middle. Good.'] },
  track: Array.from({ length: 12 }, (_, i) => [i * 0.5, 0.3 + i * 0.03, 0.4, 0.3, 0.2, 0.2, 0.2, 0.3]),
  ...extra,
});

function make({ url = 'blob:a', scanResult = result(), consent = true, stored = {} } = {}) {
  const state = { url };
  const store = { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; } };
  const actions = { follow: vi.fn(), thumbAt: vi.fn(), arrowAt: vi.fn() };
  const scan = vi.fn(async (u, o) => { o.onProgress?.({ done: 3, total: 12 }); return scanResult; });
  const ask = vi.fn(async () => consent);
  let card;
  const rerender = () => { card = pc.render(); document.body.replaceChildren(card); };
  const pc = createPresenterCheck({ el, button, getUrl: () => state.url, getDuration: () => 6, scan, ask, rerender, actions, storage: store });
  rerender();
  return { pc, state, scan, ask, actions, stored };
}

describe('Presenter check card', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('asks before the first download, remembers a yes, and shows every section', async () => {
    const { pc, ask, scan, stored } = make();
    expect($('[data-presenter-run]').textContent).toMatch(/Check my framing/);
    await pc.run();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0].details.join(' ')).toMatch(/about \d+ MB/); expect(ask.mock.calls[0][0].details.join(' ')).toMatch(/could not be verified/);
    expect(Object.keys(stored).sort()).toEqual(['outreach-vision-consent:face', 'outreach-vision-consent:gesture', 'outreach-vision-consent:pose']);
    expect(scan).toHaveBeenCalledTimes(1);
    const text = document.body.textContent;
    expect(text).toMatch(/96%/); expect(text).toMatch(/18 blinks a minute/); expect(text).toMatch(/Smile-like expression in 40%/);
    expect(text).toMatch(/Posture/); expect(text).toMatch(/Best thumbnail moments/);
    await pc.run(); // already consented: no second question
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('a "not now" downloads nothing and scans nothing', async () => {
    const { pc, scan, stored } = make({ consent: false });
    await pc.run();
    expect(scan).not.toHaveBeenCalled(); expect(stored).toEqual({});
    expect($('[data-presenter-run]').disabled).toBe(false);
  });

  it('ignores an answer for a recording that has since changed', async () => {
    const { pc, state } = make({ stored: { 'outreach-vision-consent:face': '1', 'outreach-vision-consent:gesture': '1', 'outreach-vision-consent:pose': '1' } });
    const done = pc.run();
    state.url = 'blob:b';
    await done;
    expect(document.body.textContent).not.toMatch(/96%/);
  });

  it('a failed scan shows the reason and can be run again', async () => {
    const stored = { 'outreach-vision-consent:face': '1', 'outreach-vision-consent:gesture': '1', 'outreach-vision-consent:pose': '1' };
    const { pc } = make({ stored });
    const bad = createPresenterCheck({ el, button, getUrl: () => 'blob:a', getDuration: () => 6, scan: async () => { throw new Error('The model could not load.'); }, ask: async () => true, rerender: () => { document.body.replaceChildren(bad.render()); }, actions: {}, storage: { getItem: (k) => stored[k] ?? null, setItem() {} } });
    await bad.run();
    expect(document.body.textContent).toMatch(/The model could not load/);
    expect($('[data-presenter-run]').textContent).toMatch(/Check my framing/);
    expect(pc).toBeTruthy();
  });

  it('thumbnail buttons and follow pass the right things to the studio', async () => {
    const stored = { 'outreach-vision-consent:face': '1', 'outreach-vision-consent:gesture': '1', 'outreach-vision-consent:pose': '1' };
    const { pc, actions } = make({ stored });
    await pc.run();
    $('[data-presenter-thumb="2.5"]').click();
    expect(actions.thumbAt).toHaveBeenCalledWith(2.5);
    $('[data-presenter-opt="hands"]').checked = true; $('[data-presenter-opt="hands"]').dispatchEvent(new Event('change'));
    $('[data-presenter-follow-go]').click();
    expect(actions.follow).toHaveBeenCalledTimes(1);
    const arg = actions.follow.mock.calls[0][0];
    expect(arg.hands).toBe(true); expect(arg.autoZoom).toBe(false); expect(arg.track.length).toBe(12);
  });

  it('says so when there is nothing to follow', async () => {
    const stored = { 'outreach-vision-consent:face': '1', 'outreach-vision-consent:gesture': '1', 'outreach-vision-consent:pose': '1' };
    const { pc } = make({ stored, scanResult: result({ track: [] }) });
    await pc.run();
    expect($('[data-presenter-follow-go]')).toBeNull();
    expect(document.body.textContent).toMatch(/not clear in enough of the recording to follow/);
  });

  it('draws the hands bar, the pointing arrows and the strictness choice', async () => {
    const stored = { 'outreach-vision-consent:face': '1', 'outreach-vision-consent:gesture': '1', 'outreach-vision-consent:pose': '1' };
    const pointing = { index: true, middle: false, ring: false, pinky: false };
    const handFrames = Array.from({ length: 12 }, (_, i) => ({ t: i * 0.5, faces: [], poses: [], hands: i < 6 ? [hand({ x: 0.5, y: 0.7, fingers: pointing })] : i < 8 ? [hand({ x: 0.5, y: 1.0, fingers: pointing })] : [] }));
    const r = result({ frames: handFrames, hands: { state: 'ok', total: 12, notes: [], timeline: [], points: [] } });
    const { pc, actions } = make({ stored, scanResult: r });
    await pc.run();
    expect(document.querySelectorAll('[data-presenter-hands-bar] > div').length).toBe(3);
    $('[data-presenter-arrow]').click();
    expect(actions.arrowAt.mock.calls[0][0].angle).toBe(-90); expect(document.body.textContent).toMatch(/You pointed ↑ around 0:00/);
    expect(document.querySelectorAll('[data-presenter-sensitivity]').length).toBe(3);
  });
});

describe('Presenter wording and helpers', () => {
  it('turns pointing angles into arrows', () => {
    expect(arrowGlyph(0)).toBe('→'); expect(arrowGlyph(90)).toBe('↓'); expect(arrowGlyph(180)).toBe('←'); expect(arrowGlyph(-90)).toBe('↑'); expect(arrowGlyph(NaN)).toBe('↓');
  });
  it('strict tightens and relaxed loosens the movement limits', () => {
    expect(limitsFor('strict').excessive).toBeLessThan(limitsFor('normal').excessive);
    expect(limitsFor('relaxed').excessive).toBeGreaterThan(limitsFor('normal').excessive);
    expect(limitsFor('nonsense')).toEqual(limitsFor('normal'));
  });
  it('says the face was unclear instead of inventing numbers', () => {
    const s = summaryLines({ face: { state: 'unsure', notes: ['Not sure: your face was not clear.'] } });
    expect(s.face).toEqual([{ tone: 'mute', text: 'Not sure: your face was not clear.' }]);
    expect(summaryLines(null)).toBeNull();
  });
});

describe('Face-centred thumbnail crop', () => {
  it('centres the crop on the face and never leaves a gap at the edges', () => {
    const mid = coverPlacement(1280, 720, 0, 0, 480, 270);
    expect(mid.x).toBeCloseTo(0, 5); // same shape: nothing to crop
    const tall = coverPlacement(1280, 720, 0, 0, 200, 400);
    const centred = coverPlacement(1280, 720, 0, 0, 200, 400, false, null);
    const left = coverPlacement(1280, 720, 0, 0, 200, 400, false, { x: 0.05, y: 0.5 });
    const right = coverPlacement(1280, 720, 0, 0, 200, 400, false, { x: 0.9, y: 0.5 });
    expect(left.x).toBeGreaterThan(centred.x); expect(right.x).toBeLessThan(centred.x);
    for (const p of [tall, centred, left, right]) { expect(p.x).toBeLessThanOrEqual(1e-9); expect(p.x + p.w).toBeGreaterThanOrEqual(200 - 1e-9); }
    expect(left.x).toBeCloseTo(0, 5); // a face at the far left stops at the edge
  });
  it('keeps the face in the picture it is centred on', () => {
    const p = coverPlacement(1280, 720, 0, 0, 200, 400, false, { x: 0.5, y: 0.5 });
    expect(p.x + 0.5 * p.w).toBeCloseTo(100, 3);
  });
  it('stores only a valid focal point', () => {
    expect(thumbSettings({ focal: { x: 2, y: -1 } }).focal).toEqual({ x: 1, y: 0 });
    expect(thumbSettings({ focal: { x: 'a', y: 0.5 } }).focal).toBeNull();
    expect(thumbSettings({}).focal).toBeNull();
  });
});

describe('Look tool: following', () => {
  it('shows the follow state and stops it', () => {
    let edit = normalizeEdit(blankEdit());
    edit.look = { ...edit.look, aspect: '9:16', follow: true, track: Array.from({ length: 6 }, (_, i) => [i, 0.5, 0.4, 0.3, 0.3, 0.2, 0.2, 0.3]), followHands: true };
    edit = normalizeEdit(edit);
    const o = { tab: 'look', setTab: vi.fn(), get edit() { return edit; }, update: (fn) => { fn(edit); edit = normalizeEdit(edit); }, now: () => 0, seconds: 10, lines: [], chapters: [], setChapters: vi.fn(), actions: { frameFace: vi.fn() }, cutPanel: document.createElement('div') };
    document.body.replaceChildren(renderEditorTools(o));
    expect($('[data-look-follow-row]').textContent).toMatch(/Following you and your hands/);
    $('[data-look-follow-off]').click();
    expect(edit.look.follow).toBe(false); expect(edit.look.track).toBeNull();
  });
});
