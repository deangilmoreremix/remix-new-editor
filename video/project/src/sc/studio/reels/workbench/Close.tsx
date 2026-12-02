// gradient-transition (transition) as the closing background. Kept (tuned): three layers (linear / radial / conic), linear t 0-0.4 angle 40 -> 230 with HSL channel-wise colour-stop mixing,
// radial t 0.33-0.7 centre (28%,66%) -> (72%,32%) and radius 45% -> 85% with a near-black outer ring, conic t 0.66-1 `from` 0 -> 300deg (not a full turn), cross-fades 0.30-0.38 / 0.63-0.71
// (0.08 wide), segment easing inOutQuad, 180f timeline (12 beats here), background layer dimmed with a scrim under the foreground.
// Changed: palette -> brand lime/teal/navy (conic becomes a 3-colour loop lime -> green -> navy -> lime as the card recommends for branded work); the LINEAR/RADIAL/CONIC pill is removed;
// foreground = wordmark / smartvid.app / tagline which stay perfectly still from f60.
import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';

type H3 = [number, number, number];
const hsl = (h: number, s: number, l: number) => `hsl(${h},${s}%,${l}%)`;
const mixH = (a: H3, b: H3, k: number): H3 => [lerp(k, a[0], b[0]), lerp(k, a[1], b[1]), lerp(k, a[2], b[2])];
const layer = (background: string, opacity: number): React.CSSProperties => ({ position: 'absolute', inset: 0, background, opacity });

export const Close: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 180);
  const p1 = seg(t, 0, 0.4, E.inOutQuad);
  const c1 = mixH([68, 100, 46], [168, 80, 34], p1), c2 = mixH([215, 70, 16], [200, 85, 22], p1);
  const bg1 = `linear-gradient(${lerp(p1, 40, 230)}deg, ${hsl(...c1)}, ${hsl(...c2)})`;
  const p2 = seg(t, 0.33, 0.7, E.inOutQuad);
  const r1 = mixH([68, 100, 52], [175, 80, 44], p2), r2 = mixH([220, 60, 6], [225, 55, 5], p2);
  const bg2 = `radial-gradient(circle ${lerp(p2, 45, 85)}% at ${lerp(p2, 28, 72)}% ${lerp(p2, 66, 32)}%, ${hsl(...r1)}, ${hsl(...r2)})`;
  const p3 = seg(t, 0.66, 1, E.inOutQuad);
  const bg3 = `conic-gradient(from ${p3 * 300}deg at 50% 50%, hsl(68,100%,50%), hsl(150,70%,38%), hsl(215,70%,22%), hsl(68,100%,50%))`;
  const s = spring({ frame: f - 14, fps: 30, config: { damping: 18, stiffness: 120 } });
  const t2 = spring({ frame: f - 30, fps: 30, config: { damping: 20, stiffness: 120 } });
  const t3 = spring({ frame: f - 44, fps: 30, config: { damping: 20, stiffness: 120 } });
  return (
    <AbsoluteFill style={{ background: '#0a0b10', overflow: 'hidden' }}>
      <div style={layer(bg1, 1 - seg(t, 0.3, 0.38))} />
      <div style={layer(bg2, seg(t, 0.3, 0.38) - seg(t, 0.63, 0.71))} />
      <div style={layer(bg3, seg(t, 0.63, 0.71))} />
      <div style={layer('rgba(5,7,11,0.62)', 1)} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font, color: '#fff', textAlign: 'center' }}>
        <div style={{ fontWeight: 900, fontSize: 190, letterSpacing: -4, opacity: Math.min(1, s), transform: `translateY(${(1 - Math.min(1, s)) * 40}px) scale(${0.94 + 0.06 * Math.min(1, s)})`, textShadow: `0 0 60px ${BRAND.lime}55` }}>Workbench</div>
        <div style={{ marginTop: 26, fontWeight: 900, fontSize: 52, color: BRAND.lime, opacity: Math.min(1, t2), transform: `translateY(${(1 - Math.min(1, t2)) * 20}px)` }}>smartvid.app</div>
        <div style={{ marginTop: 14, fontWeight: 900, fontSize: 40, opacity: 0.92 * Math.min(1, t3), transform: `translateY(${(1 - Math.min(1, t3)) * 20}px)` }}>Every creative tool, one place.</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
void 0;
