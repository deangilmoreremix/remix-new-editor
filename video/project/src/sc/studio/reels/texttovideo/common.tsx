import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'texttovideo';
export const STEPS = studioById(ID).steps;
export const RESULTS = studioById(ID).results;
export const NAME = studioById(ID).name;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const CL = clamp;
export { BRAND };

/** Display coords of the 2000x1250 preview I inspected -> screenshot CSS px (1440x900). */
export const DC = 0.72;
export type Rect = [number, number, number, number]; // x, y, w, h in DISPLAY coords (2000 px wide)
export const css = (r: Rect): Rect => [r[0] * DC, r[1] * DC, r[2] * DC, r[3] * DC];

/** Rects (display coords) of the real regions used by the reel. */
export const R = {
  hero: [336, 110, 1422, 246] as Rect,
  reimaginedHead: [336, 445, 1422, 150] as Rect,
  f1: [371, 602, 321, 191] as Rect,
  f3: [1058, 602, 322, 191] as Rect,
  f4: [1403, 602, 321, 191] as Rect,
  reimaginedCard: [322, 424, 1452, 424] as Rect,
  promptsHead: [336, 490, 1422, 130] as Rect,
  p1: [371, 631, 435, 160] as Rect,
  p2: [829, 631, 435, 160] as Rect,
  p3: [1288, 631, 435, 160] as Rect,
  p4: [371, 815, 435, 160] as Rect,
  p5: [829, 815, 435, 160] as Rect,
  promptsCard: [322, 474, 1452, 552] as Rect,
  cta: [336, 1042, 1422, 141] as Rect,
  promptsAndCta: [322, 474, 1452, 722] as Rect,
};

/** overview.png card 2 title (leftover model count while the masking pass runs): near-black patch, css rect x530 y498 w148 h22 */
export const OV_PATCH: Rect = [530, 498, 148, 22];

/** Region of a screenshot drawn at k px per CSS px (the texture is 2x, so k up to ~1.9 stays sharp). Uses layout-level sizing. */
export const Crop: React.FC<{ file: string; r: Rect; k: number; radius?: number; style?: React.CSSProperties }> = ({ file, r, k, radius = 0, style }) => {
  const [x, y, w, h] = css(r);
  return (
    <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: radius, background: BG, ...style }}>
      <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -x * k, top: -y * k, width: 1440 * k, height: 900 * k, maxWidth: 'none' }} />
      {file === 'overview' ? <div style={{ position: 'absolute', left: (OV_PATCH[0] - x) * k, top: (OV_PATCH[1] - y) * k, width: OV_PATCH[2] * k, height: OV_PATCH[3] * k, background: '#141414' }} /> : null}
    </div>
  );
};
export const cropSize = (r: Rect, k: number): [number, number] => [r[2] * DC * k, r[3] * DC * k];

export const Pill: React.FC<{ n: number; op?: number; left?: number; top?: number }> = ({ n, op = 1, left = 56, top = 34 }) => (
  <div style={{ position: 'absolute', left, top, opacity: op, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={STEPS[n - 1].label} style={{ transform: 'scale(0.8)', transformOrigin: 'left top' }} />
  </div>
);

export const mulberry32 = (a: number) => () => {
  let t = (a += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
