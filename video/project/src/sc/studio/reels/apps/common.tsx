import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'apps';
export const STEPS = studioById(ST).steps;
export const NAME = studioById(ST).name;
export const TAG = 'Every creative tool, one place.';

type Rect = [number, number, number, number]; // css x, y, w, h in the 1440x900 space of the screenshot
/** Own near-black patches over the section-header counts ("Image apps 6", "Video apps 11") and the card meta lines ("16 tools", "3 methods"). */
const PATCHES: Record<string, { c: string; r: Rect[] }> = {
  overview: { c: '#050505', r: [[206, 542, 16, 20], [484, 749, 44, 16], [814, 749, 58, 16]] },
  'search-apps': { c: '#040404', r: [[206, 537, 16, 20], [484, 743, 44, 16], [814, 743, 58, 16]] },
  'section-groups': { c: '#040404', r: [[204, 260, 16, 20], [484, 466, 44, 16], [814, 466, 58, 16], [205, 747, 18, 18]] },
  'recently-used': { c: '#040404', r: [[206, 553, 16, 20], [484, 758, 44, 16], [814, 758, 58, 16]] },
};

/** Full screenshot at 1440x900 css (times k) with the safety patches. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1, style }) => {
  const p = PATCHES[file];
  return (
    <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, ...style }}>
      <GuideImg studio={ST} file={file} style={{ width: 1440 * k, height: 900 * k }} />
      {p?.r.map(([x, y, w, h], i) => <div key={i} style={{ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k, background: p.c }} />)}
    </div>
  );
};

/** Region of a screenshot re-composited at layout scale k (<= ~1.9 stays sharp). */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 18, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, ...style }}>
    <Shot file={file} k={k} style={{ position: 'absolute', left: -x * k, top: -y * k }} />
  </div>
);

export type CropSpec = { file: string; x: number; y: number; w: number; h: number; k: number };

/** A full 1920x1080 page: a real crop centred on the near-black stage with a faint lime outline. */
export const CropPage: React.FC<{ c: CropSpec; k1?: number; cy?: number; bare?: boolean }> = ({ c, k1, cy = 556, bare }) => {
  const k = k1 ?? c.k;
  const w = c.w * k, h = c.h * k;
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(217,255,0,0.05), transparent 70%)' }} />
      <div style={{ position: 'absolute', left: 960 - w / 2, top: cy - h / 2, width: w, height: h, borderRadius: 20, boxShadow: bare ? 'none' : `0 0 0 2px ${BRAND.lime}66, 0 0 46px ${BRAND.lime}22, 0 30px 80px rgba(0,0,0,0.6)` }}>
        <Crop file={c.file} x={c.x} y={c.y} w={c.w} h={c.h} k={k} r={20} />
      </div>
    </div>
  );
};

export const ChapterPill: React.FC<{ n: number; at?: number }> = ({ n, at = 6 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', left: 56, top: 48, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};

export const ResultPill: React.FC<{ at?: number }> = ({ at = 6 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', left: 56, top: 48, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>;
};
