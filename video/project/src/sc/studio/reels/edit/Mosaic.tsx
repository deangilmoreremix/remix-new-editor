// mosaic-reframe (transition) ported from demos/transition/mosaic-reframe. Kept (all tuned): 12 tiles, five channels x/y/w/h/rot interpolated INDEPENDENTLY
// (real width/height change, never transform scale), smoothstep easing, per-tile micro stagger ~1.26f (i*0.007*180), segment windows ~30f (0.16-0.18 of 180f),
// a >=40f hold between segments to read the layout, three coordinate tables: B = 6x4 feature mosaic with one >=2x2 anchor (tile 0), C = diagonal waterfall
// x=1+i*6.4 y=-7+i*7.6 rot=-15+i*3 (tiles deliberately bleed out of frame), tile 0 always on top (the mosaic's anchor), tiles overflow:hidden + cover-fit.
// Changed: placeholder gradient tiles -> the 12 REAL tool cards cut out of this step's real screenshot (3 rows x 4 columns, fully visible). The start layout is
// not the demo's 4x3 grid but the screenshot's NATIVE card positions (pixel-identical to the frame, UI chrome fades out as the tiles leave), so the viewer
// sees the real step screen first. Tile 0 = the lime-highlighted card of the step (protagonist: feature anchor in B). In C the order runs backwards so that
// tile 0 sits at waterfall step 8 so it is fully on screen. Content area 86% (not 92%) so the 2x2 anchor needs <=1.92x of CSS texture to stay sharp.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, Pill, Shot, K, OX, clamp, stepFile } from './common';

const smooth = (x: number) => x * x * (3 - 2 * x);
type Box = { x: number; y: number; w: number; h: number; rot: number };
const KEYS = ['x', 'y', 'w', 'h', 'rot'] as const;
const W = 1920, H = 1080;

const ROWS = [103, 359, 616], COLS = [101, 432, 763, 1094], CW = 313, CH = 238, RING = 9;

// layout B: 6x4 cells in an 86% content area, 1.2% gaps; tile 0 = 2x2 anchor
const AREA = 86, GAP = 1.2, M = (100 - AREA) / 2;
const uw = (AREA - 5 * GAP) / 6, uh = (AREA - 3 * GAP) / 4;
const SLOTS: [number, number, number, number][] = [
  [0, 0, 2, 2], [2, 0, 2, 1], [4, 0, 1, 1], [5, 0, 1, 1], [2, 1, 1, 1], [3, 1, 1, 1],
  [4, 1, 2, 1], [0, 2, 2, 1], [2, 2, 1, 2], [3, 2, 2, 2], [5, 2, 1, 2], [0, 3, 2, 1],
];
const B: Box[] = SLOTS.map(([c, r, cw, rh]) => ({
  x: ((M + c * (uw + GAP)) / 100) * W, y: ((M + r * (uh + GAP)) / 100) * H,
  w: ((cw * uw + (cw - 1) * GAP) / 100) * W, h: ((rh * uh + (rh - 1) * GAP) / 100) * H, rot: 0,
}));
// tile 0 sits at waterfall step 8 (fully on screen); the other tiles keep the reversed order around it
const JORDER = [8, 11, 10, 9, 7, 6, 5, 4, 3, 2, 1, 0];
const C: Box[] = Array.from({ length: 12 }, (_, i) => {
  const j = JORDER[i];
  return { x: ((1 + j * 6.4) / 100) * W, y: ((-7 + j * 7.6) / 100) * H, w: i === 0 ? 0.27 * H * ((CW + 2 * RING) / (CH + 2 * RING)) : 0.23 * W, h: 0.27 * H, rot: -15 + j * 3 };
});

// the anchor keeps the card's own aspect (lime ring stays whole): shrink its 2x2 footprint to that aspect, centred
{ const a = (CW + 2 * RING) / (CH + 2 * RING); const o = B[0]; const h = Math.min(o.h, o.w / a), w = h * a; B[0] = { ...o, x: o.x + (o.w - w) / 2, y: o.y + (o.h - h) / 2, w, h }; }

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

export const Mosaic: React.FC<{ n: number; hi: number; rev?: boolean }> = ({ n, hi, rev }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  // tile i shows native cell cell(i); tile 0 = highlighted cell `hi`
  const cell = (i: number) => (i === 0 ? hi : i === hi ? 0 : i);
  const baseFade = interpolate(f, [14, 24], [1, 0], clamp);
  const pillOp = interpolate(f, [4, 14], [0, 1], clamp);
  const tiles = Array.from({ length: 12 }, (_, i) => i);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: OX, top: 0, opacity: baseFade }}><Shot file={file} /></div>
      {tiles.map((i) => {
        const c = cell(i);
        const col = c % 4, row = (c / 4) | 0;
        const ring = i === 0 ? RING : 0;
        const src = { x: COLS[col] - ring, y: ROWS[row] - ring, w: CW + 2 * ring, h: CH + 2 * ring };
        const base: Box = { x: OX + src.x * K, y: src.y * K, w: src.w * K, h: src.h * K, rot: 0 };
        const st = (rev ? 11 - i : i) * 1.3;
        const v = acc(f, base, [
          { at: [14 + st, 44 + st], to: B[i] },
          { at: [84 + st, 114 + st], to: C[i] },
        ]);
        const s = Math.max(v.w / src.w, v.h / src.h);
        const hue = i === 0;
        return (
          <div key={i} style={{ position: 'absolute', left: v.x, top: v.y, width: v.w, height: v.h, transform: `rotate(${v.rot}deg)`, borderRadius: 22, overflow: 'hidden', zIndex: 10 + (hue ? 5 : 0), boxShadow: hue ? undefined : '0 10px 28px rgba(0,0,0,.5)' }}>
            <div style={{ position: 'absolute', left: (v.w - src.w * s) / 2, top: (v.h - src.h * s) / 2 }}>
              <Crop file={file} x={src.x} y={src.y} w={src.w} h={src.h} k={s} />
            </div>
          </div>
        );
      })}
      <Pill n={n} op={pillOp} />
    </AbsoluteFill>
  );
};
