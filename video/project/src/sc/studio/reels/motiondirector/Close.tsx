// gradient-transition (transition, close) ported from demos/transition/gradient-transition/GradientTransition.tsx. t = f/179 (the tuned 180 f).
// Kept (all tuned): linear 40 -> 230 deg with HSL component lerp (seg 0-.4 inOutQuad), radial centre (28,66) -> (72,32)% radius 45 -> 85% (seg .33-.7), conic seven-stop ring from 0 -> 300 deg
// (seg .66-1), cross-fade windows .30-.38 and .63-.71 (0.08 wide), same colour stops.
// Changed: it is a background layer under the lockup, so per the card's known pit the whole layer is pulled to .78 opacity under a dark scrim and the demo's type pill is deleted;
// foreground is the wordmark (Motion Director), smartvid.app and the tagline, each held still well over 30 f.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { NAME, clamp } from './common';

const hsl = (h: number, s: number, l: number) => `hsl(${h},${s}%,${l}%)`;
type H3 = [number, number, number];
const mixH = (a: H3, b: H3, k: number): H3 => [lerp(k, a[0], b[0]), lerp(k, a[1], b[1]), lerp(k, a[2], b[2])];
const layer = (background: string, opacity: number): React.CSSProperties => ({ position: 'absolute', inset: 0, background, opacity });

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 179);
  const p1 = seg(t, 0, 0.4, E.inOutQuad);
  const l1c1 = mixH([340, 88, 60], [160, 78, 52], p1), l1c2 = mixH([265, 80, 52], [205, 92, 58], p1);
  const bg1 = `linear-gradient(${lerp(p1, 40, 230)}deg, ${hsl(...l1c1)}, ${hsl(...l1c2)})`;
  const p2 = seg(t, 0.33, 0.7, E.inOutQuad);
  const l2c1 = mixH([45, 95, 62], [285, 85, 58], p2), l2c2 = mixH([220, 60, 14], [230, 55, 10], p2);
  const bg2 = `radial-gradient(circle ${lerp(p2, 45, 85)}% at ${lerp(p2, 28, 72)}% ${lerp(p2, 66, 32)}%, ${hsl(...l2c1)}, ${hsl(...l2c2)})`;
  const p3 = seg(t, 0.66, 1, E.inOutQuad);
  const bg3 = `conic-gradient(from ${p3 * 300}deg at 50% 50%, hsl(0,85%,60%), hsl(60,85%,60%), hsl(120,75%,55%), hsl(180,80%,55%), hsl(240,85%,62%), hsl(300,85%,60%), hsl(0,85%,60%))`;
  const [w1, w2] = NAME.split(' ');
  const a = (s: number, e: number) => interpolate(f, [s, e], [0, 1], { ...clamp, easing: E.outCubic });
  return (
    <AbsoluteFill style={{ background: '#0a0b10', fontFamily: BRAND.font }}>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.78 }}>
        <div style={layer(bg1, 1 - seg(t, 0.3, 0.38))} />
        <div style={layer(bg2, seg(t, 0.3, 0.38) - seg(t, 0.63, 0.71))} />
        <div style={layer(bg3, seg(t, 0.63, 0.71))} />
      </div>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(5,7,11,0.62), rgba(5,7,11,0.3))' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 330, textAlign: 'center', opacity: a(14, 34), transform: `translateY(${(1 - a(14, 34)) * 30}px)` }}>
        <div style={{ fontWeight: 900, fontSize: 168, lineHeight: 1, letterSpacing: -4, color: '#fff', textShadow: '0 6px 40px rgba(0,0,0,0.5)' }}>{w1} <span style={{ color: BRAND.lime }}>{w2}</span></div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 566, textAlign: 'center', opacity: a(40, 58), fontWeight: 900, fontSize: 52, color: '#fff', letterSpacing: 1 }}>smartvid.app</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 650, textAlign: 'center', opacity: a(60, 78), fontWeight: 900, fontSize: 38, color: 'rgba(255,255,255,0.85)' }}>Every creative tool, one place.</div>
    </AbsoluteFill>
  );
};
