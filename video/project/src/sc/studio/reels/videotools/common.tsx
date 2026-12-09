import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'videotools';
export const STEPS = studioById(ST).steps;
export const RESULTS = studioById(ST).results;
export const NAME = studioById(ST).name;

/** Step label for the pill; a leading vendor word ("Luma ") is stripped so no vendor name is ever on screen. */
export const labelOf = (n: number) => {
  const s = STEPS[n - 1].label.replace(/^Luma\s+/i, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

type Patch = [number, number, number, number, string]; // css x, y, w, h, color
const DESC: Patch = [810, 676, 586, 38, '#070707'];
const PATCHES: Record<string, Patch[]> = {
  overview: [[679, 360, 20, 17, '#050505'], [810, 695, 302, 20, '#0b0b0b']],
  'tool-selector-tools-tab': [[666, 160, 454, 180, '#141414'], [1052, 126, 64, 22, '#141414'], [677, 358, 24, 19, '#050505'], DESC],
  'ai-clipping': [[698, 360, 22, 17, '#050505'], DESC],
  'remix-video': [[692, 360, 22, 17, '#050505'], DESC],
  'recast-tab': [[679, 360, 20, 17, '#050505']],
  'motion-control-tab': [[679, 360, 20, 17, '#050505']],
  'luma-flash-reframe': [[666, 358, 177, 21, '#050505'], DESC],
};

/** Full screenshot at 1440x900 css (times k) with own near-black patches over leftover model/vendor text. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1, style }) => (
  <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, ...style }}>
    <GuideImg studio={ST} file={file} style={{ width: 1440 * k, height: 900 * k }} />
    {(PATCHES[file] ?? []).map(([x, y, w, h, c], i) => <div key={i} style={{ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k, background: c }} />)}
  </div>
);

export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 14, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, ...style }}>
    <Shot file={file} k={k} style={{ position: 'absolute', left: -x * k, top: -y * k }} />
  </div>
);

export const ChapterPill: React.FC<{ n: number; at?: number; left?: number; top?: number }> = ({ n, at = 6, left = 56, top = 48 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={labelOf(n)} /></div>;
};

export const ResultPill: React.FC<{ at?: number; right?: boolean }> = ({ at = 6, right }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', ...(right ? { right: 56 } : { left: 56 }), top: 48, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>;
};
