import React from 'react';
import { interpolate, useCurrentFrame, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { CL, Full, Pill, SANS, Win } from './kit';

// type-and-filter, grid-of-real-crops variant: six crops of the same screenshot form the grid, the step label is typed at 3 f/char
// (caret steady while typing, blinking after), an 11 f breath, non-target cards leave in reading order (0.8 f stagger, 5 f fade + 8px sink),
// the target slides 10 f on bezier(.35,0,.2,1) with a sin lift to the first slot, double lime ripple click, 16 f push, flash-cut into the detail view.
const CW = 560, CH = 320, GAP = 40, GX = 80, GY = 250;
const slot = (i: number) => [GX + (i % 3) * (CW + GAP), GY + Math.floor(i / 3) * (CH + GAP)] as const;
export type Region = [number, number, number]; // x, y, width (CSS px); height = width / 1.75

export const Filter: React.FC<{ file: string; n: number; label: string; regions: Region[]; ti: number; detail: [number, number, number] }> = ({ file, n, label, regions, ti, detail }) => {
  const f = useCurrentFrame();
  const TYPE0 = 16, TYPE1 = TYPE0 + 3 * label.length;
  const FILT = TYPE1 + 11, SLIDE = FILT + 8, CLICK = SLIDE + 18, PUSH = CLICK + 8, SWAP = PUSH + 16;
  const [tx, ty] = slot(ti);
  const [hx, hy] = slot(0);

  if (f >= SWAP) {
    const k = interpolate(f, [SWAP, SWAP + 24], [1, 1.03], { ...CL, easing: Easing.out(Easing.cubic) });
    const fl = interpolate(f, [SWAP, SWAP + 5], [0.9, 0], CL);
    return (
      <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden' }}>
        <Full file={file} cx={detail[0]} cy={detail[1]} s={detail[2] * k} />
        <Pill n={n} label={label} />
        <div style={{ position: 'absolute', inset: 0, background: '#f6ffc4', opacity: fl }} />
      </div>
    );
  }

  const nChar = Math.max(0, Math.min(label.length, Math.floor((f - TYPE0) / 3) + 1));
  const typing = f >= TYPE0 && f < TYPE1;
  const caret = f < TYPE0 ? 1 : typing ? 1 : f > CLICK + 1 ? 0 : Math.floor((f - TYPE1) / 8) % 2 === 0 ? 1 : 0;

  const cards = regions.map((r, i) => {
    const pop = interpolate(f, [i * 2, i * 2 + 8], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
    let [x, y] = slot(i);
    let op = pop, sink = (1 - pop) * 14, sc = 1, lift = 0;
    let isT = i === ti;
    if (!isT) {
      const order = i - (i > ti ? 1 : 0);
      const o = interpolate(f, [FILT + order * 0.8, FILT + order * 0.8 + 5], [0, 1], CL);
      op *= 1 - o; sink += o * 8;
    } else {
      const p = interpolate(f, [SLIDE, SLIDE + 10], [0, 1], { ...CL, easing: Easing.bezier(0.35, 0, 0.2, 1) });
      x = tx + (hx - tx) * p; y = ty + (hy - ty) * p;
      lift = Math.sin(p * Math.PI); sc = 1 + 0.02 * lift;
    }
    const hot = isT && f >= FILT;
    return (
      <div key={i} style={{ position: 'absolute', left: x, top: y, opacity: op, transform: `translateY(${sink}px) scale(${sc})`, zIndex: isT ? 5 : 1 }}>
        <Win file={file} x={r[0]} y={r[1]} s={CW / r[2]} w={CW} h={CH} style={{ borderRadius: 24, border: hot ? `3px solid ${BRAND.lime}` : '2px solid rgba(255,255,255,.14)', boxShadow: hot ? `0 0 ${34 + lift * 30}px ${BRAND.lime}66, 0 ${18 + lift * 26}px ${40 + lift * 30}px rgba(0,0,0,.6)` : '0 12px 30px rgba(0,0,0,.4)', background: BRAND.bg }} />
      </div>
    );
  });

  // click ripple: two concentric lime rings (3 f apart, 10 f each, radius 14 -> 54 / 78 in 1.9x px)
  const cx = hx + CW / 2, cy = hy + CH / 2;
  const ring = (d: number, r1: number) => {
    const p = interpolate(f, [CLICK + d, CLICK + d + 10], [0, 1], CL);
    return p > 0 && p < 1 ? <div style={{ position: 'absolute', left: cx - (14 + (r1 - 14) * p) * 1.9, top: cy - (14 + (r1 - 14) * p) * 1.9, width: (14 + (r1 - 14) * p) * 3.8, height: (14 + (r1 - 14) * p) * 3.8, borderRadius: 999, border: `4px solid ${BRAND.lime}`, opacity: 1 - p }} /> : null;
  };
  const push = interpolate(f, [PUSH, SWAP], [1, 2.2], { ...CL, easing: Easing.in(Easing.cubic) });
  const flash = interpolate(f, [SWAP - 5, SWAP], [0, 0.9], CL);
  const capO = interpolate(f, [PUSH, PUSH + 6], [1, 0], CL);

  return (
    <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transformOrigin: `${cx}px ${cy}px`, transform: `scale(${push})` }}>
        <div style={{ position: 'absolute', left: 560, top: 70, width: 800, height: 100, borderRadius: 999, background: 'rgba(5,7,11,.9)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}44`, display: 'flex', alignItems: 'center', padding: '0 44px', fontFamily: SANS, fontWeight: 900, fontSize: 52, color: '#fff', opacity: capO }}>
          {label.slice(0, nChar)}<span style={{ display: 'inline-block', width: 5, height: 56, marginLeft: 6, background: BRAND.lime, opacity: caret }} />
        </div>
        {cards}
        {ring(0, 54)}{ring(3, 78)}
      </div>
      <div style={{ position: 'absolute', inset: 0, background: '#f6ffc4', opacity: flash }} />
    </div>
  );
};
