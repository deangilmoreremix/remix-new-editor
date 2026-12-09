import React from 'react';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STU = studioById('brand');
export const ID = 'brand';
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export { BRAND };
export const IMG_X = 240;
export const IMG_Y = 90;
export const stepLabel = (i: number) => STU.steps[i].label;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export type R4 = [number, number, number, number];

// Leftover-claim patches (CSS px in the 1440x900 frame), colour sampled from the same frame (#050505).
// photo-studio: the "Generation mode: Brand API" row (vendor-style chip) is covered.
const PATCH: Record<string, [number, number, number, number, string][]> = {
  'photo-studio': [[380, 500, 236, 42, '#050505']],
};

/** A guide screenshot at 1440x900 CSS px with the leftover-claim patches applied. */
export const Shot: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <div style={{ position: 'relative', width: 1440, height: 900, ...style }}>
    <GuideImg studio={ID} file={file} />
    {(PATCH[file] ?? []).map(([x, y, w, h, c], i) => <div key={i} style={{ position: 'absolute', left: x, top: y, width: w, height: h, background: c }} />)}
  </div>
);

/** Crop: source rect (x,y,w,h) in 1440x900 CSS px drawn at `scale` (keep <= ~1.9 incl. outer zoom). */
export const Crop: React.FC<{ file: string; r: R4; scale?: number; style?: React.CSSProperties; reveal?: number }> = ({ file, r, scale = 1, style, reveal = 1 }) => (
  <div style={{ position: 'relative', width: r[2] * scale, height: r[3] * scale, overflow: 'hidden', borderRadius: 10, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)', clipPath: reveal < 1 ? `inset(0 ${(1 - reveal) * 100}% 0 0)` : undefined, ...style }}>
    <Shot file={file} style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${-r[0] * scale}px,${-r[1] * scale}px) scale(${scale})` }} />
  </div>
);

/** The whole screenshot framed with the lime neon outline, drawn at (IMG_X, IMG_Y). */
export const Framed: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <div style={{ position: 'absolute', left: IMG_X, top: IMG_Y, width: 1440, height: 900, borderRadius: 20, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}55, 0 0 40px ${LIME}22, 0 30px 90px rgba(0,0,0,.6)`, ...style }}>
    <Shot file={file} />
  </div>
);

export const Pill: React.FC<{ step: number; f: number; a?: number; b?: number; c?: number; d?: number; left?: number; top?: number; center?: boolean }> = ({ step, f, a = 0, b = 8, c = 1e9, d = 1e9 + 1, left = IMG_X, top = 14, center }) => {
  const o = clamp01((f - a) / Math.max(1, b - a)) * (1 - clamp01((f - c) / Math.max(1, d - c)));
  return (
    <div style={{ position: 'absolute', ...(center ? { left: 0, right: 0, display: 'flex', justifyContent: 'center' } : { left }), top, opacity: o, transform: `translateY(${(1 - o) * 10}px)`, zIndex: 50 }}>
      <StepPill n={step + 1} label={stepLabel(step)} />
    </div>
  );
};

export const mulberry32 = (a: number) => () => {
  let t = (a += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
