import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'watermark';
export const NAME = studioById(ID).name;
export const STEPS = studioById(ID).steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const stepLabel = (n: number) => STEPS[n - 1].label;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Geometry is in "unit" space = the 2000x1250 preview of the 2880x1800 screenshot (1 unit = 0.72 CSS px). */
export const UW = 2000, UH = 1250;
export type Rect = { x: number; y: number; w: number; h: number };

/** Patches over residue the masking pass missed (units; fills sampled from the same frame). */
const PATCHES: Record<string, (Rect & { fill: string; r?: number })[]> = {
  // 'Remove Watermarks Free' button label (outline stays, like the masked sister shots)
  overview: [{ x: 925, y: 449, w: 246, h: 35, fill: '#060508', r: 16 }],
  // card 03 description 'watermark-free' line
  'how-it-works-steps': [{ x: 1306, y: 752, w: 395, h: 26, fill: '#181818' }],
  // card 03 description line + 'Get Started Free' label
  'ai-video-watermark-remover-card': [{ x: 1306, y: 515, w: 395, h: 26, fill: '#101010' }, { x: 980, y: 1139, w: 135, h: 24, fill: '#0b0c07', r: 10 }],
  // bottom card row of the studio page shows open-source text below y=1224
  'removing-a-watermark-in-video-studio': [{ x: 130, y: 1224, w: 1840, h: 26, fill: '#030303' }],
};

/** Rect R of the screenshot drawn at scale k (px per unit), clipped, patches applied. */
export const Crop: React.FC<{ file: string; R: Rect; k: number; radius?: number; style?: React.CSSProperties }> = ({ file, R, k, radius = 0, style }) => (
  <div style={{ position: 'relative', width: R.w * k, height: R.h * k, overflow: 'hidden', borderRadius: radius, background: '#050505', ...style }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -R.x * k, top: -R.y * k, width: UW * k, height: UH * k, maxWidth: 'none' }} />
    {(PATCHES[file] ?? []).map((q, i) => (
      <div key={i} style={{ position: 'absolute', left: (q.x - R.x) * k, top: (q.y - R.y) * k, width: q.w * k, height: q.h * k, background: q.fill, borderRadius: (q.r ?? 0) * k }} />
    ))}
  </div>
);

export const Pill: React.FC<{ n: number; opacity?: number }> = ({ n, opacity = 1 }) => (
  <div style={{ position: 'absolute', top: 34, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity }}>
    <StepPill n={n} label={stepLabel(n)} />
  </div>
);
