// CLOSE: slam-entrance-moves, form B score-slam (effects/ui-entrance), ported from demos/effects/slam-entrance-moves/ScoreSlam.tsx (other reels used forms A and C).
// Kept (all tuned): ambient hold 0-8, slam 8-14 with Easing.in(quad) (accelerating = a slam, not a set-down): scale 2.5 -> .97, rotate 5 -> 0, y -80 -> 0, opacity 8-11; impact frame 14 fires the three-piece kit on the SAME frame:
// ring 60 -> 860 px diameter over 14 f (spread out-cubic, opacity on LINEAR time .75 -> .55 -> 0 at .65), 8 seeded dust squares 160-320 px (18-30 px, shrinking to 25%, parabola + 90 px gravity, 16 f),
// screen shake 18 px with exp(-.9 t) over 5 f (seeded direction, hard zero after); overshoot rebound .97 -> 1 over 14-22 (out-cubic); then dead still >= 45 f. One shake source only.
// Changed: KPI card -> a real crop of the overview screenshot (brand image + title, 640x372, lime outline); ring/dust lime; ambient = the dimmed blurred real screenshot; after the hit the studio name,
// "smartvid.app" and "Every creative tool, one place." fade in under the card (f34-64; copy from the allowed strings).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { BASE, LIME, NAME, Crop, Shot, cl, h } from './common';

const IMPACT = 14, CX = 960, CY = 400, CARD_W = 640, CARD_H = 361;
export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const slamScale = f < IMPACT ? interpolate(f, [8, IMPACT], [2.5, 0.97], { ...cl, easing: Easing.in(Easing.quad) }) : interpolate(f, [IMPACT, 22], [0.97, 1], { ...cl, easing: Easing.out(Easing.cubic) });
  const slamRot = interpolate(f, [8, IMPACT], [5, 0], { ...cl, easing: Easing.in(Easing.quad) });
  const slamY = interpolate(f, [8, IMPACT], [-80, 0], { ...cl, easing: Easing.in(Easing.quad) });
  const cardOp = interpolate(f, [8, 11], [0, 1], cl);
  let sx = 0, sy = 0;
  if (f >= IMPACT && f < IMPACT + 5) { const t = f - IMPACT, amp = 18 * Math.exp(-t * 0.9); sx = amp * (h(f * 7 + 1) * 2 - 1); sy = amp * (h(f * 13 + 2) * 2 - 1); }
  const ringT = interpolate(f, [IMPACT, IMPACT + 14], [0, 1], { ...cl, easing: Easing.out(Easing.cubic) });
  const ringD = interpolate(ringT, [0, 1], [60, 860]);
  const ringLin = interpolate(f, [IMPACT, IMPACT + 14], [0, 1], cl);
  const ringOp = interpolate(ringLin, [0, 0.65, 1], [0.75, 0.55, 0]);
  const ringOn = f >= IMPACT && f < IMPACT + 14;
  const dustT = interpolate(f, [IMPACT, IMPACT + 16], [0, 1], { ...cl, easing: Easing.out(Easing.cubic) });
  const dustLin = interpolate(f, [IMPACT, IMPACT + 16], [0, 1], cl);
  const dustOn = f >= IMPACT && f < IMPACT + 16;
  const o = (a: number, b: number) => interpolate(f, [a, b], [0, 1], { ...cl, easing: Easing.out(Easing.quad) });
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translate(${sx}px, ${sy}px)` }}>
        <AbsoluteFill style={{ filter: 'blur(8px) brightness(.3) saturate(.8)', transform: 'scale(1.08)' }}><Shot file="overview" k={1.4} style={{ position: 'absolute', left: -50, top: -90 }} /></AbsoluteFill>
        <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 40%, rgba(5,7,11,.1) 10%, rgba(3,4,6,.85) 90%)' }} />
        {dustOn && Array.from({ length: 8 }).map((_, i) => {
          const ang = (i / 8) * Math.PI * 2 + (h(i + 3) - 0.5) * 0.7, dist = 160 + h(i + 11) * 160, size = 18 + h(i + 23) * 12;
          const dx = Math.cos(ang) * dist * dustT, dy = Math.sin(ang) * dist * dustT + 90 * dustT * dustT;
          const s = size * (1 - 0.75 * dustLin), op = interpolate(dustLin, [0, 0.75, 1], [0.9, 0.7, 0]);
          return <div key={i} style={{ position: 'absolute', left: CX + dx - s / 2, top: CY + CARD_H / 2 - 20 + dy - s / 2, width: s, height: s, background: LIME, opacity: op, borderRadius: 2 }} />;
        })}
        {ringOn && <div style={{ position: 'absolute', left: CX - ringD / 2, top: CY - ringD / 2, width: ringD, height: ringD, borderRadius: '50%', border: `6px solid ${LIME}`, opacity: ringOp, boxSizing: 'border-box' }} />}
        {f >= 8 && (
          <div style={{ position: 'absolute', left: CX - CARD_W / 2, top: CY - CARD_H / 2, width: CARD_W, height: CARD_H, borderRadius: 22, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}aa, 0 10px 30px rgba(0,0,0,.5), 0 0 40px ${LIME}33`, opacity: cardOp, transform: `translateY(${slamY}px) rotate(${slamRot}deg) scale(${slamScale})` }}>
            <Crop file="overview" x={366} y={136} w={780} h={440} k={CARD_W / 780} />
          </div>
        )}
        <div style={{ position: 'absolute', left: 0, right: 0, top: 640, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 64, color: '#fff', letterSpacing: -1, opacity: o(34, 48), transform: `translateY(${(1 - o(34, 48)) * 14}px)` }}>{NAME}</div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 740, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 104, color: '#fff', letterSpacing: -2, opacity: o(42, 56), transform: `translateY(${(1 - o(42, 56)) * 14}px)` }}>smartvid.app</div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 880, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 800, fontSize: 38, color: LIME, letterSpacing: 3, opacity: o(52, 66) }}>Every creative tool, one place.</div>
      </div>
    </AbsoluteFill>
  );
};
