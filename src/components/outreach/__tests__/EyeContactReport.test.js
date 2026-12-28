// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createEyeCheck } from '../EyeContactReport.js';
import { GAZE_KEYS } from '../../../lib/outreach/gazeCoach.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// SYNTHETIC landmarks (not real faces), same construction as gazeCoach.test.js.
function pts({ g = 0, dn = 0 } = {}) {
  const p = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const eye = (a, b, up, down, iris, x0, x1) => {
    Object.assign(p[a], { x: x0, y: 0.45 }); Object.assign(p[b], { x: x1, y: 0.45 });
    const cx = (x0 + x1) / 2;
    Object.assign(p[up], { x: cx, y: 0.43 }); Object.assign(p[down], { x: cx, y: 0.47 });
    Object.assign(p[iris], { x: Math.min(x0, x1) + (0.5 + g) * Math.abs(x1 - x0), y: 0.43 + (0.5 + dn) * 0.04 });
  };
  eye(33, 133, 159, 145, 468, 0.40, 0.47); eye(263, 362, 386, 374, 473, 0.60, 0.53);
  Object.assign(p[1], { x: 0.5, y: 0.55 }); Object.assign(p[234], { x: 0.30, y: 0.5 }); Object.assign(p[454], { x: 0.70, y: 0.5 });
  return p;
}
const open = { eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 };
const shut = { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 };
// 30 s at 4 frames a second: 0-12 looking (with a 0.25 s blink), 12-17 looking away, 17-27 looking, 27-30 reading line by line.
const frames = Array.from({ length: 120 }, (_, i) => {
  const t = i / 4;
  let face;
  if (t < 12) face = { pts: pts(), blend: Math.abs(t - 6) < 0.01 ? shut : open };
  else if (t < 17) face = { pts: pts({ g: 0.4 }), blend: open };
  else if (t < 27) face = { pts: pts(), blend: open };
  else face = { pts: pts({ dn: 0.5, g: 0.1 * Math.sign(Math.sin(t * 4)) }), blend: open };
  return { t, faces: [face] };
});

function make({ url = 'blob:a', consent = true, stored = {}, seek = vi.fn(() => true) } = {}) {
  const state = { url };
  const store = { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = String(v); }, removeItem: (k) => { delete stored[k]; } };
  const scan = vi.fn(async (u, o) => { o.onProgress?.({ message: 'Checking your video… 3 of 120 frames' }); return { frames, failed: 0, step: 0.25 }; });
  const ask = vi.fn(async () => consent);
  const rerender = () => document.body.replaceChildren(ec.render());
  const ec = createEyeCheck({ el, button, getUrl: () => state.url, getDuration: () => 30, scan, ask, rerender, seek, storage: store });
  rerender();
  return { ec, state, scan, ask, stored, seek, store };
}

describe('Eye contact report card (VO-08)', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('says what it does, that it does not change the video, and is disabled without a recording', () => {
    const { state, ec } = make({ url: '' });
    expect($('[data-eye-check-run]').disabled).toBe(true);
    state.url = 'blob:a'; document.body.replaceChildren(ec.render());
    expect($('[data-outreach-eye-check]').textContent).toMatch(/does not change your video/);
    expect($('[data-outreach-eye-check]').textContent).toMatch(/Nothing is uploaded/);
  });

  it('asks before downloading the face model, then reports estimated percentages, a score, a timeline and ranges', async () => {
    const { ec, ask, scan } = make();
    await ec.run();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(scan.mock.calls[0][1].kinds).toEqual(['face']);
    const text = $('[data-outreach-eye-check]').textContent;
    expect(text).toMatch(/\d+% toward the camera \(estimated\)/);
    expect(text).toMatch(/Consistency \d+\/100/); expect(text).toMatch(/All figures are estimated/);
    expect($('[data-eye-stats]').textContent).toMatch(/Away \d+%/); expect($('[data-eye-stats]').textContent).toMatch(/Downward \d+%/);
    expect($$('[data-eye-seg]').length).toBeGreaterThan(2);
    const ranges = $$('[data-eye-range]');
    expect(ranges.length).toBeGreaterThanOrEqual(1);
    expect(ranges[0].textContent).toMatch(/Looking away 0:12/);
    // the 0.25 s blink at 6 s is not a range of its own and is not away
    expect(ranges.every((r) => Number(r.getAttribute('data-eye-range')) >= 11)).toBe(true);
    expect(text).toMatch(/Score: 100 minus/);
  });

  it('a range jumps the preview to that moment (a half second early), and says so when it cannot', async () => {
    const { ec, seek } = make();
    await ec.run();
    $$('[data-eye-range]')[0].click();
    expect(seek).toHaveBeenCalledWith(11.5);
    $$('[data-eye-seg]')[1].click();
    expect(seek).toHaveBeenCalledTimes(2);
    const m = make({ seek: vi.fn(() => false) });
    await m.ec.run();
    $$('[data-eye-range]')[0].click();
    expect($('[data-outreach-eye-check]').textContent).toMatch(/could not jump/);
  });

  it('a "not now" downloads nothing and says so; an unreadable video says why', async () => {
    const a = make({ consent: false });
    await a.ec.run();
    expect(a.scan).not.toHaveBeenCalled();
    expect($('[data-outreach-eye-check]').textContent).toMatch(/face model was not downloaded/);
    const b = make();
    b.scan.mockRejectedValueOnce(new Error('This recording could not be read for the face check.'));
    await b.ec.run();
    expect($('[data-outreach-eye-check]').textContent).toMatch(/could not be read/);
  });

  it('offers the teleprompter fix for the next take, and saves it into the recorder\'s own setting', async () => {
    const stored = { 'recorder-teleprompter': JSON.stringify({ script: 'Hello', position: 'bottom', fontSize: 28 }) };
    const { ec } = make({ stored });
    await ec.run();
    const ids = $$('[data-eye-advice]').map((b) => b.getAttribute('data-eye-advice'));
    expect(ids).toContain('position-top');
    $('[data-eye-advice="position-top"]').click();
    expect(JSON.parse(stored['recorder-teleprompter']).position).toBe('top');
    expect($('[data-outreach-eye-check]').textContent).toMatch(/next time you record/);
  });

  it('changing the sensitivity re-reads the saved frames without scanning again, and is remembered', async () => {
    const { ec, scan, stored } = make();
    await ec.run();
    const before = ec.state().report.percent.looking;
    const sel = $('[data-eye-sensitivity]'); sel.value = 'strict'; sel.dispatchEvent(new Event('change'));
    expect(stored[GAZE_KEYS.sensitivity]).toBe('strict');
    expect(scan).toHaveBeenCalledTimes(1);
    expect(ec.state().report.sensitivity).toBe('strict');
    expect(ec.state().report.percent.looking).toBeLessThanOrEqual(before);
  });

  it('a calibration saved in the recorder is used and said so', async () => {
    const cal = { v: 1, offset: { gaze: 0, turn: 0, down: 0 }, spread: { gaze: 0, turn: 0, down: 0 }, widen: { gaze: 1, turn: 1, down: 1 }, n: 20, at: 1 };
    const { ec } = make({ stored: { [GAZE_KEYS.calibration]: JSON.stringify(cal) } });
    await ec.run();
    expect(ec.state().report.calibrated).toBe(true);
    expect($('[data-outreach-eye-check]').textContent).toMatch(/Using your calibration/);
  });

  it('is honest when the face was not clear: "Not sure", with the coverage, and no score', async () => {
    const { ec, scan } = make();
    scan.mockResolvedValueOnce({ frames: frames.map((f, i) => ({ ...f, faces: i < 10 ? f.faces : [] })), failed: 0, step: 0.25 });
    await ec.run();
    const text = $('[data-outreach-eye-check]').textContent;
    expect(text).toMatch(/Not sure/); expect(text).toMatch(/clear in \d+% of the video/); expect(text).not.toMatch(/Consistency/);
  });

  it('a result belongs to the recording it was measured on', async () => {
    const { ec, state } = make();
    await ec.run();
    state.url = 'blob:other'; document.body.replaceChildren(ec.render());
    expect($('[data-eye-ranges]')).toBeNull();
  });
});
