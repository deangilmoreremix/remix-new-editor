import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STUDIO_ID = 'storyboard';
const ST = studioById(STUDIO_ID);
export const stepOf = (i: number) => ({ n: i + 1, label: ST.steps[i].label, file: ST.steps[i].file });
export const STUDIO_NAME = ST.name;

export const LIME = BRAND.lime;
export const BASE = '#030303'; // sampled from the screenshots' own page background
export const neon = (a = 0.5, blur = 34) => `0 0 0 2px ${LIME}, 0 0 ${blur}px ${LIME}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const outCubic = Easing.out(Easing.cubic);

/** A window (x,y,w) of the 1440x900 screenshot, drawn at `scale` CSS px per source px. h = w*2/3 unless given. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h?: number; scale: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ file, x, y, w, h, scale, style, children }) => (
  <div style={{ position: 'relative', width: w * scale, height: (h ?? (w * 2) / 3) * scale, overflow: 'hidden', ...style }}>
    <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: -x * scale, top: -y * scale, width: 1440 * scale, height: 900 * scale }} />
    {children}
  </div>
);

/** The whole screenshot as a 1920x1080 page: scale 1.2 (1728x1080), centred. */
export const Page: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: 96, top: 0, width: 1728, height: 1080, ...style }} />
);

/** Screenshot filling the frame (scale 1.36, same framing the mosaic ends on). */
export const FullPage: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: -19, top: -58, width: 1958, height: 1224, ...style }} />
);

/** Step label pill, slides/fades in at frame `from` (shot-local). */
export const Pill: React.FC<{ i: number; from?: number; top?: number; left?: number }> = ({ i, from = 4, top = 10, left = 60 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: outCubic });
  const s = stepOf(i);
  if (f < from) return null;
  return <div style={{ position: 'absolute', left, top, zIndex: 50, opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}><StepPill n={s.n} label={s.label} /></div>;
};

/** Plain "Result" pill (no number). */
export const ResultPill: React.FC<{ from?: number; top?: number; left?: number }> = ({ from = 0, top = 10, left = 60 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: outCubic });
  if (f < from) return null;
  return (
    <div style={{ position: 'absolute', left, top, zIndex: 50, opacity: p, transform: `translateY(${(1 - p) * -14}px)`, display: 'inline-flex', alignItems: 'center', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${LIME}`, boxShadow: `0 0 28px ${LIME}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>
  );
};

export const Stage: React.FC<{ children: React.ReactNode; bg?: string }> = ({ children, bg = BRAND.bg }) => (
  <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>{children}</AbsoluteFill>
);
