// rhythm-interrupt-moves C "strobe-black-frames" (demos/rhythm/rhythm-interrupt-moves/StrobeBlackFrames.tsx) on the real Record screenshot.
// Kept (tuned): slow push base -> base*1.05 over f0-80 (Easing.in quad), black #0c0c0c flashes at the written frame table [40,48,55,61,66,70,73,76,79] (2 f each, gaps converge 8 -> 3), last flash covers 79-80,
// at f81 hard cut (zero tween) to base*1.35 with the same transform-origin pinned on the target, 2 f brightness .88 hammer pulse (81-82), then still (>= 50 f). Used once in the whole reel (card limit).
// Changed: FakeDashboard -> real screenshot; base scale 1.3 (so the 1.35 cut lands at 1.755, texture stays sharp); the pill is drawn above the black layer's reach (it blacks out with the frame, as the card's label does).
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { PAGE, CL, Pill, Shot } from './common';

const FLASHES = [40, 48, 55, 61, 66, 70, 73, 76, 79];
const BASE = 1.3;
const O: [number, number] = [402, 433];
const T: [number, number] = [520, 540];

export const StrobeReel: React.FC<{ f: number; step: number }> = ({ f, step }) => {
  const black = FLASHES.some((f0) => f >= f0 && f <= f0 + 1);
  const s = f < 81 ? interpolate(f, [0, 80], [BASE, BASE * 1.05], { ...CL, easing: Easing.in(Easing.quad) }) : BASE * 1.35;
  const b = f >= 81 && f <= 82 ? 0.88 : 1;
  return (
    <AbsoluteFill style={{ background: PAGE, overflow: 'hidden', filter: `brightness(${b})` }}>
      <div style={{ position: 'absolute', left: T[0] - O[0], top: T[1] - O[1], width: 1440, height: 900, transformOrigin: `${O[0]}px ${O[1]}px`, transform: `scale(${s})` }}>
        <Shot file="record" />
      </div>
      <Pill step={step} f={f} a={0} b={8} />
      {black ? <AbsoluteFill style={{ background: '#0c0c0c', zIndex: 100 }} /> : null}
    </AbsoluteFill>
  );
};
