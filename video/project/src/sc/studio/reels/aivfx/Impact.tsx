// impact-feedback, form B hit-counter. Result chapter.
// Kept: global frame remap (every layer driven by the remapped time t; each real hit freezes 2 f), hits at t = 30/60/90 (real = +2 f per earlier hit), cards fall 10 f before the hit with
// Easing.in(quad) (accelerating slam), 3 f squash on landing (scaleY 1 - .06 e^(-s/1.5)), counter pulse peaks 1.3/1.45/1.6 with e^(-t/2.4) decay and escalating tilt -2/-4/-6 deg that stays.
// Changed: the three "cards" are the real result frame crop + the two result clips (dashed slots); no digits anywhere (we never show counts), so damage numbers become a lime ring + spark burst
// and the combo counter is the "Result" pill itself (pulse + tilt escalate). The clips keep playing through the 2 f hit-stops (video cannot be remapped), clips loop if shorter than the chapter.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { LIME_EDGE, RESULTS, ResultPillBox, SHOT_L, SHOT_T, Shot, h } from './common';

const HITS_T = [30, 60, 90], STOP = 2;
const HITS_REAL = HITS_T.map((x, i) => x + i * STOP);
const PULSE = [1.3, 1.45, 1.6], TILT = [-2, -4, -6];
const SLOTS = [
  { x: 135, y: 60, w: 1650, h: 366 },   // result frame crop (k 1.35)
  { x: 150, y: 497, w: 900, h: 506 },   // clip 1 (landscape)
  { x: 1150, y: 450, w: 338, h: 600 },  // clip 2 (portrait)
];

export const Impact: React.FC = () => {
  const f = useCurrentFrame();
  let t = f;
  for (const r of HITS_REAL) t -= Math.min(Math.max(f - r, 0), STOP);
  const count = HITS_T.filter((x) => t >= x).length;
  let ps = 1, rot = 0;
  if (count > 0) { const i = count - 1; ps = 1 + (PULSE[i] - 1) * Math.exp(-(t - HITS_T[i]) / 2.4); rot = TILT[i]; }
  const body = (i: number) => {
    const s = SLOTS[i];
    const edge = { width: s.w, height: s.h, borderRadius: 22, overflow: 'hidden' as const, boxShadow: `${LIME_EDGE}, 0 18px 50px rgba(0,0,0,.55)`, background: '#000' };
    if (i === 0) return <div style={edge}><Shot file="results-grid" x={142} y={342} w={1224} h={271} k={1.35} /></div>;
    return <div style={edge}><ResultClip name={RESULTS[i - 1]} style={{ width: s.w, height: s.h, display: 'block' }} /></div>;
  };
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: SHOT_L, top: SHOT_T, opacity: 0.12, filter: 'blur(3px)' }}><Shot file="results-grid" /></div>
      {SLOTS.map((s, i) => <div key={'s' + i} style={{ position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, border: `3px dashed ${BRAND.lime}55`, borderRadius: 22, boxSizing: 'border-box' }} />)}
      {HITS_T.map((hit, i) => {
        if (t < hit - 10) return null;
        const s = SLOTS[i];
        const y = interpolate(t, [hit - 10, hit], [-s.h - 40, s.y], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad) });
        const squash = t >= hit ? 1 - 0.06 * Math.exp(-(t - hit) / 1.5) : 1;
        return <div key={'c' + i} style={{ position: 'absolute', left: s.x, top: y, transform: `scaleY(${squash})`, transformOrigin: 'bottom center' }}>{body(i)}</div>;
      })}
      {HITS_T.map((hit, i) => {
        const a = t - hit;
        if (a < 0 || a > 16) return null;
        const s = SLOTS[i], cx = s.x + s.w / 2, cy = s.y + s.h;
        const ring = interpolate(a, [0, 14], [80, 520], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
        return (
          <React.Fragment key={'fx' + i}>
            <div style={{ position: 'absolute', left: cx - ring / 2, top: cy - ring / 2, width: ring, height: ring, borderRadius: '50%', border: `5px solid ${BRAND.lime}`, opacity: interpolate(a, [0, 16], [0.8, 0]), boxSizing: 'border-box' }} />
            {Array.from({ length: 10 }).map((_, j) => {
              const ang = (j / 10) * Math.PI * 2 + (h(j + i * 9) - 0.5) * 0.5, d = (90 + h(j + 20 + i) * 160) * Math.min(1, a / 12);
              return <div key={j} style={{ position: 'absolute', left: cx + Math.cos(ang) * d - 4, top: cy + Math.sin(ang) * d * 0.7 - 4, width: 8, height: 8, borderRadius: 2, background: j % 2 ? '#fff' : BRAND.lime, opacity: 1 - a / 16 }} />;
            })}
          </React.Fragment>
        );
      })}
      <div style={{ position: 'absolute', left: 1560, top: 600, opacity: count === 0 ? 0.25 : 1, transformOrigin: 'center' }}><ResultPillBox scale={ps} rot={rot} /></div>
    </div>
  );
};
