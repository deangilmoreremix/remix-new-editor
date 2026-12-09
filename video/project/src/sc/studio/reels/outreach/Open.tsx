// fracture ported from demos/opening/fracture/Fracture.tsx (design grid 480x270, poster here 1152x720 = x3.03: every px value x3.03, perspective 900 -> x3.03).
// Kept: 5x5 tiles, seeded rand(seed) poses (dx/dy/dz, rx/ry/rz), Manhattan ripple delay (|r-2|+|c-2|)*0.045, 0.34 inOutCubic in, opacity min(1,tin*2.5) with no exit fade,
// exit 0.70+delay*0.5 .. +0.18 inCubic along atan2 away-from-centre (+-0.8 jitter), 620-880 px travel, label 0.42-0.52 in / 0.70-0.78 out; tuned 156 f timeline, only the hold is stretched (>= 30 f).
// Variant (differs from the Avatar reel): poster is the Open-the-studio screenshot at 0.8 scale shifted up, tiles carry a lime neon outline while in flight, big lime studio name under the poster.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { E, rand, seg } from '../../../Motion';
import { BG, BRAND, LIME, Pill, STU, Shot } from './common';

const N = 5;
const X = 3.03;
const PW = 1152, PH = 720, PX = 384, PY = 110;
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

export const Open: React.FC<{ f: number; D: number }> = ({ f, D }) => {
  const IN = 94, OUT = 47;
  const H = D - IN - OUT;
  const t = f < IN ? f / 156 : f < IN + H ? 0.6 + ((f - IN) / H) * 0.1 : 0.7 + ((f - IN - H) / OUT) * 0.3;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: 900 * X }}>
        <div style={{ position: 'absolute', left: PX, top: PY, width: PW, height: PH, transformStyle: 'preserve-3d' }}>
          {TILES.map((tl, i) => {
            const tin = seg(t, tl.delay, tl.delay + 0.34, E.inOutCubic);
            const tout = seg(t, 0.7 + tl.delay * 0.5, 0.7 + tl.delay * 0.5 + 0.18, E.inCubic);
            const inv = 1 - tin;
            const glow = Math.max(inv, tout);
            return (
              <div key={i} style={{ position: 'absolute', left: `${tl.c * 20}%`, top: `${tl.r * 20}%`, width: 'calc(20% + 1px)', height: 'calc(20% + 1px)', overflow: 'hidden', opacity: Math.min(1, tin * 2.5), borderRadius: 6,
                boxShadow: `inset 0 0 0 3px rgba(217,255,0,${Math.min(1, glow * 1.4) * 0.95})`,
                transform: `translate3d(${tl.dx * inv + tl.exX * tout}px,${tl.dy * inv + tl.exY * tout}px,${tl.dz * inv}px) rotateX(${tl.rx * inv}deg) rotateY(${tl.ry * inv}deg) rotateZ(${tl.rz * inv + tl.exR * tout}deg)` }}>
                <Shot file="overview" style={{ position: 'absolute', left: -tl.c * (PW / 5), top: -tl.r * (PH / 5), transformOrigin: '0 0', transform: 'scale(0.8)' }} />
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 880, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 104, letterSpacing: 2, color: LIME, opacity: seg(t, 0.42, 0.52) - seg(t, 0.7, 0.78), textShadow: `0 0 36px ${LIME}77` }}>{STU.name}</div>
      <Pill step={0} f={f} a={IN - 14} b={IN - 4} c={IN + H} d={IN + H + 8} />
    </AbsoluteFill>
  );
};
