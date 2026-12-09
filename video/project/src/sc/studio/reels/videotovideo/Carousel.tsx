// avatar-bracket-carousel (ui-entrance, reused in a NEW form), ported from demos/ui-entrance/avatar-bracket-carousel/AvatarBracketCarousel.tsx.
// Kept (all tuned): 156 f timeline, SWITCHES 0.24/0.46/0.68, pos = sum of three E.spring(k, .25) windows 0.14 wide (continuous position), distance-driven scale max(.5, 1-d*.38) / opacity max(0, 1-d*.62) / blur min(3, d*2.4),
// entrance stagger 0.02+k*.03 over 0.1, the 4 corner paths with 4 stroke, bracket breath = min(1, sum sin(seg(.1)*PI)) * .07, step distance larger than the item so neighbours do not bite.
// Changed (form): the first-15 reels ran a vertical queue of round face avatars beside a screenshot. Here the slot is a big landscape bracket in the middle of the frame, the queue runs HORIZONTALLY (axis x) or as a vertical stack of wide strips (axis y),
// and the queue items are real rectangular crops of the studio screenshot (no emoji, no avatars, no labels: the step pill carries the words). Bracket corners are stretched to the box (non-scaling stroke), lime.
// The 156 f demo timeline plays 1:1 (chapter = 11 beats = 162 f), then true stillness.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Backdrop, Crop, Pill, Rect, stepFile } from './common';

const DEMO = 156, SWITCHES = [0.24, 0.46, 0.68];
const CORNERS = ['M4,26 L4,4 L26,4', 'M66,4 L88,4 L88,26', 'M88,66 L88,88 L66,88', 'M26,88 L4,88 L4,66'];

export const Carousel: React.FC<{ n: number; file?: string; rects: Rect[]; k: number; axis: 'x' | 'y'; step: number; pad?: number; cy?: number }> = ({ n, file = stepFile(n), rects, k, axis, step, pad = 30, cy = 570 }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / DEMO);
  let pos = 0, breath = 0;
  SWITCHES.forEach((s0) => { pos += seg(t, s0, s0 + 0.14, (x) => E.spring(x, 0.25)); breath += Math.sin(seg(t, s0, s0 + 0.1) * Math.PI); });
  const iw = rects[0].w * k, ih = rects[0].h * k;
  const bw = iw + pad * 2, bh = ih + pad * 2;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <Backdrop file={file} b={0.17} />
      <div style={{ position: 'absolute', left: 960, top: cy, width: 0, height: 0 }}>
        {rects.map((r, q) => {
          const d = Math.abs(q - pos);
          const off = (q - pos) * step;
          return (
            <div key={q} style={{ position: 'absolute', left: -iw / 2, top: -ih / 2, zIndex: 10 - Math.round(d * 3), transform: `translate(${axis === 'x' ? off : 0}px, ${axis === 'y' ? off : 0}px) scale(${Math.max(0.5, 1 - d * 0.38)})`, opacity: Math.max(0, 1 - d * 0.62) * seg(t, 0.02 + q * 0.03, 0.12 + q * 0.03), filter: `blur(${Math.min(3, d * 2.4)}px)`, boxShadow: '0 20px 60px rgba(0,0,0,.6)', borderRadius: 20, overflow: 'hidden' }}>
              <Crop file={file} rect={r} k={k} radius={20} />
            </div>
          );
        })}
        <div style={{ position: 'absolute', left: -bw / 2, top: -bh / 2, width: bw, height: bh, zIndex: 30, transform: `scale(${1 + Math.min(1, breath) * 0.07})` }}>
          <svg width={bw} height={bh} viewBox="0 0 92 92" preserveAspectRatio="none" style={{ overflow: 'visible', filter: `drop-shadow(0 0 14px ${BRAND.lime}bb)` }}>
            {CORNERS.map((dd, i) => <path key={i} d={dd} fill="none" stroke={BRAND.lime} strokeWidth={7} strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
          </svg>
        </div>
      </div>
      <Pill n={n} op={seg(t, 0.02, 0.1)} />
    </AbsoluteFill>
  );
};
