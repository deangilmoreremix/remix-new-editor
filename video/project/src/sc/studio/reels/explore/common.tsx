import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STUDIO_ID = 'explore';
export const ST = studioById(STUDIO_ID);
export const stepOf = (i: number) => ({ n: i + 1, label: ST.steps[i].label, file: ST.steps[i].file });
export const LIME = BRAND.lime;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const outCubic = Easing.out(Easing.cubic);

/** Near-black patches (css px of the 1440x900 still) over the template-count captions the mask pass missed on browse-by-category. */
export const PATCHES: Record<string, [number, number, number, number][]> = {
  'prompt-library': [[996, 694, 410, 56]],
  'browse-by-category': [113, 443, 773, 1103].flatMap((x) => [638, 811, 884].map((y): [number, number, number, number] => [x - 4, y, 112, y === 884 ? 16 : 24])),
};

/** A masked guide screenshot at 1440x900 css px, with the extra count patches applied. */
export const Shot: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <div style={{ position: 'relative', width: 1440, height: 900, overflow: 'hidden', ...style }}>
    <GuideImg studio={STUDIO_ID} file={file} />
    {(PATCHES[file] ?? []).map(([x, y, w, h], i) => <div key={i} style={{ position: 'absolute', left: x, top: y, width: w, height: h, background: '#0b0b0b' }} />)}
  </div>
);

/** Window (x,y,w,h in css px) of a screenshot drawn at `s` screen px per css px. */
export const View: React.FC<{ file: string; x: number; y: number; w: number; h: number; s: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ file, x, y, w, h, s, style, children }) => (
  <div style={{ position: 'relative', width: w * s, height: h * s, overflow: 'hidden', ...style }}>
    <Shot file={file} style={{ position: 'absolute', left: -x * s, top: -y * s, transform: `scale(${s})`, transformOrigin: '0 0' }} />
    {children}
  </div>
);

export const Pill: React.FC<{ i: number; from?: number; left?: number; top?: number }> = ({ i, from = 4, left = 60, top = 36 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: outCubic });
  const s = stepOf(i);
  if (f < from) return null;
  return <div style={{ position: 'absolute', left, top, zIndex: 50, opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}><StepPill n={s.n} label={s.label} /></div>;
};

export const ResultPill: React.FC<{ from?: number }> = ({ from = 0 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: outCubic });
  return <div style={{ position: 'absolute', left: 60, top: 36, zIndex: 50, opacity: p, transform: `translateY(${(1 - p) * -14}px)`, display: 'inline-flex', alignItems: 'center', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${LIME}`, boxShadow: `0 0 28px ${LIME}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>;
};

export const Stage: React.FC<{ children: React.ReactNode; bg?: string }> = ({ children, bg = BRAND.bg }) => <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>{children}</AbsoluteFill>;
