import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'findbrand';
export const STEPS = studioById(ST).steps;
export const NAME = studioById(ST).name;
export const F_OVER = STEPS[0].file, F_URL = STEPS[1].file, F_BIZ = STEPS[2].file, F_REV = STEPS[3].file;
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };

// Leftover-claim patches (CSS px of the 1440x900 screenshot, near-black sampled from the same frame):
//  - intro / form paragraphs that say nothing is charged
//  - "0 assets assigned across 0 blocks" counter line
type P = [number, number, number, number, string];
const PATCHES: Record<string, P[]> = {
  overview: [[470, 450, 570, 80, '#050505']],
  'website-url-discovery': [[78, 322, 850, 38, '#1e2013'], [1004, 633, 205, 20, '#0d0d0d']],
  'search-for-a-business-instead': [[78, 322, 850, 38, '#14150c'], [1005, 547, 38, 20, '#0d0d0d'], [1004, 633, 205, 20, '#0d0d0d']],
  'review-and-arrange': [[1004, 633, 205, 20, '#141414']],
};

/** A region (x,y,w,h in 1440x900 CSS space) of a masked screenshot at scale k (k <= ~1.9 stays sharp), with the claim patches applied. */
export const Shot: React.FC<{ file: string; x?: number; y?: number; w?: number; h?: number; k?: number; r?: number; style?: React.CSSProperties }> = ({ file, x = 0, y = 0, w = 1440, h: hh = 900, k = 1, r = 0, style }) => (
  <div style={{ position: 'relative', width: w * k, height: hh * k, overflow: 'hidden', borderRadius: r, ...style }}>
    <GuideImg studio={ST} file={file} style={{ position: 'absolute', left: -x * k, top: -y * k, width: 1440 * k, height: 900 * k }} />
    {(PATCHES[file] ?? []).map((p, i) => <div key={i} style={{ position: 'absolute', left: (p[0] - x) * k, top: (p[1] - y) * k, width: p[2] * k, height: p[3] * k, background: p[4] }} />)}
  </div>
);

/** Full page (1440x900 CSS) positioned by a camera: page point (ax,ay) lands on screen (sx,sy) at scale s. */
export const Cam: React.FC<{ file: string; ax: number; ay: number; sx?: number; sy?: number; s: number; r?: number; extra?: React.ReactNode; style?: React.CSSProperties }> = ({ file, ax, ay, sx = 960, sy = 540, s, r = 18, extra, style }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, transformOrigin: '0 0', transform: `translate(${sx - ax * s}px, ${sy - ay * s}px) scale(${s})`, borderRadius: r / s, overflow: 'hidden', boxShadow: `0 0 0 ${2 / s}px ${BRAND.lime}66`, ...style }}>
    <Shot file={file} />
    {extra}
  </div>
);

const hsl = (hh: number, s: number, l: number) => `hsl(${hh} ${s}% ${l}%)`;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** gradient-transition as a chapter backdrop. t 0..1 across 180f: linear 0-.4, radial .33-.7, conic .66-1 (brand tones: lime / deep olive / ink / navy). */
export const Backdrop: React.FC<{ t: number; op?: number }> = ({ t, op = 1 }) => {
  const fade = (a: number, b: number, c: number, d: number) => interpolate(t, [a, b, c, d], [0, 1, 1, 0], CL);
  const lin = interpolate(t, [0, 0.31, 0.38, 1], [1, 1, 0, 0], CL);
  const rad = fade(0.30, 0.38, 0.63, 0.71);
  const con = interpolate(t, [0.63, 0.71, 1, 1.1], [0, 1, 1, 1], CL);
  const k1 = interpolate(t, [0, 0.4], [0, 1], CL);
  const ang = mix(40, 230, k1);
  const lc1 = hsl(mix(70, 150, k1), 60, mix(7, 6, k1)), lc2 = hsl(mix(225, 68, k1), 70, mix(9, 12, k1));
  const k2 = interpolate(t, [0.33, 0.7], [0, 1], CL);
  const rcx = mix(28, 72, k2), rcy = mix(66, 32, k2), rr = mix(45, 85, k2);
  const conAng = interpolate(t, [0.66, 1], [0, 300], CL);
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, opacity: op }}>
      <div style={{ position: 'absolute', inset: 0, opacity: lin, background: `linear-gradient(${ang}deg, ${lc1}, ${lc2})` }} />
      <div style={{ position: 'absolute', inset: 0, opacity: rad, background: `radial-gradient(circle at ${rcx}% ${rcy}%, ${hsl(mix(68, 80, k2), 100, 22)} 0%, ${hsl(215, 55, 9)} ${rr * 0.55}%, #05070b ${rr}%)` }} />
      <div style={{ position: 'absolute', inset: 0, opacity: con, background: `conic-gradient(from ${conAng}deg at 50% 52%, ${hsl(68, 100, 28)}, ${hsl(215, 60, 18)}, ${hsl(0, 0, 6)}, ${hsl(68, 100, 28)})` }} />
    </div>
  );
};

/** Step pill, bottom-left, fades in. */
export const ChapterPill: React.FC<{ n: number; at?: number; left?: number; top?: number }> = ({ n, at = 6, left = 60, top = 972 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], CL);
  return <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};

export const ResultPill: React.FC<{ at?: number }> = ({ at = 6 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], CL);
  return <div style={{ position: 'absolute', left: 60, top: 972, opacity: o, zIndex: 50, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>;
};

export const Stage: React.FC<{ children: React.ReactNode; bg?: React.ReactNode }> = ({ children, bg }) => (
  <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>{bg}{children}</div>
);
