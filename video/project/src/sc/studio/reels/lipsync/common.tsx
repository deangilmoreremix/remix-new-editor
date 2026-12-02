import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STUDIO_ID = 'lipsync';
const ST = studioById(STUDIO_ID);
export const stepOf = (i: number) => ({ n: i + 1, label: ST.steps[i].label, file: ST.steps[i].file });
export const STUDIO_NAME = ST.name;
export const LIME = BRAND.lime;
export const BASE = '#030303'; // the screenshots' own page background
export const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const outCubic = Easing.out(Easing.cubic);
export const neon = (a = 0.5, blur = 34) => `0 0 0 2px ${LIME}, 0 0 ${blur}px ${LIME}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
export const hex = (a: number) => Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, '0');

/** A window (x,y,w,h) of the 1440x900 screenshot, drawn at `scale` CSS px per source px. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; scale: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ file, x, y, w, h, scale, style, children }) => (
  <div style={{ position: 'relative', width: w * scale, height: h * scale, overflow: 'hidden', ...style }}>
    <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: -x * scale, top: -y * scale, width: 1440 * scale, height: 900 * scale }} />
    {children}
  </div>
);

/** Step label pill, top centre (clear of the app logo / title in every layout), drops in at shot-local frame `from`. */
export const Pill: React.FC<{ i: number; from?: number; top?: number }> = ({ i, from = 4, top = 22 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { ...cl, easing: outCubic });
  const s = stepOf(i);
  if (f < from) return null;
  return <div style={{ position: 'absolute', left: 0, right: 0, top, zIndex: 50, display: 'flex', justifyContent: 'center', opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}><StepPill n={s.n} label={s.label} /></div>;
};

export const ResultPill: React.FC<{ from?: number; top?: number }> = ({ from = 0, top = 22 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { ...cl, easing: outCubic });
  if (f < from) return null;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top, zIndex: 50, display: 'flex', justifyContent: 'center', opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${LIME}`, boxShadow: `0 0 28px ${LIME}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>
    </div>
  );
};

export const Stage: React.FC<{ children: React.ReactNode; bg?: string }> = ({ children, bg = BRAND.bg }) => (
  <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>{children}</AbsoluteFill>
);

/** Whole screenshot drawn at `scale` css px per source px, at an absolute (left, top). */
export const GuideImgAt: React.FC<{ file: string; left: number; top: number; scale: number }> = ({ file, left, top, scale }) => (
  <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left, top, width: 1440 * scale, height: 900 * scale }} />
);
