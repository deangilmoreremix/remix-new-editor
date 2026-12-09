// slam-entrance-moves, form C impact-burst-kit (close), ported from demos/effects/slam-entrance-moves/ImpactBurstKit.tsx.
// Kept (all tuned): two neighbour cards standing from f0 (>= 15 f stable before being hit), main card hovering at scale 1.8 / y -120, drop f14-20 (6 f in-cubic), IMPACT 20; ring 80 -> 900 radius over 14 f out-cubic with opacity .75*(1-p);
// 14 particles (upper hemisphere bias, 160-340 px, 22 f out-cubic, shrinking); squash 1.07 x / .90 y over 6 f on the main card (origin 50% 100%); shake 6 px decaying over 4 f (seeded);
// shockwave hits the neighbours when the front reaches their centre distance (here 620 px -> 4 f after impact), push envelope cos(t/2)*e^(-t/8) * 30 px / 3 deg, hard-clamped to 0 after 40 f; true stillness afterwards.
// Changed: cards are real screenshot crops (main = the hero title crop (studio name, k 1.33), neighbours = two crops of the studio composer), 560x315 with 60 gap; ring/particles lime; after the hit "smartvid.app" and the line
// "Every creative tool, one place." fade in under the cards (f50-66). Form C (the first Close in these reels used form A).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, Rect, clamp, h } from './common';

const CW = 560, CH = 315, GAP = 60, X_L = (1920 - (CW * 3 + GAP * 2)) / 2, Y = 250, CX = 960, CY = Y + CH / 2, IMPACT = 20, HIT = IMPACT + 4;
const PARTS = Array.from({ length: 14 }).map((_, i) => ({ angle: -Math.PI / 2 + (h(i + 1) - 0.5) * Math.PI * 1.7, dist: 160 + h(i + 40) * 180, size: 8 + h(i + 80) * 10, square: i % 2 === 0 }));
const env = (f: number) => { const t = f - HIT; return t < 0 || t >= 40 ? 0 : Math.cos(t * 0.5) * Math.exp(-t / 8); };
const L: Rect = { x: 92, y: 290, w: 600, h: 337.5 }, M: Rect = { x: 100, y: 90, w: 420, h: 236.25 }, Rr: Rect = { x: 830, y: 300, w: 600, h: 337.5 };
const V = 'video-to-video-in-video-studio';

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const dropP = interpolate(f, [14, IMPACT], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const sc = interpolate(dropP, [0, 1], [1.8, 1]), dy = interpolate(dropP, [0, 1], [-120, 0]);
  const sq = interpolate(f, [IMPACT, IMPACT + 3, IMPACT + 6], [0, 1, 0], { ...clamp, easing: Easing.out(Easing.quad) });
  const ringP = interpolate(f, [IMPACT, IMPACT + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const ringR = interpolate(ringP, [0, 1], [80, 900]);
  const ringOp = f >= IMPACT && f < IMPACT + 14 ? 0.75 * (1 - ringP) : 0;
  const pT = interpolate(f, [IMPACT, IMPACT + 22], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const e = env(f);
  let sx = 0, sy = 0;
  if (f >= IMPACT && f < IMPACT + 4) { const a = 6 * (1 - (f - IMPACT) / 4); sx = (h(f * 3.7) - 0.5) * 2 * a; sy = (h(f * 7.1 + 13) - 0.5) * 2 * a; }
  const txt = interpolate(f, [50, 66], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const card: React.CSSProperties = { position: 'absolute', top: Y, width: CW, height: CH, borderRadius: 22, overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,.6), 0 0 0 2px rgba(255,255,255,.1)' };
  return (
    <AbsoluteFill style={{ background: `radial-gradient(60% 50% at 50% 38%, ${BRAND.lime}14 0%, transparent 70%), ${BRAND.bg}`, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translate(${sx}px, ${sy}px)` }}>
        <div style={{ ...card, left: X_L, transform: `translateX(${-30 * e}px) rotate(${-3 * e}deg)` }}><Crop file={V} rect={L} k={CW / L.w} /></div>
        <div style={{ ...card, left: X_L + (CW + GAP) * 2, transform: `translateX(${30 * e}px) rotate(${3 * e}deg)` }}><Crop file={V} rect={Rr} k={CW / Rr.w} /></div>
        <div style={{ ...card, left: X_L + CW + GAP, top: Y + dy, transformOrigin: '50% 100%', transform: `scale(${sc * (1 + 0.07 * sq)}, ${sc * (1 - 0.1 * sq)})`, boxShadow: `0 0 0 2px ${BRAND.lime}, 0 0 36px ${BRAND.lime}88, 0 20px 60px rgba(0,0,0,.6)` }}><Crop file="overview" rect={M} k={CW / M.w} /></div>
        {f >= IMPACT && f < IMPACT + 22 && PARTS.map((p, i) => { const s = p.size * (1 - pT); if (s < 0.5) return null; return <div key={i} style={{ position: 'absolute', left: CX + Math.cos(p.angle) * p.dist * pT - s / 2, top: CY + Math.sin(p.angle) * p.dist * pT - s / 2, width: s, height: s, background: BRAND.lime, borderRadius: p.square ? 2 : '50%', opacity: 1 - pT * pT }} />; })}
        {ringOp > 0 && <div style={{ position: 'absolute', left: CX - ringR, top: CY - ringR, width: ringR * 2, height: ringR * 2, border: `4px solid ${BRAND.lime}`, borderRadius: '50%', opacity: ringOp, boxSizing: 'border-box' }} />}
        <div style={{ position: 'absolute', left: 0, right: 0, top: 690, textAlign: 'center', fontFamily: BRAND.font, opacity: txt, transform: `translateY(${(1 - txt) * 18}px)` }}>
          <div style={{ fontWeight: 900, fontSize: 104, letterSpacing: '-0.03em', color: BRAND.lime, textShadow: `0 0 30px ${BRAND.lime}66` }}>smartvid.app</div>
          <div style={{ marginTop: 14, fontWeight: 700, fontSize: 42, color: '#cfd6df' }}>Every creative tool, one place.</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
