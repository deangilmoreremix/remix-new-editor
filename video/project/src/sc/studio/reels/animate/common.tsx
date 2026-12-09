import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'animate';
export const STEPS = studioById(ST).steps;
export const RESULTS = studioById(ST).results;
export const NAME = studioById(ST).name;

/** Own near-black patch over the model chip row (css y per screenshot; the masking pass may or may not have covered it). Rect x 322..552, h 32. */
const PATCH_Y: Record<string, number> = {
  overview: 683, 'source-upload-image': 683, 'source-from-photo-studio': 683, 'motion-prompt-and-suggestion-chips': 680,
  'duration-and-resolution': 657, 'use-my-brand': 683, 'result-and-animation-history': 657,
};
const PX = 322, PW = 232, PH = 32;

/** Full screenshot at 1440x900 css (times k) with the safety patch. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1, style }) => {
  const py = PATCH_Y[file];
  return (
    <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, ...style }}>
      <GuideImg studio={ST} file={file} style={{ width: 1440 * k, height: 900 * k }} />
      {py != null && <div style={{ position: 'absolute', left: PX * k, top: py * k, width: PW * k, height: PH * k, background: file === 'overview' ? '#050505' : '#030303' }} />}
    </div>
  );
};

/** Region (x,y,w,h in the 1440x900 css space of the screenshot) re-composited at scale k (<= ~1.9 stays sharp). */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 14, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, ...style }}>
    <Shot file={file} k={k} style={{ position: 'absolute', left: -x * k, top: -y * k }} />
  </div>
);

export const ChapterPill: React.FC<{ n: number; at?: number; left?: number; top?: number }> = ({ n, at = 6, left = 56, top = 48 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};

export const ResultPill: React.FC<{ at?: number }> = ({ at = 6 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 56, top: 48, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>
  );
};
