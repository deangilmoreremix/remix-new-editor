// space-camera-moves, form C drone-dive-landing (step 3). Kept: ONE p drives rotateX 72->0, scale and translate; transform-origin pinned on the hero control;
// hold 20f, dive 25f ease-in(cubic) eating 82% of the travel, air-cushion 20f ease-out(poly 5) for the last 18%; ground soft-shadow dries as it lands.
// Changed: surface = the real search-for-a-business screenshot, hero = the highlighted "find a local business" pill (page 223,431), landing scale 1.6 (texture cap);
// the dive is followed (after a landing hold) by a plain cross-fade to a real crop of the right-hand column. No CameraMotionBlur (package not installed): a CSS blur
// proportional to the dive speed stands in for it.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, CL, ChapterPill, F_BIZ, Shot, Stage } from './common';

const HERO = { x: 223, y: 431 };
const D0 = 20, D1 = 45, L1 = 65, SHARE = 0.82, XF = 100;

export const Dive: React.FC = () => {
  const f = useCurrentFrame();
  const pD = interpolate(f, [D0, D1], [0, SHARE], { ...CL, easing: Easing.in(Easing.cubic) });
  const pL = interpolate(f, [D1, L1], [0, 1 - SHARE], { ...CL, easing: Easing.out(Easing.poly(5)) });
  const p = f < D1 ? pD : SHARE + pL;
  const rot = interpolate(p, [0, 1], [72, 0]);
  const sc = interpolate(p, [0, 1], [0.5, 1.6]);
  const tx = interpolate(p, [0, 1], [489, 620 - HERO.x]);
  const ty = interpolate(p, [0, 1], [119, 400 - HERO.y]);
  const shO = interpolate(p, [0, 0.8], [0.4, 0], CL);
  const speed = f > D0 && f < L1 ? Math.abs(interpolate(f, [D0, D1, L1], [0, 1, 0.1], CL)) : 0;
  const a = interpolate(f, [XF, XF + 10], [1, 0], CL), b = interpolate(f, [XF, XF + 10], [0, 1], CL);
  const k2 = interpolate(f, [XF, 177], [1.75, 1.88], CL);
  return (
    <Stage bg={<Backdrop t={0.34 + f / 600} op={0.95} />}>
      <div style={{ position: 'absolute', inset: 0, opacity: a, filter: `blur(${speed * 2.2}px)` }}>
        <div style={{ position: 'absolute', left: 960 - 520 * (0.6 + sc * 0.4), top: 700, width: 1040 * (0.6 + sc * 0.4), height: 300, borderRadius: '50%', background: 'radial-gradient(ellipse at center, rgba(217,255,0,0.28) 0%, rgba(0,0,0,0) 68%)', opacity: shO, filter: 'blur(18px)' }} />
        <div style={{ position: 'absolute', inset: 0, perspective: 1400 }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, transformOrigin: `${HERO.x}px ${HERO.y}px`, transform: `translate(${tx}px, ${ty}px) rotateX(${rot}deg) scale(${sc})`, borderRadius: 14, overflow: 'hidden', boxShadow: `0 0 0 ${2 / sc}px ${BRAND.lime}77` }}><Shot file={F_BIZ} /></div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 960 - (396 * k2) / 2, top: 540 - (460 * k2) / 2, opacity: b, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}66` }}>
        <Shot file={F_BIZ} x={995} y={234} w={396} h={460} k={k2} />
      </div>
      <ChapterPill n={3} at={4} />
    </Stage>
  );
};
