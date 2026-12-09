import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { BRAND } from '../../../beat';

export const SID = 'zackd';
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const PAPER = '#f1f4e6';
export const SANS = BRAND.font;
export const CLIP = 'zackd-demo';

/** Leftover claims the masking pass missed: [x, y, w, h] in 1440x900 css px, near-black fill sampled from the same frame. */
export const PATCH: Record<string, [number, number, number, number, string][]> = {
  overview: [[94, 538, 362, 22, '#040404'], [104, 806, 248, 94, '#141414']],
  'approve-script': [[94, 298, 362, 22, '#040404'], [104, 563, 248, 100, '#0e0e0e']],
  'burn-captions': [[1099, 152, 22, 17, '#14171d'], [858, 414, 242, 22, '#080c10']],
};

/** Masked screenshot at layout scale s (sharp up to ~1.9) with the claim patches applied. */
export const Shot: React.FC<{ file: string; s?: number; style?: React.CSSProperties }> = ({ file, s = 1, style }) => (
  <div style={{ position: 'relative', width: 1440 * s, height: 900 * s, overflow: 'hidden', ...style }}>
    <GuideImg studio={SID} file={file} style={{ width: 1440 * s, height: 900 * s }} />
    {(PATCH[file] ?? []).map(([x, y, w, h, c], i) => <div key={i} style={{ position: 'absolute', left: x * s, top: y * s, width: w * s, height: h * s, background: c }} />)}
  </div>
);

/** Region of a screenshot (css px, top-left x,y) drawn at scale s into a w x h box. */
export const Win: React.FC<{ file: string; x: number; y: number; s: number; w: number; h: number; style?: React.CSSProperties }> = ({ file, x, y, s, w, h, style }) => (
  <div style={{ width: w, height: h, overflow: 'hidden', position: 'relative', ...style }}>
    <div style={{ position: 'absolute', left: -x * s, top: -y * s }}><Shot file={file} s={s} /></div>
  </div>
);

/** Full 1920x1080 frame centred on (cx, cy) css px at scale s, clamped to the screenshot. */
export const Full: React.FC<{ file: string; cx: number; cy: number; s: number; style?: React.CSSProperties }> = ({ file, cx, cy, s, style }) => {
  const hw = 960 / s, hh = 540 / s;
  const x = Math.min(1440 - hw, Math.max(hw, cx)) - hw;
  const y = Math.min(900 - hh, Math.max(hh, cy)) - hh;
  return <Win file={file} x={x} y={y} s={s} w={1920} h={1080} style={style} />;
};

export const Pill: React.FC<{ n: number; label: string }> = ({ n, label }) => (
  <div style={{ position: 'absolute', left: 64, bottom: 56, zIndex: 50 }}><StepPill n={n} label={label} /></div>
);

/** Discrete step lookup: no interpolation (the recipe's constitution). */
export const stepVal = (f: number, steps: [number, number][]) => { let v = steps[0][1]; for (const [t, x] of steps) if (f >= t) v = x; return v; };
