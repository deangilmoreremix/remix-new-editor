// cursor-flyover, ROUTE variant (demos/camera/cursor-flyover/CursorFlyover.tsx). The first reels used the framed four-corner Z tour with a white cursor.
// Kept from the demo: CAM table (overview s .8 -> four stops s 1.72, five channels tx/ty/s/cx/cy via `acc`, E.inOutCubic), windows
// [.20,.32][.40,.52][.60,.72][.79,.91] on a 180f timeline, camera and cursor in one table, cursor scale(1/s), click ripple .055 (26px ring .3->1.9, fades),
// 0-.14 focus-in from blur 5px. Changed: full-bleed screenshot world (no window frame), the stops follow the real process path of the step
// (control -> control, not corners), the cursor is lime and leaves a dashed lime route line that draws exactly with the cursor.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, seg } from '../../../Motion';
import { ChapterPill, Shot } from './common';

type Vec = Record<string, number>;
const acc = (t: number, base: Vec, kfs: { at: number[]; to: Vec }[], keys: string[], ease: (x: number) => number) => {
  const out: Vec = {}; for (const k of keys) out[k] = base[k];
  let prev = base;
  for (const kf of kfs) { const u = seg(t, kf.at[0], kf.at[1], ease); for (const k of keys) out[k] += u * (kf.to[k] - prev[k]); prev = kf.to; }
  return out;
};
const WIN = [[0.20, 0.32], [0.40, 0.52], [0.60, 0.72], [0.79, 0.91]];
const KEY = ['tx', 'ty', 's', 'cx', 'cy'];
const WW = 1620, WL = 150, WT = 33.75, K = WW / 1440;
const wx = (px: number) => ((WL + px * K) / 1920) * 100;
const wy = (py: number) => ((WT + py * K) / 1080) * 100;
const clamp = (v: number) => Math.min(71, Math.max(29, v));
export const ROUTE_FRAMES = 180;

export const Route: React.FC<{ file: string; n: number; stops: [number, number][] }> = ({ file, n, stops }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / ROUTE_FRAMES);
  const CAM = [{ tx: 50, ty: 50, s: 0.8, cx: 50, cy: 52 }, ...stops.map(([px, py]) => ({ tx: clamp(wx(px) - 2), ty: clamp(wy(py) - 3), s: 1.72, cx: wx(px), cy: wy(py) }))];
  const v = acc(t, CAM[0], WIN.map((w, i) => ({ at: w, to: CAM[i + 1] })), KEY, E.inOutCubic);
  const fade = seg(t, 0, 0.14, E.outCubic);
  let click = 0, hold = 0;
  for (let i = 0; i < WIN.length; i++) {
    const c = seg(t, WIN[i][1], WIN[i][1] + 0.055, E.outCubic);
    if (c > 0 && c < 1) { click = c; hold = 1; } else if (c >= 1 && t < (WIN[i + 1] ? WIN[i + 1][0] : 1.01)) { click = 1; hold = 1; }
  }
  const pts = CAM.map((c) => [(c.cx / 100) * 1920, (c.cy / 100) * 1080]);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transformOrigin: '0 0', transform: `translate(${50 - v.tx * v.s}%,${50 - v.ty * v.s}%) scale(${v.s})`, opacity: fade }}>
        <div style={{ position: 'absolute', left: WL, top: WT, width: WW, height: 900 * K, borderRadius: 14, overflow: 'hidden', boxShadow: '0 30px 90px rgba(0,0,0,.7)', filter: `blur(${(1 - fade) * 5}px)` }}>
          <Shot file={file} k={K} />
        </div>
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          {pts.slice(0, -1).map(([x0, y0], i) => {
            const [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0), u = seg(t, WIN[i][0], WIN[i][1], E.inOutCubic);
            return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={BRAND.lime} strokeWidth={4 / v.s} strokeLinecap="round" strokeDasharray={`${14 / v.s} ${12 / v.s}`} opacity={u > 0 ? 0.9 : 0} style={{ clipPath: 'none' }} pathLength={L} strokeDashoffset={0} mask={`url(#m${i})`} />;
          })}
          <defs>
            {pts.slice(0, -1).map(([x0, y0], i) => {
              const [x1, y1] = pts[i + 1], u = seg(t, WIN[i][0], WIN[i][1], E.inOutCubic);
              return <mask key={i} id={`m${i}`} maskUnits="userSpaceOnUse" x={0} y={0} width={1920} height={1080}><line x1={x0} y1={y0} x2={x0 + (x1 - x0) * u} y2={y0 + (y1 - y0) * u} stroke="#fff" strokeWidth={14 / v.s} strokeLinecap="butt" /></mask>;
            })}
          </defs>
        </svg>
        <div style={{ position: 'absolute', left: `${v.cx}%`, top: `${v.cy}%`, width: 26, height: 26, boxSizing: 'content-box', borderRadius: '50%', border: `2px solid ${BRAND.lime}`, zIndex: 39, opacity: hold ? (1 - click) * 0.9 : 0, transform: `translate(-50%,-50%) scale(${(0.3 + click * 1.6) * 3 / v.s})` }} />
        <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: `${v.cx}%`, top: `${v.cy}%`, width: 30, height: 30, transformOrigin: '0 0', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.75))', zIndex: 40, transform: `scale(${1 / v.s})` }}>
          <path d="M4 2 L4 19 L9 14.4 L12.2 21.5 L15.4 20 L12.2 13 L19 12.6 Z" fill={click > 0 && click < 0.4 ? '#fff' : BRAND.lime} stroke="#101320" strokeWidth={1.1} />
        </svg>
      </div>
      <ChapterPill n={n} />
    </AbsoluteFill>
  );
};
