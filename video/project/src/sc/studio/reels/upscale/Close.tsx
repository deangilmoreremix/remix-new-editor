// edit-hook-moves, logo-sting-button (close). Kept (tuned): previous shot darkens f14->24 (in-cubic) to pure black, 6f black (24-30), logo in 30-40 (opacity + scale .96->1 out-cubic, every interpolate clamped
// so the logo is pixel-identical before/after the sting), 30f+ hold (viewer thinks it ended), 12f hard-cut UI close-up "egg" (tick dot lit only at egg frames 4-5), hard cut back to the same logo branch,
// >=60f true stillness. Hard cuts only, no dissolves. Egg lands on beat 5 (f74), hold 34f, shot = 9 beats (133f, final still 59f).
// Changed: darkening shot = the real upscale-image step screenshot; logo = lime ring tile + "smartvid.app" + lime tagline; egg = NEVER-SEEN close-up of the pixelated-vs-sharp hero image of the real
// overview (css 936..1390 x 97..270) at 1.9x, centred with a lime outline (the demo's 2.4x would be soft on a 2x texture, so the sidebar-pushing translate is replaced by a centred crop).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, Shot, STEPS } from './common';

const T = { darkStart: 14, shotEnd: 24, blackEnd: 30, logoIn: 40, egg0: 74, egg1: 86 };
const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const Lockup: React.FC<{ opacity: number; scale: number }> = ({ opacity, scale }) => (
  <AbsoluteFill style={{ background: '#000', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ opacity, transform: `scale(${scale})`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 44 }}>
        <div style={{ width: 120, height: 120, borderRadius: 60, background: BRAND.lime, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 60, height: 60, borderRadius: 30, border: '12px solid #05070b', boxSizing: 'border-box' }} />
        </div>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 96, color: '#fff', letterSpacing: 1 }}>smartvid.app</div>
      </div>
      <div style={{ fontFamily: BRAND.font, fontWeight: 800, fontSize: 36, letterSpacing: 4, color: BRAND.lime }}>Every creative tool, one place.</div>
    </div>
  </AbsoluteFill>
);

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  if (f < T.shotEnd) {
    const dark = interpolate(f, [T.darkStart, T.shotEnd - 1], [0, 1], { easing: Easing.in(Easing.cubic), ...CL });
    return (
      <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 96, top: 0, filter: 'brightness(0.3) blur(7px)' }}><Shot file={STEPS[4].file} k={1.2} /></div>
        <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: dark }} />
      </AbsoluteFill>
    );
  }
  if (f < T.blackEnd) return <AbsoluteFill style={{ background: '#000' }} />;
  if (f >= T.egg0 && f < T.egg1) {
    const e = f - T.egg0, tick = e >= 4 && e < 6, s = 1.9;
    return (
      <AbsoluteFill style={{ background: BRAND.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Crop file={STEPS[0].file} x={936} y={97} w={454} h={173} k={s} r={22} style={{ border: `4px solid ${BRAND.lime}`, boxShadow: `0 0 50px ${BRAND.lime}55`, boxSizing: 'content-box' }} />
        {tick ? <div style={{ position: 'absolute', right: 90, bottom: 80, width: 56, height: 56, borderRadius: 28, background: BRAND.lime, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div style={{ width: 20, height: 20, borderRadius: 10, background: '#05070b' }} /></div> : null}
      </AbsoluteFill>
    );
  }
  const opacity = interpolate(f, [T.blackEnd, T.logoIn], [0, 1], { easing: Easing.out(Easing.cubic), ...CL });
  const scale = interpolate(f, [T.blackEnd, T.logoIn], [0.96, 1], { easing: Easing.out(Easing.cubic), ...CL });
  return <Lockup opacity={opacity} scale={scale} />;
};
