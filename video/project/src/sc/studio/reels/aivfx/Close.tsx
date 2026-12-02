// slam-entrance-moves, form A kanada-perspective-snap (close; single slam, card says <= 2 per film).
// Kept: container perspective 300 -> 1500 px, card rotate3d(.5,1,.1) 58 -> 0 + scale 1.7 -> 1 + translateX -700 -> 0 over 18 f out-cubic; rotateY overshoot to +5 deg 14-18 then back to 0 over 18-22 (out-cubic)
// = the "snap"; 6 px seeded shake 18-21 f; long skew shadow collapses to a normal one 18-22 f; blur 2 px only while flying; still >= 45 f afterwards.
// Changed: the card is the real overview screenshot (k .55); wordmark "smartvid.app" and the line "Every creative tool, one place." fade in after the snap (copy from the allowed strings).
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Shot, h } from './common';

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, 18], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const persp = interpolate(p, [0, 1], [300, 1500]), ang = interpolate(p, [0, 1], [58, 0]), sc = interpolate(p, [0, 1], [1.7, 1]), tx = interpolate(p, [0, 1], [-700, 0]);
  const rotY = f < 18 ? interpolate(f, [14, 18], [0, 5], CL) : interpolate(f, [18, 22], [5, 0], { ...CL, easing: Easing.out(Easing.cubic) });
  const amp = f >= 18 ? interpolate(f, [18, 21], [6, 0], CL) : 0;
  const sx = amp * (h(f * 7 + 1) * 2 - 1), sy = amp * (h(f * 13 + 2) * 2 - 1);
  const so = f < 18 ? interpolate(p, [0, 1], [1, 0.35]) : interpolate(f, [18, 22], [0.35, 0], { ...CL, easing: Easing.out(Easing.quad) });
  const blur = f < 18 ? 2 : 0;
  const K = 0.55, CW = 1440 * K, CH = 900 * K;
  const o = (a: number, b: number) => interpolate(f, [a, b], [0, 1], { ...CL, easing: Easing.out(Easing.quad) });
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: sx, top: sy, width: 1920, height: 1080 }}>
        <div style={{ position: 'absolute', left: (1920 - CW) / 2, top: 70, perspective: `${persp}px`, perspectiveOrigin: '30% 50%' }}>
          <div style={{ transform: `translateX(${tx}px) scale(${sc}) rotate3d(0.5, 1, 0.1, ${ang}deg) rotateY(${rotY}deg)`, transformOrigin: '20% 50%', filter: `drop-shadow(${so * 70}px ${8 + so * 44}px ${14 + so * 22}px rgba(0,0,0,${0.3 + so * 0.2}))${blur ? ` blur(${blur}px)` : ''}` }}>
            <div style={{ borderRadius: 20, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}88, 0 0 40px ${BRAND.lime}33` }}><Shot file="overview" k={K} /></div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 650, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 112, color: '#fff', letterSpacing: -2, opacity: o(30, 44), transform: `translateY(${(1 - o(30, 44)) * 16}px)` }}>smartvid.app</div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 800, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 800, fontSize: 40, color: BRAND.lime, letterSpacing: 3, opacity: o(48, 62) }}>Every creative tool, one place.</div>
      </div>
    </div>
  );
};
