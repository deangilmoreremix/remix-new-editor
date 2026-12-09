// gradient-transition as the close hero (full 180f: linear -> radial -> conic, brand tones) with the studio wordmark, smartvid.app and tagline floating on a scrim.
// Wordmark lands by f34 and then holds still (>= 30f budget; ~140f here).
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, CL, NAME, Stage } from './common';

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const e = (a: number, b: number) => interpolate(f, [a, b], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const w = e(14, 34), u = e(40, 56), t = e(52, 68);
  return (
    <Stage bg={<><Backdrop t={f / 180} /><div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at center, rgba(5,7,11,0.62) 0%, rgba(5,7,11,0.25) 70%)' }} /></>}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28, fontFamily: BRAND.font, fontWeight: 900 }}>
        <div style={{ fontSize: 170, letterSpacing: -4, color: '#fff', opacity: w, transform: `translateY(${(1 - w) * 40}px)`, textShadow: `0 0 40px ${BRAND.lime}44` }}>{NAME}</div>
        <div style={{ fontSize: 44, color: BRAND.bg, background: BRAND.lime, padding: '10px 34px', borderRadius: 999, opacity: u, transform: `translateY(${(1 - u) * 20}px)`, boxShadow: `0 0 36px ${BRAND.lime}77` }}>smartvid.app</div>
        <div style={{ fontSize: 36, color: '#fff', opacity: t * 0.9, transform: `translateY(${(1 - t) * 16}px)` }}>Every creative tool, one place.</div>
      </div>
    </Stage>
  );
};
