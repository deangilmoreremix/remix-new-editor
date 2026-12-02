// cel-flash-stomp (typography). Ported from demos/typography/cel-flash-stomp: ~30f per word hard cuts; 6f stomp scale
// 1.18 -> 0.98 (out poly5) -> 1 with alternating rotate +2.5/-2.5/0 deg; background (empty layer only) flashes between two
// plain colors every 2f for 6f after landing while the text layer stays still; last word flash 8f with wider contrast,
// tagline bar fades in 14f from the same frame as the end of that flash; final hold >= 45f.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';

const LAND = 6;
const WORDS = [
  { text: 'EFFECTS', start: 0, end: 30, rot: 2.5, flashLen: 6, dark: '#2c3700', size: 300 },
  { text: 'STUDIO', start: 30, end: 59, rot: -2.5, flashLen: 6, dark: '#2c3700', size: 300 },
  { text: 'smartvid.app', start: 59, end: 9999, rot: 0, flashLen: 8, dark: '#475700', size: 210 },
];

export const CloseReel: React.FC = () => {
  const f = useCurrentFrame();
  const w = WORDS.find((x) => f >= x.start && f < x.end)!;
  const t = f - w.start;
  const scale = t < 4
    ? interpolate(t, [0, 4], [1.18, 0.98], { extrapolateRight: 'clamp', easing: Easing.out(Easing.poly(5)) })
    : interpolate(t, [4, LAND], [0.98, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const ft = t - LAND;
  const flashing = ft >= 0 && ft < w.flashLen;
  const bg = flashing && Math.floor(ft / 2) % 2 === 0 ? w.dark : BRAND.bg;
  const labelOp = interpolate(f, [65, 79], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 120, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: w.size, color: '#fff', letterSpacing: -4, transform: `scale(${scale}) rotate(${w.rot}deg)`, textShadow: `0 0 50px ${BRAND.lime}55` }}>{w.text}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 108, background: BRAND.lime, opacity: labelOp, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 48, color: '#05070b' }}>Every creative tool, one place.</div>
    </div>
  );
};
