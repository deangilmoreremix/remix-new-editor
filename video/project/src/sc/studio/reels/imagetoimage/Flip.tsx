// card-flip-reveal (transition) ported from demos/transition/card-flip-reveal/CardFlipReveal.tsx.
// Kept (all tuned): perspective 1200, preserve-3d, backfaceVisibility hidden on both faces (back pre-rotated 180), flip 18f Easing.bezier(.55,0,.3,1) to 192 deg then
// 8f Easing.out(poly5) back to 180, start 18f + 10f stagger, side-edge sheen position 35->145 deg with peak 0.32 at 90 deg, real stillness after the last card (>= 40f).
// Changed: 2 cards of different sizes (landscape + portrait, matching the two clips' true aspect) on staggered heights; front = real crops of the studio screenshot,
// back = the 5 s result clip; light sheen on the dark surface; clip starts as each card lands.
import React from 'react';
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { Backdrop, Crop, Rect, TopPill, clamp, stepFile, STEPS } from './common';

const FLIP_START = 18, STAGGER = 10, FLIP_DUR = 18, SETTLE = 8, OVERSHOOT = 12;

type Card = { clip: string; x: number; y: number; w: number; h: number; file: string; R: Rect };
const CARDS = (clips: string[]): Card[] => [
  { clip: clips[1], x: 120, y: 410, w: 880, h: 495, file: stepFile(4), R: { x: 1040, y: 455, w: 720, h: 405 } },
  { clip: clips[0], x: 1210, y: 120, w: 520, h: 924, file: stepFile(1), R: { x: 380, y: 516, w: 311, h: 553 } },
];

const angleAt = (f: number, i: number) => {
  const s = FLIP_START + i * STAGGER;
  if (f < s + FLIP_DUR) return interpolate(f, [s, s + FLIP_DUR], [0, 180 + OVERSHOOT], { ...clamp, easing: Easing.bezier(0.55, 0, 0.3, 1) });
  return interpolate(f, [s + FLIP_DUR, s + FLIP_DUR + SETTLE], [180 + OVERSHOOT, 180], { ...clamp, easing: Easing.out(Easing.poly(5)) });
};
const Sheen: React.FC<{ angle: number }> = ({ angle }) => {
  const pos = interpolate(angle, [35, 145], [-25, 115], clamp);
  const op = Math.max(0, 1 - Math.abs(angle - 90) / 55);
  if (op <= 0.004) return null;
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: op, background: `linear-gradient(105deg, rgba(255,255,255,0) ${pos - 14}%, rgba(255,255,255,0.32) ${pos}%, rgba(255,255,255,0) ${pos + 14}%)` }} />;
};
const Face: React.FC<{ back?: boolean; children: React.ReactNode }> = ({ back, children }) => (
  <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', transform: back ? 'rotateY(180deg)' : undefined, borderRadius: 24, overflow: 'hidden', background: '#000', boxShadow: `0 0 0 3px ${BRAND.lime}, 0 0 40px ${BRAND.lime}66` }}>{children}</div>
);

export const Flip: React.FC<{ clips: string[] }> = ({ clips }) => {
  const f = useCurrentFrame();
  const cards = CARDS(clips);
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <Backdrop file={stepFile(4)} op={interpolate(f, [10, 28], [0.5, 0.16], clamp)} />
      {cards.map((c, i) => {
        const angle = angleAt(f, i);
        const land = FLIP_START + i * STAGGER + FLIP_DUR;
        const k = c.w / c.R.w;
        return (
          <div key={i} style={{ position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, perspective: 1200 }}>
            <div style={{ width: '100%', height: '100%', position: 'relative', transformStyle: 'preserve-3d', transform: `rotateY(${angle}deg)` }}>
              <Face><Crop file={c.file} R={c.R} k={k} /><Sheen angle={angle} /></Face>
              <Face back>
                <Sequence from={land - 8} layout="none"><ResultClip name={c.clip} style={{ width: c.w, height: c.h, position: 'absolute', left: 0, top: 0 }} /></Sequence>
                <Sheen angle={angle} />
              </Face>
            </div>
          </div>
        );
      })}
      <TopPill n={STEPS.length + 1} label="Result" op={interpolate(f, [4, 16], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
