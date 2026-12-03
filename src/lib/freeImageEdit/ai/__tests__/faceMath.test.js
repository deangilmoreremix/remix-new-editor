import { describe, it, expect } from 'vitest';
import { buildFaceMasks, gateSkinByColour, faceWindow, shiftLandmarks, validLandmarks } from '../faceMath.js';
import { syntheticPortrait, syntheticLandmarks, W, H, CX, CY } from './syntheticFace.js';

const at = (m, x, y) => m[y * W + x];

describe('faceMath: landmark -> masks', () => {
  const lm = syntheticLandmarks();
  const m = buildFaceMasks(lm, W, H);
  it('validates landmark sets', () => { expect(validLandmarks(lm)).toBe(true); expect(validLandmarks(lm.slice(0, 10))).toBe(false); expect(() => buildFaceMasks([], W, H)).toThrow(); });
  it('the oval covers the face and not the corners', () => {
    expect(at(m.oval, CX, CY)).toBeGreaterThan(0.99); expect(at(m.oval, 5, 5)).toBe(0); expect(m.faceWidth).toBeGreaterThan(200);
  });
  it('skin = oval minus eyes, brows, lips, nostrils; forehead and cheek stay', () => {
    expect(at(m.skin, CX, CY - 110)).toBeGreaterThan(0.95); // forehead
    expect(at(m.skin, CX - 70, CY + 30)).toBeGreaterThan(0.95); // cheek
    expect(at(m.skin, CX + 50, CY - 40)).toBeLessThan(0.05); // eye
    expect(at(m.skin, CX - 50, CY - 40)).toBeLessThan(0.05);
    expect(at(m.skin, CX + 50, CY - 71)).toBeLessThan(0.1); // brow
    expect(at(m.skin, CX, CY + 85)).toBeLessThan(0.05); // lips
    expect(at(m.skin, CX - 22, CY + 45)).toBeLessThan(0.3); // nostril
    expect(at(m.skin, 5, 5)).toBe(0);
  });
  it('eye, lip ring, mouth-inner, cheek and iris masks sit where they should', () => {
    expect(at(m.eyes, CX + 50, CY - 40)).toBeGreaterThan(0.9); expect(at(m.eyes, CX, CY - 40)).toBe(0);
    expect(at(m.mouthInner, CX, CY + 85)).toBeGreaterThan(0.9); expect(at(m.mouthInner, CX, CY + 105)).toBe(0);
    expect(at(m.lipRing, CX, CY + 85)).toBeLessThan(0.1); expect(at(m.lipRing, CX, CY + 99)).toBeGreaterThan(0.5);
    expect(at(m.cheeks, CX - 70, CY + 30)).toBeGreaterThan(0.9); expect(at(m.cheeks, CX, CY - 100)).toBe(0);
    expect(m.irises).toHaveLength(2); expect(m.irises[0].r).toBeCloseTo(8, 0);
  });
  it('colour gating drops hair-coloured pixels from the skin mask', () => {
    const { img } = syntheticPortrait({ noise: 0 });
    // paint a "beard" patch on the chin
    for (let y = CY + 110; y < CY + 130; y += 1) for (let x = CX - 30; x < CX + 30; x += 1) { const i = (y * W + x) * 4; img.data[i] = 50; img.data[i + 1] = 38; img.data[i + 2] = 30; }
    const gated = gateSkinByColour(img, m.skin);
    expect(at(gated, CX, CY + 120)).toBeLessThan(0.1); expect(at(gated, CX - 70, CY + 30)).toBeGreaterThan(0.9);
  });
  it('faceWindow pads and clips; shiftLandmarks moves the origin', () => {
    const w = faceWindow(lm, W, H, 0.25); expect(w.x).toBeGreaterThanOrEqual(0); expect(w.x + w.width).toBeLessThanOrEqual(W); expect(w.width).toBeGreaterThan(220);
    expect(shiftLandmarks([{ x: 10, y: 20 }], 4, 5)[0]).toEqual({ x: 6, y: 15 });
  });
});
