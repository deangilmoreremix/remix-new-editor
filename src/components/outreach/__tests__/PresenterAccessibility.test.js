// @vitest-environment jsdom
// Automated accessibility checks (axe-core, a dev-only test tool) on the presenter cards and the recorder's presenter help.
// jsdom has no layout or colours, so contrast and layout rules are not checked here; labels, roles, names and structure are.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import axe from 'axe-core';
import { createPresenterCheck } from '../PresenterCheck.js';
import { renderEditorTools } from '../EditorTools.js';
import { blankEdit, normalizeEdit } from '../../../lib/outreach/editTools.js';
import { hand } from '../../../lib/outreach/__tests__/_visionFixtures.js';

vi.mock('../../../lib/recorder/composeBoth.jsx', () => ({ composeBoth: vi.fn() }));
vi.mock('../../../lib/recorder/convert.js', () => ({ trimTake: vi.fn() }));
vi.mock('../../../lib/recorder/levelStream.js', () => ({ levelSources: vi.fn() }));
const { RecorderModal } = await import('../../modals/RecorderModal.jsx');

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const RULES = { rules: { 'color-contrast': { enabled: false }, 'region': { enabled: false }, 'landmark-one-main': { enabled: false }, 'page-has-heading-one': { enabled: false } } };

async function audit(node) {
  document.body.innerHTML = '<main></main>';
  document.querySelector('main').appendChild(node);
  const { violations } = await axe.run(document.body, RULES);
  return violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')})`);
}

const consent = { 'outreach-vision-consent:face': '1', 'outreach-vision-consent:gesture': '1', 'outreach-vision-consent:pose': '1' };
const pointing = { index: true, middle: false, ring: false, pinky: false };
const frames = Array.from({ length: 12 }, (_, i) => ({ t: i * 0.5, faces: [], poses: [], hands: i < 6 ? [hand({ x: 0.5, y: 0.7, fingers: pointing })] : i < 8 ? [hand({ x: 0.5, y: 1.0, fingers: pointing })] : [] }));
const result = {
  frames, failed: 1, width: 1280, height: 720, duration: 6, step: 0.5,
  face: { state: 'ok', total: 12, seen: 12, presence: 0.96, smile: { percent: 40, average: 0.3 }, blinks: { count: 3, reliable: true, perMinute: 18 }, notes: ['Move toward the middle.'], best: [{ t: 2.5, score: 90 }] },
  hands: { state: 'ok', notes: [], timeline: [], points: [] }, pose: { state: 'ok', notes: ['Good.'] },
  track: Array.from({ length: 12 }, (_, i) => [i * 0.5, 0.3 + i * 0.03, 0.4, 0.3, 0.2, 0.2, 0.2, 0.3]),
};

beforeEach(() => { localStorage.clear(); });

describe('accessibility (axe-core)', () => {
  it('the check itself finds a real problem (so a clean result means something)', async () => {
    const bad = el('div'); bad.innerHTML = '<button type="button"></button><img src="x.png"><select></select>';
    const found = await audit(bad);
    expect(found.some((f) => f.startsWith('button-name'))).toBe(true);
    expect(found.some((f) => f.startsWith('image-alt'))).toBe(true);
    expect(found.some((f) => f.startsWith('select-name'))).toBe(true);
  });

  it('the presenter check card, before a run', async () => {
    const pc = createPresenterCheck({ el, button, getUrl: () => 'blob:a', getDuration: () => 6, scan: async () => result, ask: async () => true, rerender() {}, storage: { getItem: () => null, setItem() {} } });
    expect(await audit(pc.render())).toEqual([]);
  });

  it('the presenter check card, with every section', async () => {
    const store = { getItem: (k) => consent[k] ?? null, setItem() {} };
    let card; const pc = createPresenterCheck({ el, button, getUrl: () => 'blob:a', getDuration: () => 6, scan: async () => result, ask: async () => true, rerender: () => { card = pc.render(); }, storage: store });
    await pc.run();
    expect(card.querySelector('[data-presenter-hands-bar]')).toBeTruthy();
    expect(await audit(card)).toEqual([]);
  });

  it('the presenter check card, while working', async () => {
    const store = { getItem: (k) => consent[k] ?? null, setItem() {} };
    let card; let release; const pc = createPresenterCheck({ el, button, getUrl: () => 'blob:a', getDuration: () => 6, scan: () => new Promise((r) => { release = r; }), ask: async () => true, rerender: () => { card = pc.render(); }, storage: store });
    const running = pc.run(); await Promise.resolve(); await Promise.resolve();
    expect(await audit(card)).toEqual([]);
    release(result); await running;
  });

  it('the Look tool with the follow row', async () => {
    let edit = normalizeEdit(blankEdit());
    edit.look = { ...edit.look, aspect: '9:16', follow: true, track: result.track };
    edit = normalizeEdit(edit);
    const o = { tab: 'look', setTab() {}, get edit() { return edit; }, update(fn) { fn(edit); edit = normalizeEdit(edit); }, now: () => 0, seconds: 10, lines: [], chapters: [], setChapters() {}, actions: { frameFace() {} }, cutPanel: el('div') };
    expect(await audit(renderEditorTools(o))).toEqual([]);
  });

  it('the recorder presenter help settings, off and on', async () => {
    const m = new RecorderModal({ countdown: 0 });
    m.recordingType = 'camera';
    const off = document.createElement('div'); off.innerHTML = m.renderSettingsPanel();
    expect(await audit(off)).toEqual([]);
    m.coachOn = true; m.gesture = { ...m.gesture, on: true }; m.assistNote = 'Not switched on: the model was not downloaded.';
    const on = document.createElement('div'); on.innerHTML = m.renderSettingsPanel();
    expect(on.querySelectorAll('[data-gesture-map]').length).toBe(7);
    expect(await audit(on)).toEqual([]);
  });

  it('the recorder live strip with a hint and the hold bar', async () => {
    const m = new RecorderModal({ countdown: 0 });
    m.recordingType = 'camera'; m.coachOn = true; m.gesture = { ...m.gesture, on: true };
    m.hints = [{ id: 'gone', text: 'Your face is out of the picture.' }]; m.gestureProgress = { gesture: 'Closed_Fist', action: 'stop', fraction: 0.4 };
    const wrap = document.createElement('div'); wrap.innerHTML = m.renderLiveStrip();
    expect(await audit(wrap)).toEqual([]);
  });
});
