// paper-craft-moves A masking-tape-slap. Kept verbatim: FLOAT 12-38, SLAP1 58, SLAP2 82, APPROACH 6f, FREEZE 2f, wobble rot +-1.5deg sin(.16) / bob +-5px sin(.11) with amp envelope
// (rise 8f, x0.45 after tape 1, frozen to 0 in 2f at tape 2), tape scale 1.45->1, rotate -16 -> +7 overshoot -> settle in 4f, one-frame scaleY .72/.9 squash, torn 14-pt clip-path, 2px sink,
// shadow 34px->8px / .22->.1. Changed: card = real masked screenshot crop (rounded, lime outline), tapes sized for the 1300px card, step pill on top.
import React from 'react';
import { useCurrentFrame, interpolate, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, Crop, Rect, TopPill, clamp, stepFile, stepLabel } from './common';

const FLOAT_START = 12, FLOAT_END = 38, SLAP1 = 58, SLAP2 = 82, APPROACH = 6, FREEZE = 2;
const amp = (f: number) => interpolate(f, [FLOAT_END, FLOAT_END + 8], [0, 1], clamp) * interpolate(f, [SLAP1, SLAP1 + 4], [1, 0.45], clamp);
const rawRot = (f: number) => amp(f) * 1.5 * Math.sin((f - FLOAT_END) * 0.16);
const rawBob = (f: number) => amp(f) * 5 * Math.sin((f - FLOAT_END) * 0.11);
const frozen = (f: number, raw: (x: number) => number) => (f <= SLAP2 ? raw(f) : interpolate(f, [SLAP2, SLAP2 + FREEZE], [raw(SLAP2), 0], { extrapolateRight: 'clamp' }));

const Tape: React.FC<{ frame: number; land: number; cx: number; cy: number; rot: number; fromX: number; fromY: number; tw: number }> = ({ frame, land, cx, cy, rot, fromX, fromY, tw }) => {
  if (frame < land - APPROACH) return null;
  const t = interpolate(frame, [land - APPROACH, land], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const th = tw * 0.2125;
  const r = interpolate(frame, [land - APPROACH, land, land + 4], [rot - 16, rot + 7, rot], { easing: Easing.out(Easing.quad), ...clamp });
  const sy = frame === land ? 0.72 : frame === land + 1 ? 0.9 : 1;
  return (
    <div style={{ position: 'absolute', left: cx - tw / 2, top: cy - th / 2, width: tw, height: th, transform: `translate(${fromX * (1 - t)}px, ${fromY * (1 - t)}px) rotate(${r}deg) scale(${interpolate(t, [0, 1], [1.45, 1])}) scaleY(${sy})`, opacity: interpolate(frame, [land - APPROACH, land - APPROACH + 2], [0, 0.88], { extrapolateRight: 'clamp' }), zIndex: 5,
      background: 'linear-gradient(90deg, rgba(222,218,206,0.95) 0%, rgba(236,232,220,0.95) 30%, rgba(220,216,204,0.95) 60%, rgba(230,226,214,0.95) 100%)',
      clipPath: 'polygon(0% 8%, 2.5% 0%, 97% 3%, 100% 12%, 98.2% 30%, 100% 52%, 98% 74%, 100% 90%, 96.5% 100%, 3% 97%, 0% 88%, 1.8% 64%, 0% 42%, 2% 22%)', boxShadow: '0 1px 3px rgba(0,0,0,0.15)' }} />
  );
};

export const TapeSlap: React.FC<{ n: number; R: Rect; k: number; bgFile?: string; tw?: number; dy?: number }> = ({ n, R, k, bgFile, tw = 420, dy = 40 }) => {
  const f = useCurrentFrame();
  const W = R.w * k, H = R.h * k;
  const CX = (1920 - W) / 2, CY = (1080 - H) / 2 + dy;
  const floatY = interpolate(f, [FLOAT_START, FLOAT_END], [-120, 0], { easing: Easing.out(Easing.cubic), ...clamp });
  const floatOp = interpolate(f, [FLOAT_START, FLOAT_START + 10], [0, 1], clamp);
  const rot = frozen(f, rawRot), bob = frozen(f, rawBob);
  const sink = interpolate(f, [SLAP2, SLAP2 + FREEZE], [0, 2], clamp);
  const shOff = interpolate(f, [SLAP2, SLAP2 + FREEZE], [16, 3], clamp);
  const shBlur = interpolate(f, [SLAP2, SLAP2 + FREEZE], [34, 8], clamp);
  const shA = interpolate(f, [SLAP2, SLAP2 + FREEZE], [0.55, 0.3], clamp);
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <Backdrop file={bgFile ?? stepFile(n)} op={0.16} />
      <TopPill n={n} label={stepLabel(n)} />
      <div style={{ position: 'absolute', left: CX, top: CY, transform: `translateY(${floatY + bob + sink}px) rotate(${rot}deg)`, opacity: floatOp }}>
        <Crop file={stepFile(n)} R={R} k={k} radius={28} style={{ border: `3px solid ${BRAND.lime}`, boxSizing: 'content-box', boxShadow: `0 ${shOff}px ${shBlur}px rgba(0,0,0,${shA}), 0 0 36px ${BRAND.lime}33` }} />
      </div>
      <Tape frame={f} land={SLAP1} cx={CX + 60} cy={CY + dy * 0 + 42} rot={-45} fromX={-200} fromY={-150} tw={tw} />
      <Tape frame={f} land={SLAP2} cx={CX + W - 60} cy={CY + H - 42} rot={-45} fromX={200} fromY={150} tw={tw} />
    </div>
  );
};
