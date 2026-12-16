/**
 * Free image editing — built-in colour looks, generated in code as 3D LUTs
 * (no third-party LUT files, nothing to download). Each look is a function of
 * one colour (r, g, b in 0..1) that returns a colour.
 */
import { lutFromFunction } from './lut.js';

const c01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
/** S-curve around 0.5; k = strength (0 = none, 1 = full smoothstep). */
const sCurve = (x, k) => c01(mix(x, smooth(c01(x)), k));
const sat = (r, g, b, s) => { const l = luma(r, g, b); return [l + (r - l) * s, l + (g - l) * s, l + (b - l) * s]; };

export const BUILTIN_LOOKS = {
  'Teal & orange': (r, g, b) => {
    const l = luma(r, g, b); const sh = 1 - smooth(c01(l * 1.6)); const hi = smooth(c01((l - 0.35) * 1.6));
    let o = [r + (-0.10) * sh + 0.12 * hi, g + 0.03 * sh + 0.03 * hi, b + 0.10 * sh - 0.12 * hi];
    o = sat(o[0], o[1], o[2], 1.12);
    return [sCurve(o[0], 0.35), sCurve(o[1], 0.35), sCurve(o[2], 0.35)];
  },
  'Bleach bypass': (r, g, b) => {
    const l = luma(r, g, b); const d = sCurve(l, 0.9);
    const k = 0.55; // how much of the silver (black & white) layer is laid over the colour
    return [mix(r, r < 0.5 ? 2 * r * d : 1 - 2 * (1 - r) * (1 - d), k), mix(g, g < 0.5 ? 2 * g * d : 1 - 2 * (1 - g) * (1 - d), k), mix(b, b < 0.5 ? 2 * b * d : 1 - 2 * (1 - b) * (1 - d), k)].map((x, i) => { const base = sat(r, g, b, 0.6)[i]; return c01(mix(x, base, 0.35)); });
  },
  'Warm film': (r, g, b) => {
    let o = [mix(0.04, 0.97, r), mix(0.035, 0.95, g), mix(0.03, 0.9, b)];
    const l = luma(r, g, b);
    o = [o[0] + 0.05 * smooth(l), o[1] + 0.015 * smooth(l), o[2] - 0.06 * smooth(l)];
    o = sat(o[0], o[1], o[2], 0.92);
    return [sCurve(o[0], 0.2), sCurve(o[1], 0.2), sCurve(o[2], 0.2)];
  },
  'Cool matte': (r, g, b) => {
    let o = [mix(0.07, 0.93, r), mix(0.08, 0.94, g), mix(0.11, 0.98, b)];
    o = [o[0] - 0.02, o[1] + 0.005, o[2] + 0.03];
    o = sat(o[0], o[1], o[2], 0.85);
    return o.map(c01);
  },
  'Faded black': (r, g, b) => {
    const lift = 0.11;
    const o = sat(r, g, b, 0.88);
    return [mix(lift, 1, o[0]), mix(lift, 1, o[1]), mix(lift, 1, o[2])].map(c01);
  },
  'High-contrast B&W': (r, g, b) => {
    const l = c01(luma(r, g, b)); const v = c01(sCurve(sCurve(l, 0.9), 0.5));
    return [v, v, v];
  },
  'Cross-process': (r, g, b) => [
    c01(sCurve(r, 0.9) * 1.04 + 0.02),
    c01(mix(g, sCurve(g, 0.5), 0.7) + 0.02),
    c01(mix(0.12, 0.85, b) * 0.9 + 0.1 * (1 - b) * (1 - b) + 0.03),
  ],
  Sepia: (r, g, b) => [
    c01(0.393 * r + 0.769 * g + 0.189 * b),
    c01(0.349 * r + 0.686 * g + 0.168 * b),
    c01(0.272 * r + 0.534 * g + 0.131 * b),
  ],
};

export const LOOK_NAMES = Object.keys(BUILTIN_LOOKS);
const cache = new Map();

/** The 3D LUT for a built-in look (17 points per side, cached). */
export function getBuiltinLut(name, size = 17) {
  const key = `${name}:${size}`;
  if (!cache.has(key)) {
    const fn = BUILTIN_LOOKS[name];
    if (!fn) return null;
    cache.set(key, lutFromFunction(fn, size, name));
  }
  return cache.get(key);
}
