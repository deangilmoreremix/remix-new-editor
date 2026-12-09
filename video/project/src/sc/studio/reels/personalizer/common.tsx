import React from 'react';
import { Easing, interpolate } from 'remotion';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'personalizer';
export const STEPS = studioById(ID).steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const stepLabel = (n: number) => STEPS[n - 1].label;
export const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const o3 = Easing.out(Easing.cubic);
export const LIME = '#d9ff00';
export const neon = (a = 0.5, r = 40) => `0 0 0 3px ${LIME}, 0 0 ${r}px ${LIME}${Math.round(a * 255).toString(16).padStart(2, '0')}`;

/** Rects / crops are in a 2000x1250 "display" space (x1.44 = texture px). */
export type R = [number, number, number, number];

/** A real crop of a screenshot at s output px per display px. No patches were needed: every step still was checked clean. */
export const Cr: React.FC<{ file: string; r?: R; s: number; radius?: number; style?: React.CSSProperties }> = ({ file, r = [0, 0, 2000, 1250], s, radius = 0, style }) => (
  <div style={{ position: 'relative', width: (r[2] - r[0]) * s, height: (r[3] - r[1]) * s, overflow: 'hidden', borderRadius: radius, flex: 'none', ...style }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -r[0] * s, top: -r[1] * s, width: 2000 * s, height: 1250 * s, maxWidth: 'none' }} />
  </div>
);

export const Pill: React.FC<{ n: number; f: number; left?: number; top?: number }> = ({ n, f, left = 60, top = 22 }) => {
  const o = interpolate(f, [0, 10], [0, 1], { ...cl, easing: o3 });
  return <div style={{ position: 'absolute', left, top: top + (1 - o) * -14, opacity: o, zIndex: 5 }}><StepPill n={n} label={stepLabel(n)} /></div>;
};
