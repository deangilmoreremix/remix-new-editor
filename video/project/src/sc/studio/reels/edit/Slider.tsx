// before-after-slider-scrub (data) ported from demos/data/before-after-slider-scrub. Kept (all tuned): bar rests at 8% for 14f, fling 14->26 (12f) 8%->76% out-cubic,
// bounce 26->38 76%->70% inOut-cubic, pause to f56 (18f), slow scrub 56->104 (48f, ~1/5 the fling speed) inOut-quad, handle scaleX squish = 1 + min(v/8,1)*.18,
// after = clip-path inset following the bar x, bar 6px + 88px handle, true stillness from f104 (44f here). The 5:1 speed ratio is untouched.
// Changed: placeholder dashboard -> the REAL studio frame. before = the real studio overview (no card selected) or, on step 1, the same overview in its
// dormant low-contrast state (CSS filter, same layout/camera as the demo's before); after = the real annotated step screenshot (same layout, same camera).
// White bar/handle -> #05070b handle with lime ring + lime glow bar; BEFORE/AFTER grey placeholder blocks dropped (no invented copy).
// The final scrub stop is per step (demo 40%) so the lime-highlighted card ends fully on the revealed side.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Pill, Shot, OX, clamp, stepFile } from './common';

const T0 = 14, FLING = 26, BOUNCE = 38, HOLD = 56, SCRUB = 104;

export const Slider: React.FC<{ n: number; end?: number; startAt?: number }> = ({ n, end = 40 }) => {
  const f = useCurrentFrame();
  const posAt = (g: number): number => {
    if (g < FLING) return interpolate(g, [T0, FLING], [8, 76], { easing: Easing.out(Easing.cubic), ...clamp });
    if (g < BOUNCE) return interpolate(g, [FLING, BOUNCE], [76, 70], { easing: Easing.inOut(Easing.cubic), ...clamp });
    if (g < HOLD) return 70;
    return interpolate(g, [HOLD, SCRUB], [70, end], { easing: Easing.inOut(Easing.quad), ...clamp });
  };
  const p = posAt(f);
  const x = (p / 100) * 1920;
  const v = Math.abs(posAt(f) - posAt(f - 1));
  const squish = 1 + Math.min(v / 8, 1) * 0.18;
  const file = stepFile(n);
  const before = n === 1 ? 'overview' : 'overview';
  const dormant = n === 1;
  const pillOp = interpolate(f, [4, 14], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: OX, top: 0, filter: dormant ? 'contrast(0.62) brightness(0.55) saturate(0.2)' : undefined }}><Shot file={before} /></div>
      <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 ${1920 - x}px 0 0)` }}>
        <div style={{ position: 'absolute', left: OX, top: 0 }}><Shot file={file} /></div>
      </div>
      <div style={{ position: 'absolute', left: x - 3, top: 0, width: 6, height: 1080, background: BRAND.lime, boxShadow: `0 0 18px ${BRAND.lime}cc` }} />
      <div style={{ position: 'absolute', left: x - 44, top: 496, width: 88, height: 88, borderRadius: 44, background: BRAND.bg, border: `4px solid ${BRAND.lime}`, boxShadow: `0 0 26px ${BRAND.lime}88`, transform: `scaleX(${squish})`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, boxSizing: 'border-box' }}>
        <div style={{ width: 0, height: 0, borderTop: '10px solid transparent', borderBottom: '10px solid transparent', borderRight: `14px solid ${BRAND.lime}` }} />
        <div style={{ width: 0, height: 0, borderTop: '10px solid transparent', borderBottom: '10px solid transparent', borderLeft: `14px solid ${BRAND.lime}` }} />
      </div>
      <Pill n={n} op={pillOp} />
    </AbsoluteFill>
  );
};
