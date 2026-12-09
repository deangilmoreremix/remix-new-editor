// space-camera-moves, form A exploded-view (step 2). Kept: perspective 1600, group scale + rotateX 18 / rotateY -12, preserve-3d; layers stagger 3f, 14f ease-out-back(1.7)
// out, reverse-order 12f ease-in back, 2f exponential shake (13px) on the last landing; depth cues = shadow that drops/blurs with z, plate dims 22%, far layers dim 28%.
// Changed: the 7 layers are REAL rectangular slices (CSS crops) of the url-discovery screenshot instead of a replica dashboard; the plate is the same screenshot dimmed.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, CL, ChapterPill, F_URL, Shot, Stage } from './common';

const EXPLODE = 24, ASSEMBLE = 90, STAGGER = 3, N = 7, CLOSE = ASSEMBLE + (N - 1) * STAGGER + 12;
type L = { x: number; y: number; w: number; h: number; z: number; order: number; r: number; glow?: boolean };
const LAYERS: L[] = [
  { x: 22, y: 45, w: 1396, h: 67, z: 260, order: 0, r: 12 },
  { x: 47, y: 122, w: 1346, h: 49, z: 190, order: 1, r: 12 },
  { x: 47, y: 180, w: 170, h: 32, z: 150, order: 2, r: 16 },
  { x: 47, y: 236, w: 918, h: 318, z: 320, order: 3, r: 14, glow: true },
  { x: 995, y: 234, w: 396, h: 351, z: 230, order: 4, r: 14 },
  { x: 995, y: 598, w: 396, h: 95, z: 110, order: 5, r: 14 },
  { x: 854, y: 588, w: 111, h: 34, z: 170, order: 6, r: 10 },
];

export const Exploded: React.FC = () => {
  const f = useCurrentFrame();
  const lp = (o: number) => {
    const out = interpolate(f, [EXPLODE + o * STAGGER, EXPLODE + o * STAGGER + 14], [0, 1], { ...CL, easing: Easing.out(Easing.back(1.7)) });
    const back = interpolate(f, [ASSEMBLE + (N - 1 - o) * STAGGER, ASSEMBLE + (N - 1 - o) * STAGGER + 12], [0, 1], { ...CL, easing: Easing.in(Easing.cubic) });
    return out * (1 - back);
  };
  const g = interpolate(f, [EXPLODE, EXPLODE + 24], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) }) * (1 - interpolate(f, [ASSEMBLE, CLOSE], [0, 1], { ...CL, easing: Easing.in(Easing.cubic) }));
  const since = f - CLOSE;
  const env = since >= 0 ? 13 * Math.exp(-since / 1.3) : 0;
  const shx = env * Math.sin(since * 3.3), shy = env * 0.7 * Math.sin(since * 4.7 + 1.1);
  return (
    <Stage bg={<Backdrop t={f / 180} op={0.9} />}>
      <div style={{ position: 'absolute', inset: 0, perspective: 1600, transform: `translate(${shx}px, ${shy}px)` }}>
        <div style={{ position: 'absolute', left: 240, top: 90, width: 1440, height: 900, transform: 'scale(1.0) rotateX(18deg) rotateY(-12deg)', transformOrigin: '50% 50%', transformStyle: 'preserve-3d' }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}55`, filter: `brightness(${1 - g * 0.22})` }}><Shot file={F_URL} /></div>
          {LAYERS.map((L, i) => { const p = Math.min(1, Math.max(0, lp(L.order))); if (p <= 0.01) return null;
            return <div key={'s' + i} style={{ position: 'absolute', left: L.x + L.z * 0.16 * p, top: L.y + L.z * 0.26 * p, width: L.w, height: L.h, borderRadius: L.r, background: 'rgba(0,0,0,0.45)', filter: `blur(${8 + L.z * 0.09 * p}px)`, opacity: 0.55 * p, transform: 'translateZ(2px)' }} />; })}
          {LAYERS.map((L, i) => { const p = lp(L.order), pc = Math.min(1, Math.max(0, p)); const bright = 1 - (1 - L.z / 320) * 0.28 * pc;
            return <div key={i} style={{ position: 'absolute', left: L.x, top: L.y, width: L.w, height: L.h, borderRadius: L.r, overflow: 'hidden', transform: `translateZ(${L.z * p}px)`, filter: `brightness(${bright})`, background: '#0b0b0b', boxShadow: pc > 0.02 ? `0 0 0 2px ${BRAND.lime}${L.glow ? 'cc' : '55'}, 0 ${10 + L.z * 0.1 * pc}px ${16 + L.z * 0.14 * pc}px rgba(0,0,0,0.4)` : 'none' }}><Shot file={F_URL} x={L.x} y={L.y} w={L.w} h={L.h} /></div>; })}
        </div>
      </div>
      <ChapterPill n={2} at={4} />
    </Stage>
  );
};
