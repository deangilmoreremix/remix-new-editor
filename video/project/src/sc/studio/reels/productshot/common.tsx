import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'productshot';
export const STEPS = studioById(ST).steps;
export const RESULTS = studioById(ST).results;
export const NAME = studioById(ST).name;
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Own near-black patch over the "Model" chip (center y in 2000px-wide display space per screenshot; css = x0.72). Rect css x 673..834, h 44. */
const CHIP_CY: Record<string, number> = { overview: 611, 'mode-toggle-product-shot-ad-video': 611, 'product-media-upload': 598, 'scene-preset': 457, 'output-format': 285 };
export const CHIP_RECT = (file: string) => (CHIP_CY[file] != null ? { x: 673, y: Math.round(CHIP_CY[file] * 0.72 - 22), w: 161, h: 44 } : null);

/** Full screenshot at 1440x900 css (times k) with the safety patch. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1, style }) => {
  const p = CHIP_RECT(file);
  return (
    <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, ...style }}>
      <GuideImg studio={ST} file={file} style={{ width: 1440 * k, height: 900 * k }} />
      {p && <div style={{ position: 'absolute', left: p.x * k, top: p.y * k, width: p.w * k, height: p.h * k, background: file === 'overview' ? '#111111' : '#0a0a0a' }} />}
    </div>
  );
};

/** Region (css x,y,w,h of the screenshot) re-composited at scale k (<= ~1.9 stays sharp). */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 0, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, ...style }}>
    <Shot file={file} k={k} style={{ position: 'absolute', left: -x * k, top: -y * k }} />
  </div>
);

export const ChapterPill: React.FC<{ n: number; at?: number; left?: number; top?: number }> = ({ n, at = 6, left = 56, top = 48 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], cl);
  return <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};

export const neon = (a = 0.55) => `0 0 0 4px ${LIME}, 0 0 38px ${LIME}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
