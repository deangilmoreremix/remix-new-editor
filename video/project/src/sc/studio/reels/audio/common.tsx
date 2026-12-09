import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STUDIO_ID = 'audio';
const ST = studioById(STUDIO_ID);
export const STUDIO_NAME = ST.name;
export const stepOf = (i: number) => ({ n: i + 1, label: ST.steps[i].label, file: ST.steps[i].file });
export const FILES = ST.steps.map((s) => s.file);
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const outCubic = Easing.out(Easing.cubic);
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Page: the 1440x900 screenshot drawn at S css px per source px, left-centred in 1920x1080. */
export const S = 1.2;
export const PX = 96;
export const toScreen = (x: number, y: number) => ({ x: PX + S * x, y: S * y });

/** Group in 1440x900 page coordinates, placed on screen at (PX,0) scale S. */
export const PageBox: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ position: 'absolute', left: PX, top: 0, width: 1440, height: 900, transformOrigin: '0 0', transform: `scale(${S})`, ...style }}>{children}</div>
);

/** Window (x,y,w,h) of a screenshot, in page coords (drawn in place). */
export const At: React.FC<{ file: string; x: number; y: number; w: number; h: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, style }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, overflow: 'hidden', ...style }}>
    <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: -x, top: -y }} />
  </div>
);

/** Window drawn at `scale` css px per source px, not positioned. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; scale: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, scale, style }) => (
  <div style={{ position: 'relative', width: w * scale, height: h * scale, overflow: 'hidden', flex: 'none', ...style }}>
    <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: -x * scale, top: -y * scale, width: 1440 * scale, height: 900 * scale }} />
  </div>
);

/** Absolutely positioned screen-space crop. */
export const ScreenCrop: React.FC<{ file: string; x: number; y: number; w: number; h: number; scale: number; left: number; top: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, scale, left, top, style }) => (
  <div style={{ position: 'absolute', left, top, width: w * scale, height: h * scale, overflow: 'hidden', ...style }}>
    <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: -x * scale, top: -y * scale, width: 1440 * scale, height: 900 * scale }} />
  </div>
);

/** Page background patch (near-black, sampled), page coords. */
export const Patch: React.FC<{ x: number; y: number; w: number; h: number; c?: string; r?: number }> = ({ x, y, w, h, c = '#050505', r = 0 }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, background: c, borderRadius: r }} />
);

/** Step pill in the empty top bar (screen coords). */
export const Pill: React.FC<{ i: number; from?: number; vis?: number }> = ({ i, from = 4, vis = 1 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { ...CL, easing: outCubic }) * vis;
  const s = stepOf(i);
  if (f < from || p <= 0.001) return null;
  return <div style={{ position: 'absolute', left: 250, top: 6, zIndex: 50, opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}><StepPill n={s.n} label={s.label} /></div>;
};
