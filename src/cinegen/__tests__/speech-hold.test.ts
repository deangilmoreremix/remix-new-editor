import { describe, it, expect } from 'vitest';
import { planHold, loopClips, freezeClip, retargetTransitionsToHeldEnd, lastLoopPictureId, applyRippleToTimeline, shiftClipCaptions } from '../lib/occ/speech-hold';
import { planRipple } from '../../lib/editor/agent/speechRipple.js';
import type { Clip, Timeline } from '../types/timeline';

const clip = (o: Partial<Clip> = {}): Clip => ({ id: 'a', assetId: 'x', trackId: 't', name: 'v', startTime: 2, duration: 4, trimStart: 0, trimEnd: 0, speed: 1, opacity: 1, volume: 1, flipH: false, flipV: false, keyframes: [], ...o });
let n = 0; const id = () => `n${++n}`;

describe('speech hold', () => {
  it('freeze: one piece right after the scene, frame just before its visible end', () => {
    const p = planHold(clip({ trimEnd: 1 }), 2.5, 'freeze')!;
    expect(p.pieces).toEqual([{ startTime: 5, length: 2.5 }]);
    expect(p.freezeSourceSec).toBeCloseTo(2.95, 5);
    const f = freezeClip(clip(), p, 'img', id);
    expect(f.assetId).toBe('img'); expect(f.startTime).toBe(5); expect(f.duration).toBe(2.5); expect(f.trimStart).toBe(0);
  });
  it('loop: plays again from the first visible frame, as many times as needed', () => {
    const p = planHold(clip({ trimStart: 1 }), 7, 'loop')!;
    expect(p.pieces.map((x) => [x.startTime, x.length])).toEqual([[5, 3], [8, 3], [11, 1]]);
    const out = loopClips(clip({ trimStart: 1 }), p, id);
    expect(out).toHaveLength(3);
    expect(out.map((c) => c.trimStart)).toEqual([1, 1, 1]);
    expect(out[2].trimEnd).toBeCloseTo(2, 5);
    expect(new Set(out.map((c) => c.id)).size).toBe(3);
  });
  it('loop copies a linked sound clip with its own ids', () => {
    const v = clip({ linkedClipIds: ['s'] }); const s = clip({ id: 's', trackId: 'a1', linkedClipIds: ['a'] });
    const out = loopClips(v, planHold(v, 2, 'loop')!, id, [s]);
    expect(out).toHaveLength(2);
    expect(out[0].linkedClipIds).toEqual([out[1].id]);
  });
  it('nothing to hold gives null', () => {
    expect(planHold(clip(), 0, 'freeze')).toBeNull();
  });
});

describe('what follows a held or extended scene stays in step', () => {
  // scene A 0-3 s, B 3-5 s (dissolve A->B overlapping 0.5 s: B starts at 2.5), a narration clip with caption words at 6 s, an overlay 4-5 s, a marker at 3 s
  const A = clip({ id: 'A', startTime: 0, duration: 3 });
  const B = clip({ id: 'B', startTime: 2.5, duration: 2.5 });
  const words = [{ id: 'w0', text: 'Hi', start: 6000, end: 6300 }, { id: 'w1', text: 'there', start: 6400, end: 6900 }];
  const N = clip({ id: 'N', trackId: 'a1', startTime: 6, duration: 2, captions: { enabled: true, words } as unknown as Clip['captions'] });
  const tl = { id: 't', name: 't', tracks: [], clips: [A, B, N], duration: 8, transitions: [{ id: 'x', type: 'dissolve', duration: 0.5, clipAId: 'A', clipBId: 'B' }], markers: [{ id: 'm', time: 3, color: '#fff', label: 'Scene 2' }, { id: 'm0', time: 0, color: '#fff', label: 'Scene 1' }] } as unknown as Timeline;
  const plan = planRipple({ fps: 30, scenes: [{ id: 'A', startSec: 0, endSec: 3 }], sceneId: 'A', extendSec: 2, items: [
    { id: 'B', kind: 'clip', startSec: 2.5, endSec: 5 }, { id: 'N', kind: 'clip', startSec: 6, endSec: 8 },
    { id: 'ov-after', kind: 'overlay', startSec: 4, endSec: 5 }, { id: 'ov-with-scene', kind: 'overlay', startSec: 0.5, endSec: 3 }, { id: 'ov-before', kind: 'overlay', startSec: 0, endSec: 1 },
  ] });
  it('overlays after the scene move by exactly the extension, one that ends with the scene ends with its new end, an earlier one is untouched', () => {
    const byId = new Map(plan.updates.map((u) => [u.id, u]));
    expect(byId.get('ov-after')).toMatchObject({ startSec: 6, endSec: 7 });
    expect(byId.get('ov-with-scene')).toMatchObject({ startSec: 0.5, endSec: 5 });
    expect(byId.has('ov-before')).toBe(false);
    expect(plan.extendSec).toBeCloseTo(2, 5);
  });
  it('a later narration clip, its caption words and the scene markers all move by the extension; the scene grows (not held)', () => {
    const out = applyRippleToTimeline(tl, A, plan.updates, plan.extendSec, false);
    expect(out.clips.find((c) => c.id === 'A')!.duration).toBeCloseTo(5, 5);
    expect(out.clips.find((c) => c.id === 'B')!.startTime).toBeCloseTo(4.5, 5);
    const n = out.clips.find((c) => c.id === 'N')!;
    expect(n.startTime).toBeCloseTo(8, 5);
    expect((n.captions as unknown as { words: typeof words }).words.map((w) => [w.start, w.end])).toEqual([[8000, 8300], [8400, 8900]]);
    expect(out.markers.map((m) => m.time)).toEqual([5, 0]);
    // the dissolve overlap (A ends where B starts + 0.5 s) is unchanged
    const a = out.clips.find((c) => c.id === 'A')!; const b = out.clips.find((c) => c.id === 'B')!;
    expect(a.startTime + a.duration - b.startTime).toBeCloseTo(0.5, 5);
  });
  it('held scene: the dissolve is re-targeted to the last held piece so it still overlaps the next clip by the same amount', () => {
    const held = true;
    const out = applyRippleToTimeline(tl, A, plan.updates, plan.extendSec, held);
    const hp = planHold(A, plan.extendSec, 'freeze')!;
    const f = freezeClip(A, hp, 'img', () => 'F');
    const trans = retargetTransitionsToHeldEnd(out.transitions, 'A', f.id);
    expect(trans[0].clipAId).toBe('F');
    const b = out.clips.find((c) => c.id === 'B')!;
    expect(f.startTime + f.duration - b.startTime).toBeCloseTo(0.5, 5); // same overlap as before the line was added
    // not re-targeted: a transition that does not start at the scene, a fade in
    expect(retargetTransitionsToHeldEnd([{ id: 'y', type: 'dissolve', duration: 1, clipAId: 'B', clipBId: 'N' }, { id: 'z', type: 'fadeFromBlack', duration: 1, clipAId: 'A' }], 'A', 'F').map((t) => t.clipAId)).toEqual(['B', 'A']);
  });
  it('loop: the transition goes to the last copy of the picture clip', () => {
    const v = clip({ id: 'A', linkedClipIds: ['S'] }); const s = clip({ id: 'S', trackId: 'a1', linkedClipIds: ['A'] });
    let k = 0; const copies = loopClips(v, planHold(v, 6, 'loop')!, () => `c${++k}`, [s]);
    expect(lastLoopPictureId(copies, planHold(v, 6, 'loop')!, 1)).toBe(copies[2].id);
    expect(copies[2].startTime).toBeCloseTo(10, 5);
  });
  it('captions of a clip that is not moved are untouched, and a zero shift changes nothing', () => {
    expect(shiftClipCaptions(N, 0)).toBe(N);
    expect(shiftClipCaptions(A, 3)).toBe(A);
  });
});
