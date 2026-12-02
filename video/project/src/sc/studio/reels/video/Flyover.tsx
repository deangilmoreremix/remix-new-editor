// cursor-flyover (camera). Kept from the demo: CAM table overview (s .8) -> four stops at s 1.72, five channels tx/ty/s/cx/cy through `acc`
// with E.inOutCubic, windows [.20,.32][.40,.52][.60,.72][.79,.91] of a 180f timeline, cursor shares the camera's table and scale(1/s),
// click ripple 0.055 (26px ring .3 -> 1.9 of its size, fades) fired at each landing with the cursor head flashing, 0-.14 blur-5px focus-in.
// Changed: world = the real screenshot (1500px wide in a 1920x1080 world); the four stops are real controls of that step (the lime one is a stop);
// lime ripple; tuned timeline stays 180f (chapter is 12 beats ~ 177f), no stretch.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, seg } from '../../../Motion';
import { GuideImg } from '../../StudioFilm';
import { ChapterPill, ST } from './common';

type Vec = Record<string, number>;
const acc = (t: number, base: Vec, kfs: { at: number[]; to: Vec }[], keys: string[], ease: (x: number) => number) => {
  const out: Vec = {};
  for (const k of keys) out[k] = base[k];
  let prev = base;
  for (const kf of kfs) {
    const u = seg(t, kf.at[0], kf.at[1], ease);
    for (const k of keys) out[k] += u * (kf.to[k] - prev[k]);
    prev = kf.to;
  }
  return out;
};
const WIN = [[0.20, 0.32], [0.40, 0.52], [0.60, 0.72], [0.79, 0.91]];
const KEY = ['tx', 'ty', 's', 'cx', 'cy'];
const wx = (px: number) => ((210 + (px * 1500) / 1440) / 1920) * 100;
const wy = (py: number) => ((71.25 + (py * 1500) / 1440) / 1080) * 100;
const clamp = (v: number) => Math.min(71, Math.max(29, v));

export const FLY_FRAMES = 180;
export const Flyover: React.FC<{ file: string; n: number; stops: [number, number][] }> = ({ file, n, stops }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / FLY_FRAMES);
  const CAM = [{ tx: 50, ty: 50, s: 0.8, cx: 50, cy: 52 }, ...stops.map(([px, py]) => ({ tx: clamp(wx(px) - 2), ty: clamp(wy(py) - 3), s: 1.72, cx: wx(px), cy: wy(py) }))];
  const v = acc(t, CAM[0], WIN.map((w, i) => ({ at: w, to: CAM[i + 1] })), KEY, E.inOutCubic);
  const fade = seg(t, 0, 0.14, E.outCubic);
  let click = 0, hold = 0;
  for (let i = 0; i < WIN.length; i++) {
    const c = seg(t, WIN[i][1], WIN[i][1] + 0.055, E.outCubic);
    if (c > 0 && c < 1) { click = c; hold = 1; }
    else if (c >= 1 && t < (WIN[i + 1] ? WIN[i + 1][0] : 1.01)) { click = 1; hold = 1; }
  }
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transformOrigin: '0 0', transform: `translate(${50 - v.tx * v.s}%,${50 - v.ty * v.s}%) scale(${v.s})`, opacity: fade }}>
        <div style={{ position: 'absolute', left: 210, top: 71.25, width: 1500, height: 937.5, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}55, 0 0 60px ${BRAND.lime}22`, filter: `blur(${(1 - fade) * 5}px)` }}>
          <GuideImg studio={ST} file={file} style={{ width: 1500, height: 937.5 }} />
        </div>
        <div style={{ position: 'absolute', left: `${v.cx}%`, top: `${v.cy}%`, width: 26, height: 26, boxSizing: 'content-box', borderRadius: '50%', border: `2px solid ${BRAND.lime}`, zIndex: 39, opacity: hold ? (1 - click) * 0.9 : 0, transform: `translate(-50%,-50%) scale(${(0.3 + click * 1.6) * 3 / v.s})` }} />
        <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: `${v.cx}%`, top: `${v.cy}%`, width: 30, height: 30, transformOrigin: '0 0', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.75))', pointerEvents: 'none', zIndex: 40, transform: `scale(${1 / v.s})` }}>
          <path d="M4 2 L4 19 L9 14.4 L12.2 21.5 L15.4 20 L12.2 13 L19 12.6 Z" fill={click > 0 && click < 0.4 ? BRAND.lime : '#fff'} stroke="#101320" strokeWidth={1.1} />
        </svg>
      </div>
      <ChapterPill n={n} />
    </AbsoluteFill>
  );
};
