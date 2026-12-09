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

/** Rect R of the screenshot drawn at scale k (px per unit), clipped. */
export const Crop: React.FC<{ file: string; R: Rect; k: number; radius?: number; style?: React.CSSProperties }> = ({ file, R, k, radius = 0, style }) => (
  <div style={{ position: 'relative', width: R.w * k, height: R.h * k, overflow: 'hidden', borderRadius: radius, background: '#050505', ...style }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -R.x * k, top: -R.y * k, width: UW * k, height: UH * k, maxWidth: 'none' }} />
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
