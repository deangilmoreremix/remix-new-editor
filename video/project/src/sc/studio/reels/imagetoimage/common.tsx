import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'imagetoimage';
export const NAME = studioById(ID).name;
export const STEPS = studioById(ID).steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const stepLabel = (n: number) => STEPS[n - 1].label;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** All geometry below is in "unit" space = the 2000x1250 preview of the 2880x1800 screenshot (1 unit = 0.72 CSS px). */
export const UW = 2000, UH = 1250;
export type Rect = { x: number; y: number; w: number; h: number };

/** Patches over residue the masking pass missed (units of the 2000x1250 preview; fill sampled from the same frame). */
const CHIP = 'linear-gradient(#2c3018,#2c3018)';
const PATCHES: Record<string, (Rect & { fill: string; r?: number })[]> = {
  'start-editing': [{ x: 855, y: 747, w: 131, h: 36, fill: '#1c1f0e', r: 18 }],
  'example-transformations': [
    { x: 403, y: 566, w: 126, h: 37, fill: '#2c3018', r: 18 }, { x: 855, y: 566, w: 178, h: 37, fill: '#2c3018', r: 18 }, { x: 1305, y: 566, w: 187, h: 37, fill: '#2c3018', r: 18 },
    { x: 403, y: 749, w: 176, h: 37, fill: '#2c3018', r: 18 }, { x: 855, y: 749, w: 131, h: 37, fill: '#2c3018', r: 18 },
  ],
  'powerful-image-editing-cards': [{ x: 741, y: 700, w: 112, h: 30, fill: '#181818' }, { x: 741, y: 733, w: 250, h: 24, fill: '#181818' }],
  overview: [{ x: 764, y: 298, w: 87, h: 23, fill: 'linear-gradient(90deg,#2b2825,#262421)' }],
};
void CHIP;

/** Rect R of the screenshot drawn at scale k (px per unit), clipped. */
export const Crop: React.FC<{ file: string; R: Rect; k: number; radius?: number; style?: React.CSSProperties }> = ({ file, R, k, radius = 0, style }) => (
  <div style={{ position: 'relative', width: R.w * k, height: R.h * k, overflow: 'hidden', borderRadius: radius, background: '#050505', ...style }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -R.x * k, top: -R.y * k, width: UW * k, height: UH * k, maxWidth: 'none' }} />
    {(PATCHES[file] ?? []).map((q, i) => (
      <div key={i} style={{ position: 'absolute', left: (q.x - R.x) * k, top: (q.y - R.y) * k, width: q.w * k, height: q.h * k, background: q.fill, borderRadius: (q.r ?? 0) * k, boxShadow: q.fill.startsWith('linear') ? `0 0 ${6 * k}px ${3 * k}px #2a2724` : undefined }} />
    ))}
  </div>
);

/** Step pill pinned to the top centre of the 1920x1080 stage. */
export const TopPill: React.FC<{ n: number; label: string; op?: number; y?: number }> = ({ n, label, op = 1, y = 0 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: 22, display: 'flex', justifyContent: 'center', opacity: op, transform: `translateY(${y}px)`, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={label} style={{ transform: 'scale(0.82)', transformOrigin: 'center top' }} />
  </div>
);

/** Dim, blurred real screenshot used as a quiet backdrop. */
export const Backdrop: React.FC<{ file: string; op?: number }> = ({ file, op = 0.2 }) => (
  <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: BRAND.bg }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1200, maxWidth: 'none', opacity: op, filter: 'blur(7px) brightness(0.8)' }} />
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 70% 60% at 50% 50%, ${BRAND.lime}12, transparent 70%)` }} />
  </div>
);
