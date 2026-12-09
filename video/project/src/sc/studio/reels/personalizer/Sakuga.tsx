// sakuga-timing-shift (ui-entrance / rhythm), FRESH protagonist. Port of demos/rhythm/sakuga-timing-shift/SakugaTimingShift.tsx.
// Kept: q = floor(f/3)*3 drives the card for 48 f (linear X, rotate sin(q*0.7)*5, step >= 30 px), ONE-frame switch at f48 to raw f,
// out-poly(4) sprint to centre with 36 px overshoot (ARRIVE 70, SETTLE 75), motion stretch from position-difference speed (scaleX peak 1.35 / scaleY 0.88),
// 2 conditional ghosts, 3 f stop squash (0.9/1.07), line-boil with seeded h() frozen at f108, true stillness from f108 (all animation locked).
// Changed: card = a real crop of the step screenshot (880x550 instead of 420x260; step 57 px); the "on 3s"/"on 1s" label became three pips -> one pip
// (the copy rule forbids new words); dashed slot + track kept, in lime.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Cr, LIME, Pill, cl, type R } from './common';

const W = 1920, CW = 880, CH = 550, CY = (1080 - CH) / 2 + 55;
const X_LEFT = 60, X_RIGHT = 980, X_CENTER = (W - CW) / 2, OVER = 36;
const SWITCH = 48, ARRIVE = 70, SETTLE = 75, FREEZE = 108;
const pos1 = (t: number) => interpolate(t, [0, SWITCH], [X_LEFT, X_RIGHT], cl);
const pos2 = (t: number) => interpolate(t, [SWITCH, ARRIVE, SETTLE], [X_RIGHT, X_CENTER - OVER, X_CENTER], { easing: Easing.out(Easing.poly(4)), ...cl });
const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };

export const Sakuga: React.FC<{ n: number; file: string; crop: R }> = ({ n, file, crop }) => {
  const f = useCurrentFrame();
  const on3 = f < SWITCH;
  const s = CW / (crop[2] - crop[0]);
  const q = Math.floor(f / 3) * 3;
  const x = on3 ? pos1(q) : pos2(f);
  const rot = on3 ? Math.sin(q * 0.7) * 5 : interpolate(f, [SWITCH, SWITCH + 8], [Math.sin(SWITCH * 0.7) * 5, 0], cl);
  const v = on3 ? 0 : Math.abs(pos2(f) - pos2(f - 1));
  const sf = Math.min(v / 55, 1);
  const sqX = interpolate(f, [SETTLE - 3, SETTLE, SETTLE + 3], [1, 0.9, 1], { easing: Easing.out(Easing.cubic), ...cl });
  const sqY = interpolate(f, [SETTLE - 3, SETTLE, SETTLE + 3], [1, 1.07, 1], { easing: Easing.out(Easing.cubic), ...cl });
  const ghosts = !on3 && f > SWITCH + 1 && f < ARRIVE + 2 && sf > 0.15 ? [{ x: pos2(f - 2), o: 0.28 * sf }, { x: pos2(f - 4), o: 0.13 * sf }] : [];
  const qb = Math.min(Math.floor(f / 4) * 4, FREEZE);
  const bx = (h(qb + 1) - 0.5) * 7, by = (h(qb + 2) - 0.5) * 7, br = (h(qb + 3) - 0.5) * 3;
  const pop = interpolate(f, [SWITCH, SWITCH + 3, SWITCH + 9], [1, 1.35, 1], { easing: Easing.out(Easing.cubic), ...cl });
  const card = <div style={{ borderRadius: 22, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}, 0 0 36px ${LIME}55` }}><Cr file={file} r={crop} s={s} /></div>;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <Pill n={n} f={f} />
      <div style={{ position: 'absolute', left: 40, right: 40, top: CY + CH + 30, height: 3, background: 'rgba(255,255,255,0.16)', borderRadius: 2 }} />
      <div style={{ position: 'absolute', left: X_CENTER, top: CY, width: CW, height: CH, border: `3px dashed ${LIME}66`, borderRadius: 22, boxSizing: 'border-box' }} />
      {ghosts.map((g, i) => <div key={i} style={{ position: 'absolute', left: 0, top: CY, opacity: g.o, transform: `translateX(${g.x}px)` }}>{card}</div>)}
      <div style={{ position: 'absolute', left: 0, top: CY, transform: `translateX(${x}px) rotate(${rot}deg) scaleX(${(1 + 0.35 * sf) * sqX}) scaleY(${(1 - 0.12 * sf) * sqY})`, transformOrigin: '50% 50%' }}>{card}</div>
      {/* pips: three = shooting on 3s, one = on 1s */}
      <div style={{ position: 'absolute', left: 70, top: 160, display: 'flex', gap: 16, transform: `translate(${bx}px,${by}px) rotate(${br}deg) scale(${pop})`, transformOrigin: '0% 50%' }}>
        {(on3 ? [0, 1, 2] : [0]).map((i) => <div key={i} style={{ width: on3 ? 34 : 44, height: on3 ? 34 : 44, borderRadius: 999, background: on3 ? 'transparent' : LIME, border: `5px solid ${LIME}`, boxShadow: on3 ? 'none' : `0 0 24px ${LIME}88` }} />)}
      </div>
    </AbsoluteFill>
  );
};
export const sakugaSfx = () => [{ at: SWITCH, src: 'transition-snap', vol: 0.45 }, { at: SETTLE, src: 'hit-weak', vol: 0.35 }];
