import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'brandna';
export const STEPS = studioById(ID).steps;
export const NAME = studioById(ID).name;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const LIME = BRAND.lime;
export const BASE = BRAND.bg;
export const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };

// Masking leftovers: the "Past campaigns" card shows "4 CONCEPTS . 2 ASSETS . date" (counts). It is covered by a near-black patch (#050505, the
// card's own fill sampled from the same frame) in these files at these CSS rects (1440x900 space).
const PATCH: Record<string, { x: number; y: number; w: number; h: number }> = {
  'past-campaigns': { x: 398, y: 801, w: 210, h: 22 },
  colors: { x: 398, y: 801, w: 210, h: 22 },
  'detected-fonts': { x: 398, y: 801, w: 210, h: 22 },
  'tone-of-voice-brand-personality-and-key-messages': { x: 398, y: 889, w: 210, h: 11 },
};

/** The screenshot (1440x900 CSS) at k px per CSS px, with the counts line patched out. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1.2, style }) => {
  const p = PATCH[file];
  return (
    <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, overflow: 'hidden', ...style }}>
      <GuideImg studio={ID} file={file} style={{ width: 1440 * k, height: 900 * k, position: 'absolute', left: 0, top: 0, maxWidth: 'none' }} />
      {p ? <div style={{ position: 'absolute', left: p.x * k, top: p.y * k, width: p.w * k, height: p.h * k, background: '#050505' }} /> : null}
    </div>
  );
};

/** Region (x,y,w,h in CSS px) of a screenshot drawn at scale k. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h: hh, k, r = 0, style }) => (
  <div style={{ position: 'relative', width: w * k, height: hh * k, overflow: 'hidden', borderRadius: r, background: BASE, ...style }}>
    <div style={{ position: 'absolute', left: -x * k, top: -y * k }}><Shot file={file} k={k} /></div>
  </div>
);

export const Pill: React.FC<{ n: number; from?: number; f: number }> = ({ n, from = 4, f }) => {
  const o = Math.min(1, Math.max(0, (f - from) / 8));
  return (
    <div style={{ position: 'absolute', left: 64, top: 52, opacity: o, transform: `translateY(${(1 - o) * -14}px)` }}>
      <StepPill n={n} label={STEPS[n - 1].label} />
    </div>
  );
};
