// white-flash-logo-simplify-cut (transition) ported from demos/transition/white-flash-logo-simplify-cut/WhiteFlashLogoSimplifyCut.tsx.
// Kept (all tuned, converted from t of the 108 f demo to frames): liquid 6-colour gradient background-size 320% flowing t*100%, soft highlight +-30 px sweep,
// flash window t .34-.42 (inQuad, white stays), overexposure pulse sin(seg(t,.34,.46)*pi): blur 5 px (x design scale) + brightness x2.2, flat mark t .48-.74 outCubic with scale .96 -> 1,
// flat wordmark slightly smaller than the liquid one, white-hold after the flat mark. Timeline is in frames of the 108 f demo; only the final hold is stretched.
// Changed: BRAND placeholder -> studio name; liquid palette pulled to the lime brand family; flat gradient (GRAD_A/B/C) -> ink-to-olive so it reads on white;
// the flat group also carries smartvid.app and the brand line.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { studioById } from '../../data';

const WORD = studioById('image').name;
const DEMO = 108;
const FLAT = 'linear-gradient(92deg,#05070b 0%,#2a3300 50%,#6f8500 100%)';
const LIQ = 'linear-gradient(105deg,#d9ff00 0%,#ffffff 22%,#7dffb2 38%,#4de3c1 58%,#e8ff6a 76%,#b6ff3d 100%)';

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / DEMO;
  const flow = t * 100;
  const flashK = seg(t, 0.34, 0.42, E.inQuad);
  const blurPulse = Math.sin(seg(t, 0.34, 0.46) * Math.PI);
  const lk = seg(t, 0.48, 0.74, E.outCubic);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 200, lineHeight: 1.25, letterSpacing: 10, background: LIQ, backgroundSize: '320% 100%', backgroundPosition: `${flow}% 0`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', filter: `blur(${blurPulse * 20}px) brightness(${1 + blurPulse * 1.2})` }}>
        {WORD}
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 880, height: 480, margin: '-240px 0 0 -440px', background: 'radial-gradient(closest-side,rgba(255,255,255,.28),transparent 70%)', filter: 'blur(24px)', mixBlendMode: 'screen', pointerEvents: 'none', transform: `translateX(${lerp(Math.min(1, t), -120, 120)}px)`, opacity: 1 - flashK }} />
      <AbsoluteFill style={{ background: '#fff', opacity: flashK }} />
      <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: lk, transform: `scale(${lerp(lk, 0.96, 1)})` }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 186, lineHeight: 1.25, letterSpacing: 8, background: FLAT, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>{WORD}</div>
        <div style={{ fontFamily: BRAND.font, fontWeight: 700, fontSize: 40, color: 'rgba(5,7,11,0.7)', marginTop: 36, letterSpacing: '0.02em' }}>Every creative tool, one place.</div>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 48, color: '#05070b', marginTop: 22, padding: '8px 26px', borderRadius: 999, background: BRAND.lime }}>smartvid.app</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
