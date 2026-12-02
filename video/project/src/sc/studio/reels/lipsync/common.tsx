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
export const Pill: React.FC<{ i: number; from?: number; top?: number; left?: boolean }> = ({ i, from = 4, top = 22, left = false }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { ...cl, easing: outCubic });
  const s = stepOf(i);
  if (f < from) return null;
  return <div style={{ position: 'absolute', left: left ? 60 : 0, right: left ? undefined : 0, top, zIndex: 50, display: 'flex', justifyContent: 'center', opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}><StepPill n={s.n} label={s.label} /></div>;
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

// The toolbar's model chip (bottom-left of the input card) is never shown: page-level draws paint a flat card-colour patch over it.
// Rects are on the 1440x900 page: overview/portrait/prompt/resolution/history -> x118..279 y527..578; video-mode -> x118..290 y508..560.
const HOLES: Record<string, { x: number; y: number; w: number; h: number; c: string }> = {
  'overview': { x: 118, y: 527, w: 161, h: 51, c: '#111111' },
  'video-mode': { x: 118, y: 508, w: 172, h: 52, c: '#0a0a0a' },
  'portrait-image-mode': { x: 118, y: 527, w: 161, h: 51, c: '#0a0a0a' },
  'optional-prompt': { x: 118, y: 527, w: 161, h: 51, c: '#0a0a0a' },
  'resolution-picker': { x: 118, y: 527, w: 161, h: 51, c: '#0a0a0a' },
  'pending-job-recovery-and-history': { x: 118, y: 527, w: 161, h: 51, c: '#0a0a0a' },
};
/** Whole screenshot drawn at `scale` css px per source px, at an absolute (left, top), with the model-chip patch. */
export const GuideImgAt: React.FC<{ file: string; left: number; top: number; scale: number }> = ({ file, left, top, scale }) => {
  const H = HOLES[file];
  return (
    <>
      <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left, top, width: 1440 * scale, height: 900 * scale }} />
      {H && <div style={{ position: 'absolute', left: left + H.x * scale, top: top + H.y * scale, width: H.w * scale, height: H.h * scale, background: H.c }} />}
    </>
  );
};
