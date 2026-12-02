import React from 'react';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STU = studioById('avatar');
export const ID = 'avatar';
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export { BRAND };
export const IMG_X = 240;
export const IMG_Y = 120;
export const stepLabel = (i: number) => STU.steps[i].label;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const mulberry32 = (a: number) => () => {
  let t = (a += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Step pill ("3  Prompt (optional)"), shot-local fade in a..b / out c..d. */
export const Pill: React.FC<{ step: number; f: number; a?: number; b?: number; c?: number; d?: number; left?: number; top?: number }> = ({ step, f, a = 0, b = 8, c = 1e9, d = 1e9 + 1, left = IMG_X, top = 28 }) => {
  const o = clamp01((f - a) / Math.max(1, b - a)) * (1 - clamp01((f - c) / Math.max(1, d - c)));
  return (
    <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 10}px)`, zIndex: 50 }}>
      <StepPill n={step + 1} label={stepLabel(step)} />
    </div>
  );
};

// Leftover model chip / "NN examples" areas (CSS px in the 1440x900 frame). Covered with the page's own near-black so they never show.
const PATCH: Record<string, [number, number, number, number, string][]> = {
  overview: [[664, 299, 180, 40, '#050505']],
  'source-video-image-upload': [[664, 299, 180, 40, '#030303']],
  'prompt-optional': [[664, 299, 180, 40, '#030303']],
  'advanced-options': [[664, 299, 180, 40, '#030303']],
  'audio-for-lip-sync': [[664, 206, 180, 38, '#030303'], [1300, 880, 140, 20, '#030303']],
  'native-audio-toggle': [[664, 133, 180, 38, '#030303'], [1300, 780, 140, 26, '#030303']],
  'result-actions': [[1300, 855, 140, 26, '#030303']],
};

/** A guide screenshot at 1440x900 CSS px with the leftover-claim patches applied. Transform it from the outside. */
export const Shot: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <div style={{ position: 'relative', width: 1440, height: 900, ...style }}>
    <GuideImg studio={ID} file={file} />
    {(PATCH[file] ?? []).map(([x, y, w, h, c], i) => <div key={i} style={{ position: 'absolute', left: x, top: y, width: w, height: h, background: c }} />)}
  </div>
);

/** Crop of a screenshot: source rect (x,y,w,h) in 1440x900 CSS px drawn at `scale` (<= 1.5 stays sharp). */
export const Crop: React.FC<{ file: string; r: [number, number, number, number]; scale?: number; style?: React.CSSProperties; reveal?: number }> = ({ file, r, scale = 1, style, reveal = 1 }) => (
  <div style={{ position: 'relative', width: r[2] * scale, height: r[3] * scale, overflow: 'hidden', borderRadius: 10, clipPath: reveal < 1 ? `inset(0 ${(1 - reveal) * 100}% 0 0)` : undefined, ...style }}>
    <Shot file={file} style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${-r[0] * scale}px,${-r[1] * scale}px) scale(${scale})` }} />
  </div>
);
