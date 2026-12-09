// mosaic-reframe (transition), re-ported from demos/transition/mosaic-reframe in a different FORM than Edit Studio's: there the 12 tiles were the 12 native tool cards; here the REAL Scenes screenshot itself is
// sliced into a 4x3 contact sheet (3 columns of the preview + the lime Scenes panel as the 4th column), the slices start gapless at their native positions (the frame reads whole), then reflow.
// Kept (all tuned): 12 tiles, five channels x/y/w/h/rot interpolated independently (real width/height change, no transform scale), smoothstep, per-tile micro stagger ~1.3f, 30f morph windows
// (A->B f14-44, B->C f84-114) with a 40f hold between, B = 6x4 feature mosaic with a 2x2 anchor (tile 0), C = diagonal waterfall x=1+j*6.4 y=-7+j*7.6 rot=-15+j*3 (bleeds out of frame on purpose), tile 0 always on top,
// overflow:hidden cover-fit tiles. Changed: tile 0 = the lime Scenes panel slice (the step's highlight), its 2x2 footprint is shrunk to the slice's own aspect so nothing is cropped; the other multi-row slots of the
// demo's B table are 1-row slots (a 2-row slot would need >1.9x of the CSS size and go soft); radius 0 -> 22 as tiles leave the sheet; content area 86%.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, NEON, OX, Pill, Shot, K, clamp, stepFile } from './common';

const smooth = (x: number) => x * x * (3 - 2 * x);
type Box = { x: number; y: number; w: number; h: number; rot: number };
const KEYS = ['x', 'y', 'w', 'h', 'rot'] as const;
const W = 1920, H = 1080;

// source slices (screenshot CSS px): columns x 84/402/720/1036 (w 318,318,316,396), rows y 187/403/619 (h 216)
const COLX = [84, 402, 720, 1036], COLW = [318, 318, 316, 396], ROWY = [187, 403, 619], RH = 216;
const AREA = 86, GAP = 1.2, M = (100 - AREA) / 2;
const uw = (AREA - 5 * GAP) / 6, uh = (AREA - 3 * GAP) / 4;
const SLOTS: [number, number, number, number][] = [
  [0, 0, 2, 2], [2, 0, 2, 1], [4, 0, 1, 1], [5, 0, 1, 1], [2, 1, 1, 1], [3, 1, 1, 1],
  [4, 1, 2, 1], [0, 2, 2, 1], [2, 2, 2, 1], [4, 2, 1, 1], [5, 2, 1, 1], [0, 3, 2, 1],
];
const B: Box[] = SLOTS.map(([c, r, cw, rh]) => ({
  x: ((M + c * (uw + GAP)) / 100) * W, y: ((M + r * (uh + GAP)) / 100) * H,
  w: ((cw * uw + (cw - 1) * GAP) / 100) * W, h: ((rh * uh + (rh - 1) * GAP) / 100) * H, rot: 0,
}));
const ANCH = COLW[3] / RH;
{ const o = B[0]; const h = Math.min(o.h, o.w / ANCH), w = h * ANCH; B[0] = { ...o, x: o.x + (o.w - w) / 2, y: o.y + (o.h - h) / 2, w, h }; }
const JORDER = [8, 11, 10, 9, 7, 6, 5, 4, 3, 2, 1, 0];
const C: Box[] = Array.from({ length: 12 }, (_, i) => {
  const j = JORDER[i];
  return { x: ((1 + j * 6.4) / 100) * W, y: ((-7 + j * 7.6) / 100) * H, w: i === 0 ? 0.27 * H * ANCH : 0.23 * W, h: 0.27 * H, rot: -15 + j * 3 };
});
const acc = (f: number, base: Box, kfs: { at: [number, number]; to: Box }[]): Box => {
  const out: Box = { ...base };
  let prev = base;
  for (const kf of kfs) {
    const u = smooth(interpolate(f, kf.at, [0, 1], clamp));
    for (const k of KEYS) out[k] += u * (kf.to[k] - prev[k]);
    prev = kf.to;
  }
  return out;
};
const HI = 3; // native cell of the lime Scenes panel slice (row 0, column 3)

export const Mosaic: React.FC<{ n: number }> = ({ n }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  const cell = (i: number) => (i === 0 ? HI : i === HI ? 0 : i);
  const baseFade = interpolate(f, [14, 24], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: OX, top: 0, opacity: baseFade }}><Shot file={file} /></div>
      {Array.from({ length: 12 }, (_, i) => {
        const c = cell(i), col = c % 4, row = (c / 4) | 0;
        const src = { x: COLX[col], y: ROWY[row], w: COLW[col], h: RH };
        const base: Box = { x: OX + src.x * K, y: src.y * K, w: src.w * K, h: src.h * K, rot: 0 };
        const st = i * 1.3;
        const v = acc(f, base, [{ at: [14 + st, 44 + st], to: B[i] }, { at: [84 + st, 114 + st], to: C[i] }]);
        const s = Math.max(v.w / src.w, v.h / src.h);
        const hue = i === 0;
        const rad = 22 * interpolate(f, [14, 30], [0, 1], clamp);
        return (
          <div key={i} style={{ position: 'absolute', left: v.x, top: v.y, width: v.w, height: v.h, transform: `rotate(${v.rot}deg)`, borderRadius: rad, overflow: 'hidden', zIndex: 10 + (hue ? 5 : 0), boxShadow: hue ? NEON : '0 10px 28px rgba(0,0,0,.5)' }}>
            <div style={{ position: 'absolute', left: (v.w - src.w * s) / 2, top: (v.h - src.h * s) / 2 }}>
              <Crop file={file} x={src.x} y={src.y} w={src.w} h={src.h} k={s} />
            </div>
          </div>
        );
      })}
      <Pill n={n} op={interpolate(f, [4, 14], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
