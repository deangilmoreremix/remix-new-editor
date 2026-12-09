// morph-from-primitive (ui-entrance, the fresh protagonist), ported from demos/ui-entrance/morph-from-primitive/MorphFromPrimitive.tsx.
// Kept (all tuned): isomorphic path M + 8 cubic (4 straight sides as degenerate thirds + 4 kappa corner arcs), circle anchors at the rectangle's own azimuths with k = 4/3*tan(da/4),
// per-number lerp into the d string, timeline 0-10 rest | 10-30 breath 1 -> 1.12 -> 1 (inOut cubic) | 30-54 morph 24 f inOut cubic | 56-68 content fade (12 f, out cubic) | still afterwards; content is an HTML layer over the SVG (no morphing inside).
// Changed: the target is not a 520x300 grey card but the REAL screenshot crop (rect/k per step) with a lime neon outline, so the "card" that grows out of the circle IS the app region; circle R 150;
// the pill with the step label fades in at f6; backdrop = the dimmed screenshot; corner radius 28 (bigger radius keeps the mid-morph barrel shape smooth for the very wide targets).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, Crop, Pill, Rect, clamp, stepFile } from './common';

const CX = 960, KAPPA = 0.5522847498, R = 150;
type Seg = [number, number, number, number, number, number];
type Shape = { start: [number, number]; segs: Seg[] };
const line = (a: [number, number], b: [number, number]): Seg => [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3, a[0] + ((b[0] - a[0]) * 2) / 3, a[1] + ((b[1] - a[1]) * 2) / 3, b[0], b[1]];
const corner = (a: [number, number], b: [number, number], c: [number, number]): Seg => [a[0] + KAPPA * (b[0] - c[0]), a[1] + KAPPA * (b[1] - c[1]), b[0] + KAPPA * (a[0] - c[0]), b[1] + KAPPA * (a[1] - c[1]), b[0], b[1]];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const f2 = (n: number) => n.toFixed(2);

const shapes = (W: number, H: number, RR: number) => {
  const hw = W / 2, hh = H / 2, iw = hw - RR, ihh = hh - RR;
  const A: [number, number][] = [[hw, -ihh], [hw, ihh], [iw, hh], [-iw, hh], [-hw, ihh], [-hw, -ihh], [-iw, -hh], [iw, -hh]];
  const C: [number, number][] = [[iw, ihh], [-iw, ihh], [-iw, -ihh], [iw, -ihh]];
  const rect: Shape = { start: A[0], segs: [line(A[0], A[1]), corner(A[1], A[2], C[0]), line(A[2], A[3]), corner(A[3], A[4], C[1]), line(A[4], A[5]), corner(A[5], A[6], C[2]), line(A[6], A[7]), corner(A[7], A[0], C[3])] };
  const ang = A.map(([x, y]) => Math.atan2(y, x));
  const ca: [number, number][] = ang.map((a) => [R * Math.cos(a), R * Math.sin(a)]);
  const arc = (i: number): Seg => {
    const a1 = ang[i]; let a2 = ang[(i + 1) % 8]; if (a2 <= a1) a2 += Math.PI * 2;
    const k = (4 / 3) * Math.tan((a2 - a1) / 4); const p1 = ca[i], p2 = ca[(i + 1) % 8];
    return [p1[0] - k * R * Math.sin(a1), p1[1] + k * R * Math.cos(a1), p2[0] + k * R * Math.sin(a2 % (Math.PI * 2)), p2[1] - k * R * Math.cos(a2 % (Math.PI * 2)), p2[0], p2[1]];
  };
  const circ: Shape = { start: ca[0], segs: [0, 1, 2, 3, 4, 5, 6, 7].map(arc) };
  return { rect, circ };
};

export const Morph: React.FC<{ n: number; file?: string; rect: Rect; k: number; cy?: number; radius?: number }> = ({ n, file = stepFile(n), rect, k, cy = 560, radius = 28 }) => {
  const f = useCurrentFrame();
  const W = rect.w * k, H = rect.h * k;
  const { rect: rs, circ } = React.useMemo(() => shapes(W, H, radius), [W, H, radius]);
  const breath = interpolate(f, [10, 20, 30], [1, 1.12, 1], { easing: Easing.inOut(Easing.cubic), ...clamp });
  const t = interpolate(f, [30, 54], [0, 1], { easing: Easing.inOut(Easing.cubic), ...clamp });
  const content = interpolate(f, [56, 68], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  let d = `M ${f2(CX + lerp(circ.start[0], rs.start[0], t))} ${f2(cy + lerp(circ.start[1], rs.start[1], t))}`;
  for (let i = 0; i < 8; i++) {
    const v = circ.segs[i].map((a, j) => lerp(a, rs.segs[i][j], t));
    d += ` C ${f2(CX + v[0])} ${f2(cy + v[1])} ${f2(CX + v[2])} ${f2(cy + v[3])} ${f2(CX + v[4])} ${f2(cy + v[5])}`;
  }
  d += ' Z';
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <Backdrop file={file} b={0.16} />
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0 }}>
        <g transform={`translate(${CX} ${cy}) scale(${breath}) translate(${-CX} ${-cy})`}>
          <path d={d} fill="rgba(5,7,11,0.7)" stroke={BRAND.lime} strokeWidth={5} style={{ filter: `drop-shadow(0 0 16px ${BRAND.lime}aa)` }} />
        </g>
      </svg>
      <div style={{ position: 'absolute', left: CX - W / 2, top: cy - H / 2, opacity: content }}>
        <Crop file={file} rect={rect} k={k} radius={radius} />
      </div>
      <Pill n={n} op={interpolate(f, [6, 18], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
