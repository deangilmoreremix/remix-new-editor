// cel-flash-stomp (demos/typography/cel-flash-stomp/CelFlashStomp.tsx). Kept: words hard-cut at 0/30/60f, stomp 6f (scale 1.18->0.98 Easing.out(poly5) over 4f, ->1 over 2f),
// rotate +2.5/-2.5/0 deg, background layer (empty, nothing in it) flips every 2f for 6f after landing while the text layer stays still, last word flash 8f with wider contrast,
// tagline bar fades in 14f at the end of the last flash, final hold >= 45f. Changed: skin + indigo flash pair (the earlier reel used lime-dark), words = studio name + smartvid.app.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';

const LAND = 6;
const WORDS = [
  { text: 'VIDEO', start: 0, end: 30, rot: 2.5, flashLen: 6, dark: '#1d2260', size: 330 },
  { text: 'TOOLS', start: 30, end: 60, rot: -2.5, flashLen: 6, dark: '#1d2260', size: 330 },
  { text: 'smartvid.app', start: 60, end: 9999, rot: 0, flashLen: 8, dark: '#3a41b8', size: 220 },
];
export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const w = WORDS.find((x) => f >= x.start && f < x.end)!;
  const t = f - w.start;
  const scale = t < 4 ? interpolate(t, [0, 4], [1.18, 0.98], { extrapolateRight: 'clamp', easing: Easing.out(Easing.poly(5)) }) : interpolate(t, [4, LAND], [0.98, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const ft = t - LAND;
  const bg = ft >= 0 && ft < w.flashLen && Math.floor(ft / 2) % 2 === 0 ? w.dark : BRAND.bg;
  const labelOp = interpolate(f, [66, 80], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 120, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: w.size, color: '#fff', letterSpacing: -4, transform: `scale(${scale}) rotate(${w.rot}deg)`, textShadow: '0 0 60px rgba(120,130,255,0.55)' }}>{w.text}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 108, background: BRAND.lime, opacity: labelOp, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 48, color: '#05070b' }}>Every creative tool, one place.</div>
    </div>
  );
};
