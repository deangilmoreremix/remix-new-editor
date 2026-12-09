// card-flip-reveal (transition), ported from demos/transition/card-flip-reveal/CardFlipReveal.tsx. Kept (all tuned): perspective 1200, preserve-3d, both faces backface hidden (back pre-rotated 180),
// flip 18f Easing.bezier(0.55,0,0.3,1) to 192 deg (12 deg overshoot) then 8f out(poly(5)) to 180, stagger 10f/card (3 cards), side-edge sheen: darker band gradient moving with the angle
// (pos 35..145 -> -25..115, strength sin-like peak at 90 deg, 0.32), all cards truly still at the end. Fronts and backs are real crops of the final step screenshot.
// Changed: no grey placeholder card / numbers: front = one region of the screenshot, back = a different region of the same screenshot (UI -> the other half of the work); lime outline;
// title "Result"; flips start at f40 (cards slide in first); a very slow float/push after the flips keeps the still alive (no flip is re-triggered).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { E, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Crop, Rect, stepFile, STEPS } from './common';

const CW = 540, CH = 360, GAP = 60, X0 = (1920 - (CW * 3 + GAP * 2)) / 2, Y = 400;
const FRONT: Rect[] = [{ x: 130, y: 415, w: 765, h: 510 }, { x: 1050, y: 415, w: 765, h: 510 }, { x: 128, y: 110, w: 765, h: 510 }];
const BACK: Rect[] = [{ x: 560, y: 430, w: 765, h: 510 }, { x: 128, y: 700, w: 765, h: 510 }, { x: 1200, y: 100, w: 765, h: 510 }];
const START = 40, STAGGER = 10, DUR = 18, SETTLE = 8, OVER = 12;

const angleAt = (f: number, i: number) => {
  const s = START + i * STAGGER;
  if (f < s + DUR) return interpolate(f, [s, s + DUR], [0, 180 + OVER], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.55, 0, 0.3, 1) });
  return interpolate(f, [s + DUR, s + DUR + SETTLE], [180 + OVER, 180], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.poly(5)) });
};
const Sheen: React.FC<{ angle: number }> = ({ angle }) => {
  const pos = interpolate(angle, [35, 145], [-25, 115], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const op = Math.max(0, 1 - Math.abs(angle - 90) / 55);
  if (op <= 0.004) return null;
  return <div style={{ position: 'absolute', inset: 0, borderRadius: 22, pointerEvents: 'none', opacity: op, background: `linear-gradient(105deg, rgba(0,0,0,0) ${pos - 14}%, rgba(0,0,0,0.5) ${pos}%, rgba(0,0,0,0) ${pos + 14}%)` }} />;
};
const face: React.CSSProperties = { position: 'absolute', inset: 0, backfaceVisibility: 'hidden', borderRadius: 22, overflow: 'hidden', border: `3px solid ${BRAND.lime}`, boxSizing: 'border-box', boxShadow: `0 0 36px ${BRAND.lime}44` };

export const Flip: React.FC = () => {
  const f = useCurrentFrame();
  const file = stepFile(STEPS.length);
  const push = 1 + seg(f, 90, 177) * 0.04;
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push})`, transformOrigin: '50% 55%' }}>
        <div style={{ position: 'absolute', top: 150, left: 0, right: 0, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 120, color: '#fff', opacity: seg(f, 0, 16, E.outCubic), transform: `translateY(${(1 - seg(f, 0, 16, E.outCubic)) * 30}px)` }}>Result</div>
        {[0, 1, 2].map((i) => {
          const a = angleAt(f, i);
          const enter = seg(f, 6 + i * 6, 30 + i * 6, E.outCubic);
          const float = seg(f, 90, 177) * (i - 1) * 6;
          return (
            <div key={i} style={{ position: 'absolute', left: X0 + i * (CW + GAP), top: Y + (1 - enter) * 120 + float, width: CW, height: CH, perspective: 1200, opacity: enter }}>
              <div style={{ width: '100%', height: '100%', position: 'relative', transformStyle: 'preserve-3d', transform: `rotateY(${a}deg)` }}>
                <div style={face}><Crop file={file} R={FRONT[i]} k={CW / FRONT[i].w} /><Sheen angle={a} /></div>
                <div style={{ ...face, transform: 'rotateY(180deg)' }}><Crop file={file} R={BACK[i]} k={CW / BACK[i].w} /><Sheen angle={a} /></div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
