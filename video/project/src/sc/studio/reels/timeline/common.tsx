import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'timeline';
export const STEPS = studioById(ST).steps;
export const RESULTS = studioById(ST).results;
export const NAME = studioById(ST).name;
export const F = (i: number) => STEPS[i].file;

/** Standard placement of a full guide screenshot on the 1920x1080 stage (css px of the 1440x900 shot x K). */
export const K = 0.96, SX = 269, SY = 170;
export const sx = (x: number) => SX + x * K;
export const sy = (y: number) => SY + y * K;

/** No leftover claims were found in the timeline stills (checked all 8), so no patch is applied. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1, style }) => (
  <GuideImg studio={ST} file={file} style={{ width: 1440 * k, height: 900 * k, ...style }} />
);

/** Region (x,y,w,h in the 1440x900 css space) re-composited at scale k. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 0, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, ...style }}>
    <Shot file={file} k={k} style={{ position: 'absolute', left: -x * k, top: -y * k }} />
  </div>
);

export const Grid: React.FC<{ o?: number }> = ({ o = 0.5 }) => (
  <div style={{ position: 'absolute', inset: 0, opacity: o, background: 'repeating-linear-gradient(0deg,transparent 0 95px,rgba(255,255,255,.03) 95px 96px),repeating-linear-gradient(90deg,transparent 0 95px,rgba(255,255,255,.03) 95px 96px)' }} />
);

export const ChapterPill: React.FC<{ n: number; at?: number }> = ({ n, at = 6 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', left: 56, top: 40, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};

export const ResultPill: React.FC<{ at?: number }> = ({ at = 6 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 56, top: 40, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>
  );
};

export const FILL: React.CSSProperties = { position: 'absolute', inset: 0, width: 1920, height: 1080, background: BRAND.bg, overflow: 'hidden' };
