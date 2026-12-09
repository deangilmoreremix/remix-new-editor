// white-flash-logo-simplify-cut (close). Kept (t = f/108): liquid wordmark flows (backgroundSize 320%, position t*100%), screen-blend soft glow drifting +-30 design px (x4 here),
// white flash t .34-.42 in-quad that STAYS (no fade back), same window blur 0->5 + brightness 1->2.2 sin pulse on the liquid layer, flat wordmark .48-.74 out-cubic with scale .96->1,
// flat is a notch smaller than liquid. Changed: wordmark = studio name, liquid palette = lime/teal, flat = ink on white, then smartvid.app + tagline under it.
import React from 'react';
import { useCurrentFrame, interpolate, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { NAME, clamp } from './common';

const sg = (t: number, a: number, b: number, e?: (x: number) => number) => interpolate(t, [a, b], [0, 1], { easing: e, ...clamp });

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(f / 108, 1.6);
  const flashK = sg(t, 0.34, 0.42, Easing.in(Easing.quad));
  const pulse = Math.sin(sg(t, 0.34, 0.46) * Math.PI);
  const lk = sg(t, 0.48, 0.74, Easing.out(Easing.cubic));
  const sub = sg(t, 0.72, 0.92, Easing.out(Easing.cubic));
  const flow = Math.min(t, 1) * 100;
  const center: React.CSSProperties = { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' };
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ ...center, font: `900 170px/1 ${BRAND.font}`, letterSpacing: 8, background: 'linear-gradient(105deg,#d9ff00 0%,#8cff6a 22%,#2ee6c8 40%,#4d9bff 58%,#ffffff 74%,#d9ff00 100%)', backgroundSize: '320% 100%', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', backgroundPosition: `${flow}% 0`, filter: `blur(${pulse * 5}px) brightness(${1 + pulse * 1.2})` }}>{NAME}</div>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 880, height: 480, margin: '-240px 0 0 -440px', background: 'radial-gradient(closest-side,rgba(255,255,255,.28),transparent 70%)', filter: 'blur(24px)', mixBlendMode: 'screen', transform: `translateX(${interpolate(Math.min(t, 1), [0, 1], [-120, 120])}px)`, opacity: 1 - flashK }} />
      <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: flashK }} />
      <div style={{ ...center, flexDirection: 'column', opacity: lk, transform: `scale(${0.96 + 0.04 * lk})` }}>
        <div style={{ font: `900 156px/1 ${BRAND.font}`, letterSpacing: 8, color: BRAND.bg }}>{NAME}</div>
        <div style={{ marginTop: 26, width: 360, height: 14, borderRadius: 7, background: BRAND.lime }} />
        <div style={{ marginTop: 40, opacity: sub, transform: `translateY(${(1 - sub) * 16}px)`, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, color: BRAND.bg }}>
          <div style={{ fontSize: 54 }}>smartvid.app</div>
          <div style={{ fontSize: 34, marginTop: 10, opacity: 0.7 }}>Every creative tool, one place.</div>
        </div>
      </div>
    </div>
  );
};
