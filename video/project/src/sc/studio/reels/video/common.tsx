import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'video';
export const STEPS = studioById(ST).steps;
export const RESULTS = studioById(ST).results;
export const NAME = studioById(ST).name;

/** Step pill (step n is 1-based, label from STUDIOS), fades in at frame `at`. */
export const ChapterPill: React.FC<{ n: number; at?: number; left?: number; top?: number }> = ({ n, at = 6, left = 56, top = 48 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};

export const ResultPill: React.FC<{ at?: number; right?: boolean }> = ({ at = 6, right }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', ...(right ? { right: 56 } : { left: 56 }), top: 48, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>
  );
};

/** Region (x,y,w,h in the 1440x900 CSS space of the screenshot) re-composited at scale k (texture is 2x, so k <= ~1.9 stays sharp). */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 14, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, ...style }}>
    <GuideImg studio={ST} file={file} style={{ position: 'absolute', left: -x * k, top: -y * k, width: 1440 * k, height: 900 * k }} />
  </div>
);

export const LIME_EDGE = `0 0 0 2px ${BRAND.lime}, 0 0 26px ${BRAND.lime}88`;
