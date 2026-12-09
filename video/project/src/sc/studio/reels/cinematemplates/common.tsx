import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STUDIO_ID = 'cinematemplates';
const ST = studioById(STUDIO_ID);
export const stepOf = (i: number) => ({ n: i + 1, label: ST.steps[i].label, file: ST.steps[i].file });
export const STUDIO_NAME = ST.name;
export const LIME = BRAND.lime;
export const BASE = '#030303';
export const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const outCubic = Easing.out(Easing.cubic);
export const inOutCubic = Easing.inOut(Easing.cubic);
export const seg = (t: number, a: number, b: number, e: (x: number) => number = (x) => x) => e(Math.min(1, Math.max(0, (t - a) / (b - a))));
export const lerp = (t: number, a: number, b: number) => a + (b - a) * t;
export type Rect = { x: number; y: number; w: number; h: number };

// Near-black patches over screenshot text the masking pass may have missed (css px of the 1440x900 page).
const PATCH: Record<string, (Rect & { c: string })[]> = {
  'overview': [{ x: 186, y: 318, w: 92, h: 24, c: '#010101' }],
  'template-browser': [{ x: 186, y: 318, w: 92, h: 24, c: '#010101' }],
};

/** Whole page at k css px per source px, top-left at (left, top). */
export const Page: React.FC<{ file: string; k: number; left: number; top: number }> = ({ file, k, left, top }) => (
  <>
    <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left, top, width: 1440 * k, height: 900 * k }} />
    {(PATCH[file] ?? []).map((p, i) => <div key={i} style={{ position: 'absolute', left: left + p.x * k, top: top + p.y * k, width: p.w * k, height: p.h * k, background: p.c }} />)}
  </>
);

/** A window of the page, drawn at k css px per source px. */
export const Crop: React.FC<{ file: string; r: Rect; k: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ file, r, k, style, children }) => (
  <div style={{ position: 'relative', width: r.w * k, height: r.h * k, overflow: 'hidden', ...style }}>
    <Page file={file} k={k} left={-r.x * k} top={-r.y * k} />
    {children}
  </div>
);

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

export const Stage: React.FC<{ children: React.ReactNode; bg?: string }> = ({ children, bg = BRAND.bg }) => <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>{children}</AbsoluteFill>;
