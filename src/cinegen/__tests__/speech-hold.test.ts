import { describe, it, expect } from 'vitest';
import { planHold, loopClips, freezeClip } from '../lib/occ/speech-hold';
import type { Clip } from '../types/timeline';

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
