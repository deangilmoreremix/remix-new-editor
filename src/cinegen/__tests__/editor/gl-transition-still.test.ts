import { describe, it, expect } from 'vitest';
import { buildGlTransitionLayers } from '@cinegen/lib/editor/gl-transition-export';

// A dissolve out of a scene that was frozen ("Hold the last frame") leaves from a still picture (a PNG of the last frame). The transition layer used to
// give every side to the VIDEO decoder, which refuses a PNG (UnsupportedInputFormatError) and failed the whole export.
const clip = (id: string, type: string, inputPath: string, startTime: number, duration: number) => ({ id, type, inputPath, startTime, duration, trimStart: 0, speed: 1 });
const tr = [{ type: 'dissolve' as const, duration: 0.5, glType: 'cross-dissolve', clipAId: 'held', clipBId: 'next' }];

describe('GL transition sides that are stills', () => {
  it('marks a still side as an image so it is drawn, not decoded as video', () => {
    const clips = [clip('held', 'image', 'blob:frame.png', 3, 5), clip('next', 'video', 'blob:b.mp4', 7.5, 5)];
    const [L] = buildGlTransitionLayers(tr, clips as never, 30);
    expect(L.out.kind).toBe('image');
    expect(L.inn.kind).toBeUndefined();
    expect(L.from).toBe(Math.round(7.5 * 30));
    expect(L.durationInFrames).toBe(Math.round(0.5 * 30));
  });
  it('leaves video sides unmarked and survives structured clone', () => {
    const clips = [clip('held', 'video', 'blob:a.mp4', 3, 5), clip('next', 'video', 'blob:b.mp4', 7.5, 5)];
    const layers = buildGlTransitionLayers(tr, clips as never, 30);
    expect(layers[0].out.kind).toBeUndefined();
    expect(structuredClone(layers)).toEqual(layers);
  });
});
