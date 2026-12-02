// fracture ported from demos/opening/fracture/Fracture.tsx (design grid 480x270, shown x4: every px value x4, perspective 900 -> 3600).
// Kept: 5x5 tiles, seeded rand(seed) poses (dx/dy/dz, rx/ry/rz), Manhattan ripple delay (|r-2|+|c-2|)*0.045, 0.34 inOutCubic in, opacity min(1,tin*2.5)
// with no exit fade, exit window 0.70+delay*0.5 .. +0.18 inCubic along atan2 away-from-centre direction (+-0.8 jitter), 620-880 px travel x4, label 0.42-0.52 in / 0.70-0.78 out.
// Surface: the tiles are the real Open-the-studio screenshot. Time: tuned 156 f timeline kept, only the hold (u 0.6-0.7) is stretched to >= 30 f.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { E, rand, seg } from '../../../Motion';
import { BG, IMG_X, IMG_Y, LIME, Pill, Shot } from './common';
import { BRAND } from '../../../beat';

const N = 5;
const X = 4;
const TILES = Array.from({ length: N * N }, (_, seed) => {
  const r = Math.floor(seed / N);
  const c = seed % N;
  const ang = r === 2 && c === 2 ? rand(seed + 300) * Math.PI * 2 : Math.atan2(r - 2 + (rand(seed + 310) - 0.5) * 0.8, c - 2 + (rand(seed + 320) - 0.5) * 0.8);
  return {
    r, c,
    dx: (rand(seed) - 0.5) * 900 * X, dy: (rand(seed + 50) - 0.5) * 600 * X, dz: (rand(seed + 100) - 0.3) * 700 * X,
    rx: (rand(seed + 150) - 0.5) * 360, ry: (rand(seed + 200) - 0.5) * 360, rz: (rand(seed + 250) - 0.5) * 360,
    exX: Math.cos(ang) * (620 + rand(seed + 330) * 260) * X, exY: Math.sin(ang) * (470 + rand(seed + 340) * 220) * X, exR: (rand(seed + 350) - 0.5) * 300,
    delay: (Math.abs(r - 2) + Math.abs(c - 2)) * 0.045,
  };
});

export const OpenReel: React.FC<{ f: number; D: number }> = ({ f, D }) => {
  const IN = 94; // 0.6 * 156
  const OUT = 47; // 0.3 * 156
  const H = D - IN - OUT;
  const t = f < IN ? f / 156 : f < IN + H ? 0.6 + ((f - IN) / H) * 0.1 : 0.7 + ((f - IN - H) / OUT) * 0.3;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: 900 * X }}>
        <div style={{ position: 'absolute', left: IMG_X, top: IMG_Y, width: 1440, height: 900, transformStyle: 'preserve-3d' }}>
          {TILES.map((tl, i) => {
            const tin = seg(t, tl.delay, tl.delay + 0.34, E.inOutCubic);
            const tout = seg(t, 0.7 + tl.delay * 0.5, 0.7 + tl.delay * 0.5 + 0.18, E.inCubic);
            const inv = 1 - tin;
            return (
              <div key={i} style={{ position: 'absolute', left: `${tl.c * 20}%`, top: `${tl.r * 20}%`, width: 'calc(20% + 1px)', height: 'calc(20% + 1px)', overflow: 'hidden', opacity: Math.min(1, tin * 2.5),
                transform: `translate3d(${tl.dx * inv + tl.exX * tout}px,${tl.dy * inv + tl.exY * tout}px,${tl.dz * inv}px) rotateX(${tl.rx * inv}deg) rotateY(${tl.ry * inv}deg) rotateZ(${tl.rz * inv + tl.exR * tout}deg)` }}>
                <Shot file="overview" style={{ position: 'absolute', left: -tl.c * 288, top: -tl.r * 180 }} />
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 36, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 56, letterSpacing: 2, color: LIME, opacity: seg(t, 0.42, 0.52) - seg(t, 0.7, 0.78), textShadow: `0 0 30px ${LIME}66` }}>Avatar Studio</div>
      <Pill step={0} f={f} a={IN - 14} b={IN - 4} c={IN + H} d={IN + H + 8} />
    </AbsoluteFill>
  );
};
