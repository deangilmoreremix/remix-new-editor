import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BG, CL, LIME, Pill, Win } from './common';

// card-stack (ui-entrance), ported from demos/ui-entrance/card-stack/CardStack.tsx. REUSED, in a different form from the first reels (which fanned 8 tiles up from the bottom
// and re-assembled them): here the cards are 8 different real crops of the step, they arrive from a SIDE or from ABOVE and fan around a pivot on the opposite side,
// and the hero card (the crop holding the lime highlight) then opens up into the full step image / panel.
// Kept (all tuned): N=8, t=frame/126, entry seg(t,0.02+i*0.033,+0.3) -> E.spring(inT,0.3) travel, opacity min(1,inT*4), ONE fan clock seg(t,0.55,0.8,inOutCubic),
// rot = k*8deg, offset k*34 design px (x4), tz = -10|k| (x4), perspective 900 (x4), zIndex 20-|k*2|, k=i-3.5, rotation pivot 130% / -30% away from the card (demo 50% 130%).
// Changed: travel direction and pivot side (right/left/top), card content (crops, 760x380 css px shown 640x320), added expand phase f106->130 (bezier .45,0,.2,1):
// the hero crop window and box animate into the final window while the other cards fade, the chapter then rests >= 18 f on a real, sharp frame.
export type Dir = 'right' | 'left' | 'top';
export type Pt = [number, number];
type Win4 = [number, number, number, number];
const PERSP = 3600, N = 8, SC = 4, DEMO = 126, E0 = 106, E1 = 130;

export const Fan: React.FC<{ i: number; file: string; dir: Dir; crops: Pt[]; cw?: number; ch?: number; cropW?: number; cropH?: number; end: Win4; endK: number }> = ({ i, file, dir, crops, cw = 640, ch = 320, cropW = 760, cropH = 380, end, endK }) => {
  const f = useCurrentFrame();
  const t = f / DEMO;
  const fan = seg(t, 0.55, 0.8, E.inOutCubic);
  const p = interpolate(f, [E0, E1], [0, 1], { ...CL, easing: Easing.bezier(0.45, 0, 0.2, 1) });
  const origin = dir === 'right' ? '-25% 50%' : dir === 'left' ? '125% 50%' : '50% -30%';
  // vector from the pivot to the card centre (used to place the hero during the expand)
  const v = dir === 'right' ? { x: 0.75 * cw, y: 0 } : dir === 'left' ? { x: -0.75 * cw, y: 0 } : { x: 0, y: 0.8 * ch };
  const cx = 960, cy = 540;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', perspective: PERSP }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(60% 60% at 50% 50%, rgba(217,255,0,0.06), transparent)' }} />
      {crops.map(([x, y], n) => {
        const hero = n === 4;
        const inT = seg(t, 0.02 + n * 0.033, 0.02 + n * 0.033 + 0.3);
        const k = n - (N - 1) / 2;
        const rot = k * 8 * fan, off = k * 34 * SC * fan * 0, tz = -10 * SC * Math.abs(k) * fan;
        const trav = lerp(E.spring(inT, 0.3), 1700, 0);
        const travT = lerp(E.spring(inT, 0.3), 1300, 0);
        const tx = dir === 'right' ? trav : dir === 'left' ? -trav : 0;
        const ty = dir === 'top' ? -travT : 0;
        void off;
        const op = Math.min(1, inT * 4);
        if (hero && p > 0) {
          const th = (rot * Math.PI) / 180;
          const dx = Math.cos(th) * v.x - Math.sin(th) * v.y - v.x, dy = Math.sin(th) * v.x + Math.cos(th) * v.y - v.y;
          const hx0 = cx + dx, hy0 = cy + dy;
          const ex = end[0], ey = end[1], ew = end[2], eh = end[3];
          const bw = lerp(p, cw, ew * endK), bh = lerp(p, ch, eh * endK);
          const wx = lerp(p, x, ex), wy = lerp(p, y, ey), ww = lerp(p, cropW, ew), wh = lerp(p, cropH, eh);
          const bx = lerp(p, hx0, 960), by = lerp(p, hy0, 540);
          return (
            <div key={n} style={{ position: 'absolute', left: bx - bw / 2, top: by - bh / 2, width: bw, height: bh, zIndex: 60, transform: `rotate(${rot * (1 - p)}deg)`, borderRadius: 14 * (1 - p), overflow: 'hidden', boxShadow: `0 0 0 ${3 * (1 - p)}px ${LIME}, 0 ${12 * SC * (1 - p)}px ${34 * SC * (1 - p)}px rgba(0,0,0,.5)` }}>
              <Win file={file} x={wx} y={wy} w={ww} h={wh} k={bw / ww} />
            </div>
          );
        }
        return (
          <div key={n} style={{ position: 'absolute', left: cx - cw / 2, top: cy - ch / 2, width: cw, height: ch, transformOrigin: origin, borderRadius: 14, overflow: 'hidden', boxShadow: `0 ${12 * SC}px ${34 * SC}px rgba(0,0,0,.5), 0 0 0 2px rgba(217,255,0,${hero ? 0.9 : 0.3})`, transform: `translate3d(${tx}px,${ty}px,${tz}px) rotate(${rot}deg)`, opacity: op * (1 - Math.min(1, p * 1.5)), zIndex: 20 - Math.abs(k * 2) }}>
            <Win file={file} x={x} y={y} w={cropW} h={cropH} k={cw / cropW} />
          </div>
        );
      })}
      <Pill i={i} from={104} />
    </AbsoluteFill>
  );
};

// crop origins (page css px, window 760x380); index 4 is the hero and holds the lime highlight (rects measured from the stills)
export const CHOOSING: Pt[] = [[90, 50], [680, 50], [90, 150], [680, 300], [190, 250], [680, 520], [90, 520], [400, 100]];
export const QUEUE: Pt[] = [[90, 80], [680, 80], [90, 360], [400, 500], [680, 250], [680, 520], [90, 520], [300, 200]];
export const PUBLISH: Pt[] = [[130, 45], [560, 45], [130, 200], [560, 200], [250, 370], [130, 500], [560, 500], [300, 130]];
