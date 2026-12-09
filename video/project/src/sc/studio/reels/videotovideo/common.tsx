import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'videotovideo';
export const STEPS = studioById(ID).steps;
export const RESULTS = studioById(ID).results;
export const NAME = studioById(ID).name;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };
export const LIME_EDGE = `0 0 0 2px ${BRAND.lime}, 0 0 34px ${BRAND.lime}88, 0 24px 70px rgba(0,0,0,0.6)`;

export type Rect = { x: number; y: number; w: number; h: number };
// Near-black patches (CSS px of the 1440x900 screenshot) over text the masking pass could miss.
const PATCHES: Record<string, { r: Rect; c: string }[]> = {
  overview: [{ r: { x: 628, y: 424, w: 124, h: 46 }, c: '#0e0e0e' }], // "Get Started Free" button
  'video-to-video-in-video-studio': [{ r: { x: 1330, y: 762, w: 90, h: 26 }, c: '#050505' }], // example count
};

/** A rectangle of a masked screenshot (1440x900 CSS space) drawn at k, with the claim patches applied. */
export const Crop: React.FC<{ file: string; rect: Rect; k?: number; radius?: number; style?: React.CSSProperties }> = ({ file, rect, k = 1, radius = 0, style }) => (
  <div style={{ position: 'relative', width: rect.w * k, height: rect.h * k, overflow: 'hidden', borderRadius: radius, background: BRAND.bg, ...style }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -rect.x * k, top: -rect.y * k, width: 1440 * k, height: 900 * k, maxWidth: 'none' }} />
    {(PATCHES[file] ?? []).map((p, i) => (
      <div key={i} style={{ position: 'absolute', left: (p.r.x - rect.x) * k, top: (p.r.y - rect.y) * k, width: p.r.w * k, height: p.r.h * k, background: p.c }} />
    ))}
  </div>
);

/** Dimmed, blurred full screenshot used as the chapter backdrop. */
export const Backdrop: React.FC<{ file: string; b?: number }> = ({ file, b = 0.2 }) => (
  <div style={{ position: 'absolute', left: -5, top: -60, filter: `brightness(${b}) blur(8px)` }}>
    <Crop file={file} rect={{ x: 0, y: 0, w: 1440, h: 900 }} k={1.34} />
  </div>
);

export const Pill: React.FC<{ n: number; op?: number }> = ({ n, op = 1 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: 26, display: 'flex', justifyContent: 'center', opacity: op, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={STEPS[n - 1].label} />
  </div>
);
