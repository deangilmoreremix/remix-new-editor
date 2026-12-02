// smear-multiples (rhythm) ported from demos/rhythm/smear-multiples. Kept (all tuned): body position is the pure function posAt(f) = 12f inOut-cubic to a 3% over-shoot
// (27px of 900) then a 6f out-cubic settle; ghost k renders posAt(f - k*2) (4 ghosts, opacity .45/.30/.18/.09, full sharp copies, no blur/stretch), gated by speed
// v = |posAt(f)-posAt(f-1)| over [25,60] px/f; 3f converge (ghost delay x (1-cv), opacity out) right before landing; the move is 900px; true stillness after the settle.
// Changed: grey placeholder Card -> the REAL lime-highlighted tool card cut from the step's real screenshot (the protagonist), dashed slots in lime, the dim
// backdrop is the same real screenshot. Added a lift (native card position -> left slot, 14f outCubic, ghost-free) and a 24f longer hold so the full
// real step screen is read first; the smear then starts at f49 (demo f25). The legs alternate direction between the two steps (dir).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, Pill, Shot, K, OX, clamp, stepFile } from './common';

const MOVE0 = 49;          // demo 25 + 24
const MOVE1 = MOVE0 + 12;  // 61 landing at the over-shoot
const SETTLE = MOVE1 + 6;  // 67
const OVER = 27, DIST = 900, KS = 1.7;
const GHOST_OPS = [0.45, 0.3, 0.18, 0.09];

export const Smear: React.FC<{ n: number; card: { x: number; y: number; w: number; h: number }; dir: 1 | -1 }> = ({ n, card, dir }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  const w = card.w * KS, h = card.h * KS;
  const XA = dir === 1 ? 200 : 200 + DIST; // start slot left edge
  const Y = (1080 - h) / 2;
  // offset along the leg: 0..DIST (+OVER)
  const legAt = (g: number): number =>
    g < MOVE1
      ? interpolate(g, [MOVE0, MOVE1], [0, DIST + OVER], { easing: Easing.inOut(Easing.cubic), ...clamp })
      : interpolate(g, [MOVE1, SETTLE], [DIST + OVER, DIST], { easing: Easing.out(Easing.cubic), ...clamp });
  const posAt = (g: number) => XA + dir * legAt(g);
  const speed = Math.abs(legAt(f) - legAt(f - 1));
  const gate = interpolate(speed, [25, 60], [0, 1], clamp);
  const cv = interpolate(f, [MOVE1 - 2, MOVE1 + 1], [0, 1], { easing: Easing.out(Easing.quad), ...clamp });
  const convFade = f >= MOVE1 - 2 ? 1 - cv : 0;

  const lift = interpolate(f, [12, 26], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const nx = OX + card.x * K, ny = card.y * K;
  const bodyK = K + (KS - K) * lift;
  const bodyLeft = f < MOVE0 ? nx + (XA - nx) * lift : posAt(f);
  const bodyTop = ny + (Y - ny) * lift;
  const dim = 1 - 0.78 * lift;
  const pillOp = interpolate(f, [4, 14], [0, 1], clamp);
  const slot = (x: number) => (
    <div style={{ position: 'absolute', left: x - 20, top: Y - 20, width: w + 40, height: h + 40, border: `3px dashed ${BRAND.lime}`, borderRadius: 26, boxSizing: 'border-box', opacity: lift * 0.55 }} />
  );
  const cardEl = (kk: number) => <Crop file={file} x={card.x} y={card.y} w={card.w} h={card.h} k={kk} r={20} />;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: OX, top: 0, filter: `brightness(${dim}) blur(${lift * 7}px)` }}><Shot file={file} /></div>
      {slot(XA)}{slot(XA + dir * DIST)}
      {GHOST_OPS.map((op, i) => {
        const k = i + 1;
        const gx = posAt(f - k * 2 * (1 - cv));
        const o = op * Math.max(gate, convFade) * (f >= MOVE0 ? 1 : 0);
        if (o <= 0.001) return null;
        return <div key={k} style={{ position: 'absolute', left: gx, top: Y, opacity: o }}>{cardEl(KS)}</div>;
      })}
      <div style={{ position: 'absolute', left: bodyLeft, top: bodyTop, boxShadow: `0 0 0 0 transparent, 0 18px 50px rgba(0,0,0,.55)`, borderRadius: 20 }}>{cardEl(bodyK)}</div>
      <Pill n={n} op={pillOp} />
    </AbsoluteFill>
  );
};
