import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'upscale';
export const STEPS = studioById(ST).steps;
export const RESULTS = studioById(ST).results;
export const NAME = studioById(ST).name;

/** Own patches over leftover claims (css rects in the 1440x900 screenshot space).
 *  hero subtitle ("... up to 4x ...") is healed by cloning clean hero gradient from 40px lower (dy); the step-2 card description (names methods) is flat near-black. */
type Patch = { x: number; y: number; w: number; h: number; dy?: number; c?: string };
const SUB = (y: number): Patch => ({ x: 132, y, w: 320, h: 28, dy: 30 });
const DESC = (y: number, c = '#070707'): Patch => ({ x: 810, y, w: 400, h: 26, c });
const PATCHES: Record<string, Patch[]> = {
  overview: [SUB(200), DESC(761, '#0a0a0a')],
  'upload-and-pexels': [SUB(200), DESC(761)],
  'method-picker': [SUB(200), DESC(761)],
  'scale-factor': [{ x: 132, y: 55, w: 320, h: 10, dy: 30 }, DESC(713)],
  'upscale-image': [SUB(150), DESC(713)],
};

export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1, style }) => (
  <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, ...style }}>
    <GuideImg studio={ST} file={file} style={{ width: 1440 * k, height: 900 * k }} />
    {(PATCHES[file] ?? []).map((p, i) => (
      <div key={i} style={{ position: 'absolute', left: p.x * k, top: p.y * k, width: p.w * k, height: p.h * k, overflow: 'hidden', background: p.c }}>
        {p.dy != null ? <GuideImg studio={ST} file={file} style={{ position: 'absolute', left: -p.x * k, top: -(p.y + p.dy) * k, width: 1440 * k, height: 900 * k }} /> : null}
      </div>
    ))}
  </div>
);

/** Region (css x,y,w,h) re-composited at scale k (<= ~1.9 stays sharp). */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 14, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, ...style }}>
    <Shot file={file} k={k} style={{ position: 'absolute', left: -x * k, top: -y * k }} />
  </div>
);

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const ChapterPill: React.FC<{ n: number; at?: number }> = ({ n, at = 6 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], CL);
  return <div style={{ position: 'absolute', left: 56, top: 48, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};
export const ResultPill: React.FC<{ at?: number }> = ({ at = 6 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], CL);
  return <div style={{ position: 'absolute', left: 56, top: 48, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>;
};
export const c01 = (t: number) => Math.min(1, Math.max(0, t));
export const eIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const eO = (t: number) => 1 - Math.pow(1 - t, 3);
export const eI = (t: number) => t * t * t;
export const CLAMP = CL;
