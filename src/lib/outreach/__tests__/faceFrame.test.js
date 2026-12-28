import { describe, it, expect } from 'vitest';
import {
  faceBox, faceFocal, framingOffset, gazeOf, eyeContactSummary, sampleTimes, findFaces, analyseFaces, MIN_FACES,
} from '../faceFrame.js';
import { normalizeEdit, blankEdit, editProject, faceOffset } from '../editTools.js';

// A 478-point face with the points the checks read. `d` moves both irises sideways (0 = looking straight ahead),
// `turn` moves the nose toward one cheek (0 = facing the camera), `dy` moves the irises down.
function face({ d = 0, turn = 0, dy = 0, irises = true } = {}) {
  const pts = Array.from({ length: irises ? 478 : 468 }, () => ({ x: 0.5, y: 0.5 }));
  Object.assign(pts[33], { x: 0.40, y: 0.45 }); Object.assign(pts[133], { x: 0.47, y: 0.45 });
  Object.assign(pts[159], { x: 0.435, y: 0.43 }); Object.assign(pts[145], { x: 0.435, y: 0.47 });
  Object.assign(pts[263], { x: 0.60, y: 0.45 }); Object.assign(pts[362], { x: 0.53, y: 0.45 });
  Object.assign(pts[386], { x: 0.565, y: 0.43 }); Object.assign(pts[374], { x: 0.565, y: 0.47 });
  Object.assign(pts[1], { x: 0.5 + turn * 0.4, y: 0.55 });
  Object.assign(pts[234], { x: 0.30, y: 0.5 }); Object.assign(pts[454], { x: 0.70, y: 0.5 });
  if (irises) {
    Object.assign(pts[468], { x: 0.435 + d, y: 0.45 + dy });
    Object.assign(pts[473], { x: 0.565 + d, y: 0.45 + dy });
  }
  return pts;
}
const pt = (x, y) => [{ x: x - 0.05, y: y - 0.05 }, { x: x + 0.05, y: y + 0.05 }];

describe('face position', () => {
  it('finds the middle of a face', () => {
    const b = faceBox([{ x: 0.2, y: 0.1 }, { x: 0.4, y: 0.5 }]);
    expect(b.cx).toBeCloseTo(0.3); expect(b.cy).toBeCloseTo(0.3);
    expect(faceBox([])).toBeNull();
    expect(faceBox([{ x: NaN, y: 1 }])).toBeNull();
  });

  it('takes the median over frames, so one odd frame cannot drag it', () => {
    const frames = [pt(0.3, 0.4), pt(0.31, 0.41), pt(0.29, 0.39), pt(0.9, 0.9), pt(0.3, 0.4), null];
    const f = faceFocal(frames);
    expect(f.x).toBeCloseTo(0.3, 1); expect(f.y).toBeCloseTo(0.4, 1);
    expect(f.found).toBe(5); expect(f.total).toBe(6);
  });

  it('is null when the face was found too rarely to trust', () => {
    expect(faceFocal([])).toBeNull();
    expect(faceFocal([pt(0.5, 0.5), pt(0.5, 0.5), null, null, null, null, null, null])).toBeNull(); // 2 faces: under the minimum
    expect(faceFocal([pt(0.5, 0.5), pt(0.5, 0.5), pt(0.5, 0.5), null, null, null, null, null, null, null])).toBeNull(); // 3 of 10: under the share
    expect(faceFocal(new Array(MIN_FACES).fill(pt(0.5, 0.5)))).not.toBeNull();
  });
});

describe('framing offset', () => {
  const wide = 16 / 9;
  it('moves a face on the left toward the middle of a tall frame, by percent of the frame', () => {
    const o = framingOffset({ x: 0.25, y: 0.5 }, { srcAspect: wide, dstAspect: 9 / 16 });
    // The recording covers the 9:16 frame 3.16 frames wide: a face a quarter in sits 0.79 frames left of the middle.
    expect(o.x).toBeGreaterThan(0);
    expect(o.y).toBe(0);
  });

  it('never moves the picture past its edge (no empty bars)', () => {
    const o = framingOffset({ x: 0, y: 0.5 }, { srcAspect: wide, dstAspect: 1 });
    const cover = wide; // covers a square 1.78 frames wide, so at most 0.39 frames either way
    expect(Math.abs(o.x)).toBeLessThanOrEqual(((cover - 1) / 2) * 100 + 0.01);
    expect(framingOffset({ x: 1, y: 0.5 }, { srcAspect: wide, dstAspect: 1 }).x).toBeLessThan(0);
  });

  it('does nothing when the shape matches (nothing is cropped)', () => {
    expect(framingOffset({ x: 0.2, y: 0.2 }, { srcAspect: wide, dstAspect: wide })).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it('moves up and down when the recording is taller than the frame', () => {
    const o = framingOffset({ x: 0.5, y: 0.2 }, { srcAspect: 9 / 16, dstAspect: wide });
    expect(o.x).toBe(0); expect(o.y).toBeGreaterThan(0);
  });

  it('mirrors the face when the picture is flipped, and gives more room when zoomed', () => {
    const base = framingOffset({ x: 0.3, y: 0.5 }, { srcAspect: wide, dstAspect: 9 / 16 });
    const flipped = framingOffset({ x: 0.3, y: 0.5 }, { srcAspect: wide, dstAspect: 9 / 16, flipH: true });
    expect(flipped.x).toBeLessThan(0); expect(base.x).toBeGreaterThan(0);
    const sq = (z) => framingOffset({ x: 0.1, y: 0.5 }, { srcAspect: wide, dstAspect: 1, zoom: z }).x;
    expect(sq(2)).toBeGreaterThan(sq(1));
  });

  it('scales the whole picture up until it fills the frame, whichever side is longer', () => {
    expect(framingOffset({ x: 0.5, y: 0.5 }, { srcAspect: wide, dstAspect: 9 / 16 }).scale).toBeCloseTo(wide / (9 / 16), 2); // wide into tall
    expect(framingOffset({ x: 0.5, y: 0.5 }, { srcAspect: 9 / 16, dstAspect: wide }).scale).toBeCloseTo(wide / (9 / 16), 2); // tall into wide
    expect(framingOffset({ x: 0.5, y: 0.5 }, { srcAspect: wide, dstAspect: 1 }).scale).toBeCloseTo(wide, 2);
    expect(framingOffset({ x: 0.5, y: 0.5 }, { srcAspect: wide, dstAspect: 1, zoom: 1.5 }).scale).toBeCloseTo(wide * 1.5, 2);
  });

  it('returns zero for missing input', () => {
    expect(framingOffset(null, { srcAspect: 1, dstAspect: 1 })).toEqual({ x: 0, y: 0, scale: 1 });
    expect(framingOffset({ x: 0.2, y: 0.2 }, {})).toEqual({ x: 0, y: 0, scale: 1 });
    expect(framingOffset(null, { srcAspect: 1, dstAspect: 1, zoom: 2 }).scale).toBe(2); // the zoom is kept
  });
});

describe('looking toward the camera', () => {
  it('says looking when the irises are centred and the head faces the camera', () => {
    const g = gazeOf(face());
    expect(g.looking).toBe(true); expect(g.gaze).toBeCloseTo(0); expect(g.turn).toBeCloseTo(0);
  });
  it('says away when the eyes move to the side', () => {
    expect(gazeOf(face({ d: 0.03 })).looking).toBe(false);
    expect(gazeOf(face({ d: -0.03 })).looking).toBe(false);
  });
  it('says away when the head is turned', () => {
    expect(gazeOf(face({ turn: 0.4 })).looking).toBe(false);
  });
  it('says away when the eyes are cast down (reading from the screen)', () => {
    expect(gazeOf(face({ dy: 0.025 })).looking).toBe(false);
  });
  it('tolerates small movement', () => {
    expect(gazeOf(face({ d: 0.006, turn: 0.05 })).looking).toBe(true);
  });
  it('does not guess without irises or with broken points', () => {
    expect(gazeOf(face({ irises: false }))).toBeNull();
    expect(gazeOf(null)).toBeNull();
    const flat = face(); flat[133].x = flat[33].x; // a zero-width eye
    expect(gazeOf(flat)).toBeNull();
  });
});

const frames = (looks) => looks.map((l, i) => ({ t: i * 2, face: l === null ? null : face(l === 'away' ? { d: 0.04 } : {}) }));

describe('eye contact summary', () => {
  it('is good when the presenter mostly looks at the camera', () => {
    const s = eyeContactSummary(frames(['at', 'at', 'at', 'at', 'at', 'away', 'at', 'at']));
    expect(s.state).toBe('good'); expect(s.percent).toBe(88); expect(s.seen).toBe(8);
  });
  it('is could-be-better in the middle, and names when they looked away', () => {
    const s = eyeContactSummary(frames(['at', 'away', 'away', 'at', 'away', 'at']));
    expect(s.state).toBe('ok'); expect(s.percent).toBe(50);
    expect(s.away).toEqual([{ start: 2, end: 4 }, { start: 8, end: 8 }]);
    expect(s.notes.join(' ')).toContain('0:02–0:04');
  });
  it('is low when most frames look away', () => {
    expect(eyeContactSummary(frames(['away', 'away', 'away', 'away', 'at'])).state).toBe('low');
  });
  it('says it is not sure rather than guessing when the face is rarely clear', () => {
    const s = eyeContactSummary(frames(['at', 'at', null, null, null, null, null, null]));
    expect(s.state).toBe('unsure'); expect(s.percent).toBeNull();
    expect(s.notes[0]).toMatch(/not sure/i);
  });
  it('treats an older model without irises as not sure', () => {
    const s = eyeContactSummary([0, 1, 2, 3, 4].map((t) => ({ t, face: face({ irises: false }) })));
    expect(s.state).toBe('unsure');
  });
  it('always labels the answer as an estimate', () => {
    expect(eyeContactSummary(frames(['at', 'at', 'at', 'at'])).notes.join(' ')).toMatch(/estimate/i);
  });
});

describe('sampling', () => {
  it('spreads frames over the middle of the recording', () => {
    const t = sampleTimes(60, 12);
    expect(t).toHaveLength(12); expect(t[0]).toBeGreaterThan(0); expect(t.at(-1)).toBeLessThan(60);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
  });
  it('handles a very short or missing recording', () => {
    expect(sampleTimes(0)).toEqual([]); expect(sampleTimes(NaN)).toEqual([]);
    expect(sampleTimes(1, 12).length).toBeLessThanOrEqual(2);
    expect(sampleTimes(0.3, 12)).toHaveLength(1);
  });
});

describe('finding faces in frames', () => {
  const big = [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }];
  const small = [{ x: 0.0, y: 0.0 }, { x: 0.1, y: 0.1 }];

  it('takes the largest face in each frame', async () => {
    const out = await findFaces({ times: [1, 2], grab: async () => ({}), detect: async () => [small, big] });
    expect(out.map((f) => f.face)).toEqual([big, big]);
  });
  it('treats one unreadable frame as one missing frame, not a failed check', async () => {
    let n = 0;
    const out = await findFaces({ times: [1, 2, 3], grab: async () => { if (++n === 2) throw new Error('seek'); return {}; }, detect: async () => [big] });
    expect(out.map((f) => !!f.face)).toEqual([true, false, true]);
  });
  it('stops when asked', async () => {
    const c = new AbortController(); c.abort();
    await expect(findFaces({ times: [1], grab: async () => ({}), detect: async () => [], signal: c.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('analyses a recording end to end with a fake video and model, and closes the video', async () => {
    let closed = false; const seen = [];
    const grabber = () => ({ grab: async (t) => { seen.push(t); return {}; }, close: () => { closed = true; } });
    const out = await analyseFaces('blob:x', { duration: 30, count: 6, grabber, detect: async () => [face()] });
    expect(seen).toHaveLength(6); expect(closed).toBe(true);
    expect(out.eye.state).toBe('good'); expect(out.focal).not.toBeNull();
  });
  it('closes the video even when the model fails', async () => {
    let closed = false;
    const grabber = () => ({ grab: async () => ({}), close: () => { closed = true; } });
    const out = await analyseFaces('blob:x', { duration: 30, count: 3, grabber, detect: async () => { throw new Error('model'); } });
    expect(closed).toBe(true);
    expect(out.focal).toBeNull(); expect(out.eye.state).toBe('unsure'); // every frame failed: not sure, not a crash
  });
  it('says so when there is no length to check', async () => {
    await expect(analyseFaces('blob:x', { duration: 0, grabber: () => ({ size: async () => ({ duration: 0 }), close() {} }), detect: async () => [] })).rejects.toThrow(/no length/);
  });
});

describe('in the edit', () => {
  const main = { src: 'blob:main', duration: 20, width: 1920, height: 1080 };
  const edit = (look) => normalizeEdit({ ...blankEdit(), look: { ...blankEdit().look, ...look } });

  it('keeps a good face position and drops a broken one', () => {
    expect(edit({ faceFrame: true, focal: { x: 0.3, y: 0.4 } }).look).toMatchObject({ faceFrame: true, focal: { x: 0.3, y: 0.4 } });
    expect(edit({ faceFrame: true, focal: { x: 'a', y: 2 } }).look.focal).toBeNull();
    expect(edit({ faceFrame: true, focal: { x: 5, y: -3 } }).look.focal).toEqual({ x: 1, y: 0 });
    expect(edit({}).look).toMatchObject({ faceFrame: false, focal: null });
  });

  it('offsets the recording toward the face for a chosen shape', () => {
    const p = editProject({ main, edit: edit({ aspect: '9:16', faceFrame: true, focal: { x: 0.25, y: 0.5 } }) });
    const item = p.project.tracks[0].items[0];
    expect(item.transform.x).toBeGreaterThan(0); expect(item.transform.y).toBe(0);
    // Shown whole, scaled to fill the tall frame (16:9 into 9:16), then moved: no empty edge, and it still crops.
    expect(item.transform.fit).toBe('contain');
    expect(item.transform.scale).toBeCloseTo((16 / 9) / (9 / 16), 2);
  });

  it('adds nothing when it is off, the shape is the recording\'s own, or the picture is rotated', () => {
    const t = (look) => editProject({ main, edit: edit(look) }).project.tracks[0].items[0].transform;
    expect(t({ aspect: '9:16' })).toBeUndefined();
    expect(t({ aspect: 'auto', faceFrame: true, focal: { x: 0.2, y: 0.5 } })).toBeUndefined();
    expect(t({ aspect: '9:16', rotate: 90, faceFrame: true, focal: { x: 0.2, y: 0.5 } })?.x || 0).toBe(0);
    expect(faceOffset(edit({ aspect: '1:1', faceFrame: true, focal: null }).look, 1, 16 / 9)).toBeNull();
  });

  it('keeps the existing zoom and offsets together', () => {
    const item = editProject({ main, edit: edit({ aspect: '1:1', zoom: 1.5, faceFrame: true, focal: { x: 0.2, y: 0.5 } }) }).project.tracks[0].items[0];
    expect(item.transform.scale).toBeCloseTo((16 / 9) * 1.5, 2); expect(item.transform.x).toBeGreaterThan(0);
  });

  it('does not move an intro clip, which has its own faces', () => {
    const e = edit({ aspect: '9:16', faceFrame: true, focal: { x: 0.25, y: 0.5 } });
    e.before = { src: 'blob:intro', duration: 3 };
    const items = editProject({ main, edit: e }).project.tracks[0].items;
    expect(items[0].src).toBe('blob:intro'); expect(items[0].transform).toBeUndefined();
    expect(items[1].src).toBe('blob:main'); expect(items[1].transform.x).toBeGreaterThan(0);
  });
});
