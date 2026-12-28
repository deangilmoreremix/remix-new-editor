// Stand-ins for the shared vision loader and the frame grabber, for the VO-09 scans (synthetic: no model, no video).
import { vi } from 'vitest';

/** A 478-point face (the full mesh the scans require) with the given blendshape scores. */
export const meshFace = (blend = {}, x = 0.5) => ({ pts: Array.from({ length: 478 }, (_, i) => ({ x: x + (i % 7) * 0.01, y: 0.4 + (i % 5) * 0.01, z: 0 })), blend });

/**
 * `read(i, kind)` gives the faces ([] / [face]) the i-th frame reads. Counts: hold / release / prepare / run.
 * `prepareError` makes the model fail to load.
 */
export function fakeVision({ read = () => [], prepareError = null } = {}) {
  const release = vi.fn(); let i = 0;
  return {
    release,
    hold: vi.fn(() => release),
    prepare: vi.fn(async () => { if (prepareError) throw prepareError; }),
    run: vi.fn(async (kind) => ({ faces: read(i++, kind) || [] })),
  };
}

/** `at(t)` is called on each grab; return null for an unreadable frame. */
export function fakeGrabber({ at = async () => ({ w: 1 }), seconds = 10 } = {}) {
  const close = vi.fn(); const seen = [];
  const grabber = vi.fn(() => ({ grab: async (t) => { seen.push(t); return at(t); }, size: async () => ({ width: 640, height: 360, duration: seconds }), close }));
  return { grabber, close, seen };
}
