// white-flash-logo-simplify-cut ported from demos/transition/white-flash-logo-simplify-cut/WhiteFlashLogoSimplifyCut.tsx.
// Kept (all tuned, 108 f demo timeline in frames): liquid 6-colour gradient background-size 320% flowing t*100%, soft highlight sweep +-30 (design) px, flash window t .34-.42 inQuad (white stays, never returns),
// overexposure pulse sin(seg(t,.34,.46)*pi): blur + brightness x2.2, flat mark t .48-.74 outCubic with scale .96 -> 1, flat wordmark one size smaller than the liquid one, flash SFX pinned, final hold >= 30 f.
// Variant (differs from the Image reel): left-aligned two-line lockup instead of a centred single line; the liquid stage carries a circular presenter-video bubble that the flash simplifies into a flat lime disc
// (video -> flat); flat lockup ink on white with the lime smartvid.app pill.
import React from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND, STU } from './common';

const DEMO = 108;
const LIQ = 'linear-gradient(105deg,#d9ff00 0%,#ffffff 22%,#7dffb2 38%,#4de3c1 58%,#e8ff6a 76%,#b6ff3d 100%)';
const FLAT = 'linear-gradient(92deg,#05070b 0%,#2a3300 55%,#5f7300 100%)';
const [W1, W2] = STU.name.split(' ');

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / DEMO;
  const flow = t * 100;
  const flashK = seg(t, 0.34, 0.42, E.inQuad);
  const pulse = Math.sin(seg(t, 0.34, 0.46) * Math.PI);
  const lk = seg(t, 0.48, 0.74, E.outCubic);
  const word = (size: number, bg: string): React.CSSProperties => ({ fontFamily: BRAND.font, fontWeight: 900, fontSize: size, lineHeight: 1.02, letterSpacing: 6, background: bg, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 150, top: 300, filter: `blur(${pulse * 18}px) brightness(${1 + pulse * 1.2})`, ...word(250, LIQ), backgroundSize: '320% 100%', backgroundPosition: `${flow}% 0` }}>
        {W1}<br />{W2}
      </div>
      <div style={{ position: 'absolute', left: 1180, top: 240, width: 600, height: 600, borderRadius: 600, overflow: 'hidden', boxShadow: `0 0 0 6px ${BRAND.lime}, 0 0 60px ${BRAND.lime}88`, filter: `blur(${pulse * 14}px) brightness(${1 + pulse * 1.2})` }}>
        <OffthreadVideo src={staticFile('results/outreach-presenter.mp4')} muted startFrom={150} style={{ width: 600, height: 600, objectFit: 'cover' }} />
      </div>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 900, height: 480, margin: '-240px 0 0 -450px', background: 'radial-gradient(closest-side,rgba(255,255,255,.28),transparent 70%)', filter: 'blur(24px)', mixBlendMode: 'screen', transform: `translateX(${lerp(Math.min(1, t), -120, 120)}px)`, opacity: 1 - flashK }} />
      <AbsoluteFill style={{ background: '#fff', opacity: flashK }} />
      <AbsoluteFill style={{ opacity: lk, transform: `scale(${lerp(lk, 0.96, 1)})` }}>
        <div style={{ position: 'absolute', left: 150, top: 300, ...word(236, FLAT) }}>{W1}<br />{W2}</div>
        <div style={{ position: 'absolute', left: 156, top: 800, fontFamily: BRAND.font, fontWeight: 700, fontSize: 38, color: 'rgba(5,7,11,0.7)' }}>Every creative tool, one place.</div>
        <div style={{ position: 'absolute', left: 150, top: 870, fontFamily: BRAND.font, fontWeight: 900, fontSize: 46, color: '#05070b', padding: '8px 26px', borderRadius: 999, background: BRAND.lime }}>smartvid.app</div>
        <div style={{ position: 'absolute', left: 1220, top: 280, width: 520, height: 520, borderRadius: 520, background: BRAND.lime }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
