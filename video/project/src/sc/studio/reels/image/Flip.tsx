// card-flip-reveal (transition) ported from demos/transition/card-flip-reveal/CardFlipReveal.tsx.
// Kept (all tuned): perspective 1200, preserve-3d, backfaceVisibility hidden on both faces (back pre-rotated 180), flip 18 f Easing.bezier(.55,0,.3,1) to 192 deg then 8 f
// Easing.out(poly5) back to 180 (12 deg overshoot), start 18 f + 10 f stagger per card, side-edge sheen position 35->145 deg (-25% -> 115%) with sin-like peak 1 at 90 deg (0.32), still after the last card.
// Changed: placeholder cards -> 2 cards (one per result clip): FRONT = a real crop of the final result screenshot, BACK = the 5 s AI result clip (the "so what" of the screen);
// sheen is a light band (the surface is dark; the demo's darkening is for white cards). The result screenshot sits behind, dimmed after the opening hold. Clips start when each card lands.
import React from 'react';
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { Crop, PageStage, Rect, clamp, stepFile, Pill } from './common';

const CW = 800, CH = 450, GAP = 60;
const X0 = (1920 - (CW * 2 + GAP)) / 2, Y = (1080 - CH) / 2;
const FLIP_START = 18, STAGGER = 10, FLIP_DUR = 18, SETTLE = 8, OVERSHOOT = 12;

const FRONTS: Rect[] = [{ x: 560, y: 170, w: CW, h: CH }, { x: 928, y: 20, w: CW, h: CH }];

const angleAt = (f: number, i: number) => {
  const s = FLIP_START + i * STAGGER;
  if (f < s + FLIP_DUR) return interpolate(f, [s, s + FLIP_DUR], [0, 180 + OVERSHOOT], { ...clamp, easing: Easing.bezier(0.55, 0, 0.3, 1) });
  return interpolate(f, [s + FLIP_DUR, s + FLIP_DUR + SETTLE], [180 + OVERSHOOT, 180], { ...clamp, easing: Easing.out(Easing.poly(5)) });
};

const Sheen: React.FC<{ angle: number }> = ({ angle }) => {
  const pos = interpolate(angle, [35, 145], [-25, 115], clamp);
  const op = Math.max(0, 1 - Math.abs(angle - 90) / 55);
  if (op <= 0.004) return null;
  return <div style={{ position: 'absolute', inset: 0, borderRadius: 24, pointerEvents: 'none', opacity: op, background: `linear-gradient(105deg, rgba(255,255,255,0) ${pos - 14}%, rgba(255,255,255,0.32) ${pos}%, rgba(255,255,255,0) ${pos + 14}%)` }} />;
};

const FlipCard: React.FC<{ i: number; clip: string; frame: number }> = ({ i, clip, frame }) => {
  const angle = angleAt(frame, i);
  const land = FLIP_START + i * STAGGER + FLIP_DUR;
  return (
    <div style={{ position: 'absolute', left: X0 + i * (CW + GAP), top: Y, width: CW, height: CH, perspective: 1200 }}>
      <div style={{ width: '100%', height: '100%', position: 'relative', transformStyle: 'preserve-3d', transform: `rotateY(${angle}deg)` }}>
        <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', borderRadius: 24, overflow: 'hidden', boxShadow: `0 0 0 3px ${BRAND.lime}, 0 0 40px ${BRAND.lime}66` }}>
          <Crop file={stepFile(7)} rect={FRONTS[i]} />
          <Sheen angle={angle} />
        </div>
        <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', transform: 'rotateY(180deg)', borderRadius: 24, overflow: 'hidden', background: '#000', boxShadow: `0 0 0 3px ${BRAND.lime}, 0 0 40px ${BRAND.lime}66` }}>
          <Sequence from={land - 8} layout="none"><ResultClip name={clip} style={{ width: CW, height: CH, position: 'absolute', left: 0, top: 0 }} /></Sequence>
          <Sheen angle={angle} />
        </div>
      </div>
    </div>
  );
};

export const Flip: React.FC<{ clips: string[] }> = ({ clips }) => {
  const frame = useCurrentFrame();
  const dim = interpolate(frame, [10, 28], [1, 0.3], clamp);
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <PageStage file={stepFile(7)} style={{ filter: `brightness(${dim})` }} />
      {clips.map((c, i) => <FlipCard key={c} i={i} clip={c} frame={frame} />)}
      <Pill n={8} label="Result" op={interpolate(frame, [4, 16], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
