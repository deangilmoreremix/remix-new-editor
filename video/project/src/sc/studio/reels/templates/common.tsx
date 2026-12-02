import React from 'react';
import { Easing, interpolate } from 'remotion';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'templates';
export const STEPS = studioById(ID).steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const stepLabel = (n: number) => STEPS[n - 1].label;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const ease = (f: number, a: number, b: number, e = Easing.out(Easing.cubic)) => interpolate(f, [a, b], [0, 1], { ...clamp, easing: e });

/** Rects are in a 2000x1250 "display" space (x1.44 = texture px). */
export type R = [number, number, number, number];
type Patch = { x: number; y: number; w: number; h: number; c: string };
/**
 * Near-black patches (display px) that cover residual counts / result totals in the masked screenshots:
 *  overview + template-categories-standard: the "8" count after "Social Media"
 *  industry-niche-templates: the "10" count after "event INDUSTRY"
 *  output-tabs: the clipped "NNN results" fragment under the header
 */
const PATCHES: Record<string, Patch[]> = {
  overview: [{ x: 296, y: 882, w: 32, h: 28, c: '#050505' }],
  'template-categories-standard': [{ x: 296, y: 882, w: 32, h: 28, c: '#050505' }],
  'industry-niche-templates': [{ x: 301, y: 652, w: 30, h: 26, c: '#040404' }],
  'output-tabs': [{ x: 1395, y: 66, w: 170, h: 26, c: '#06090a' }],
};

/** A real crop of a (patched) screenshot, drawn at `s` output px per display px. */
export const Cr: React.FC<{ file: string; r?: R; s: number; radius?: number; style?: React.CSSProperties }> = ({ file, r = [0, 0, 2000, 1250], s, radius = 0, style }) => (
  <div style={{ position: 'relative', width: (r[2] - r[0]) * s, height: (r[3] - r[1]) * s, overflow: 'hidden', borderRadius: radius, flex: 'none', ...style }}>
    <div style={{ position: 'absolute', left: -r[0] * s, top: -r[1] * s, width: 2000 * s, height: 1250 * s }}>
      <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: 0, top: 0, width: 2000 * s, height: 1250 * s, maxWidth: 'none' }} />
      {(PATCHES[file] ?? []).map((p, i) => <div key={i} style={{ position: 'absolute', left: p.x * s, top: p.y * s, width: p.w * s, height: p.h * s, background: p.c }} />)}
    </div>
  </div>
);

/** A crop that covers a fixed w x h box, centred on rect r. */
export const Cover: React.FC<{ file: string; r: R; w: number; h: number; radius?: number; style?: React.CSSProperties }> = ({ file, r, w, h, radius = 0, style }) => {
  const s = Math.max(w / (r[2] - r[0]), h / (r[3] - r[1]));
  const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2;
  const x0 = Math.max(0, Math.min(2000 - w / s, cx - w / s / 2)), y0 = Math.max(0, Math.min(1250 - h / s, cy - h / s / 2));
  return <Cr file={file} r={[x0, y0, x0 + w / s, y0 + h / s]} s={s} radius={radius} style={style} />;
};

/** Whole screenshot at 1440x900 CSS px (s = 0.72 per display px). */
export const Full: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => <Cr file={file} s={0.72} style={style} />;

export const Pill: React.FC<{ n: number; label: string; f: number; top?: number; scale?: number }> = ({ n, label, f, top = 8, scale = 0.78 }) => {
  const o = ease(f, 8, 22);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top, display: 'flex', justifyContent: 'center', opacity: o, transform: `translateY(${(1 - o) * -14}px)`, pointerEvents: 'none', zIndex: 100 }}>
      <StepPill n={n} label={label} style={{ transform: `scale(${scale})`, transformOrigin: 'center top' }} />
    </div>
  );
};
