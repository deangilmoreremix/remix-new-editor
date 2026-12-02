// edit-hook-moves (outro, logo-sting-button) ported from demos/outro/edit-hook-moves. Kept (all tuned): previous shot darkens f14->24 (in-cubic) to pure black, 6f black (24-30), logo in 30-40
// (opacity + scale .96->1 out-cubic, every interpolate clamped to its end value so the logo is pixel-identical before and after the sting), hold 30f+ (observer thinks it ended),
// a 12f hard-cut UI close-up "egg" (tick dot lit only at egg frames 4-5), hard cut back to the same logo branch, true stillness >=60f. Hard cuts only, no dissolves.
// Changed: the beat grid: egg hard cut lands on beat 5 (f74, demo f70) so the hold is 34f; shot = 10 beats (demo 142f -> 148f; the final still is 62f). The darkening shot is the same real
// Upscale screenshot the Result chapter used as backdrop. Logo = white tile with ring + 'smartvid.app' + lime tagline (no ACME). Egg = a NEVER-SEEN close-up of the real sidebar
// (the lime 'Edit' control) from the Upscale frame at 1.9x CSS (texture-sharp), the demo's 2.4x would be soft on a 2x texture.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Shot, stepFile } from './common';

const T = { darkStart: 14, shotEnd: 24, blackEnd: 30, logoIn: 40, egg0: 74, egg1: 86 };

const Lockup: React.FC<{ opacity: number; scale: number }> = ({ opacity, scale }) => (
  <AbsoluteFill style={{ background: '#000', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ opacity, transform: `scale(${scale})`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 44 }}>
        <div style={{ width: 120, height: 120, borderRadius: 28, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: 32, border: '12px solid #000', boxSizing: 'border-box' }} />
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
    const dark = interpolate(f, [T.darkStart, T.shotEnd - 1], [0, 1], { easing: Easing.in(Easing.cubic), ...{ extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const });
    return (
      <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 96, top: 0, filter: 'brightness(0.22) blur(7px)' }}><Shot file={stepFile(7)} /></div>
        <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: dark }} />
      </AbsoluteFill>
    );
  }
  if (f < T.blackEnd) return <AbsoluteFill style={{ background: '#000' }} />;
  if (f >= T.egg0 && f < T.egg1) {
    const e = f - T.egg0;
    const tick = e >= 4 && e < 6;
    const s = 1.9;
    // 'Edit' control at css (33,419) -> stage (330, 560); the sidebar is pushed to the left edge, the app grid fills the rest
    return (
      <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 330 - 33 * s, top: 560 - 419 * s }}><Shot file={stepFile(7)} k={s} /></div>
        {tick ? <div style={{ position: 'absolute', right: 90, bottom: 80, width: 56, height: 56, borderRadius: 28, background: BRAND.lime, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div style={{ width: 20, height: 20, borderRadius: 10, background: '#05070b' }} /></div> : null}
      </AbsoluteFill>
    );
  }
  const clampO = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const opacity = interpolate(f, [T.blackEnd, T.logoIn], [0, 1], { easing: Easing.out(Easing.cubic), ...clampO });
  const scale = interpolate(f, [T.blackEnd, T.logoIn], [0.96, 1], { easing: Easing.out(Easing.cubic), ...clampO });
  return <Lockup opacity={opacity} scale={scale} />;
};
