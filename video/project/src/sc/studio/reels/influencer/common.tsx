import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'influencer';
export const STU = studioById(ID);
export const STEPS = STU.steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const stepLabel = (n: number) => STEPS[n - 1].label;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Screenshots are 2880x1800; all rects below are in a 2000x1250 "display" space (x1.44 = texture px). */
export const S0 = 0.864; // display px -> 1728x1080 page px (screenshot at 1.2x CSS)
export const OX = 96;
export type R = [number, number, number, number]; // x0,y0,x1,y1 in display px

/** A real crop of a screenshot, drawn at `s` output px per display px (s <= ~1.3 keeps it sharp). */
export const Cr: React.FC<{ file: string; r: R; s: number; radius?: number; style?: React.CSSProperties }> = ({ file, r, s, radius = 0, style }) => (
  <div style={{ position: 'relative', width: (r[2] - r[0]) * s, height: (r[3] - r[1]) * s, overflow: 'hidden', borderRadius: radius, flex: 'none', ...style }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -r[0] * s, top: -r[1] * s, width: 2000 * s, height: 1250 * s, maxWidth: 'none' }} />
  </div>
);

/** The whole screenshot at 1.2x (1728x1080). */
export const Full: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <GuideImg studio={ID} file={file} style={{ width: 1728, height: 1080, ...style }} />
);

export const Pill: React.FC<{ n: number; label: string; op?: number; y?: number; left?: number | string; center?: boolean }> = ({ n, label, op = 1, y = 0, left = 0, center = true }) => (
  <div style={{ position: 'absolute', left: center ? 0 : left, right: center ? 0 : undefined, top: 8, display: 'flex', justifyContent: center ? 'center' : 'flex-start', opacity: op, transform: `translateY(${y}px)`, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={label} style={{ transform: 'scale(0.78)', transformOrigin: center ? 'center top' : 'left top' }} />
  </div>
);
