// RESULT: card-flip-reveal (transition). results is empty, so the chapter uses the FINAL step screenshot (prompt-library) only:
// front = a real prompt card, back = a real template thumbnail from the same screenshot (the prompt's "outcome").
// Kept from CardFlipReveal.tsx: perspective 1200, preserve-3d, backface hidden, back pre-rotated 180, flip 18 f bezier(.55,0,.3,1) to 192 deg (12 deg
// overshoot) then 8 f out(poly 5) to 180, side-edge sheen band moving with the angle (35..145 deg, peak at 90), stagger 10 f/card, 4 cards (<=4),
// everything dead still >= 40 f at the end (here ~90 f).
// Changed: sheen is a darkening band (as in the demo) over real images, 2x2 grid, lime rim on flipped backs, dimmed blurred final screenshot behind,
// slow 1->1.05 camera push so the long hold is not frozen.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { LIME, ResultPill, Shot, Stage, View } from './common';

const START = 20, STAG = 10, DUR = 18, SET = 8, OVER = 12;
export const flipSfx = (): StudioSfx[] => [0, 1, 2, 3].map((k) => ({ at: START + k * STAG + DUR + 4, src: 'hit-weak', vol: 0.3 })).concat([{ at: 6, src: 'air-woosh-quick', vol: 0.22 }]);

const angleAt = (f: number, k: number) => {
  const s = START + k * STAG;
  if (f < s + DUR) return interpolate(f, [s, s + DUR], [0, 180 + OVER], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.55, 0, 0.3, 1) });
  return interpolate(f, [s + DUR, s + DUR + SET], [180 + OVER, 180], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.poly(5)) });
};
const Sheen: React.FC<{ a: number }> = ({ a }) => {
  const pos = interpolate(a, [35, 145], [-25, 115], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const op = Math.max(0, 1 - Math.abs(a - 90) / 55);
  if (op <= 0.004) return null;
  return <div style={{ position: 'absolute', inset: 0, opacity: op, pointerEvents: 'none', background: `linear-gradient(105deg, rgba(0,0,0,0) ${pos - 14}%, rgba(0,0,0,0.5) ${pos}%, rgba(0,0,0,0) ${pos + 14}%)` }} />;
};

const FILE = 'prompt-library';
const CW = 604, CH = 195, GX = 50, GY = 50;
// fronts: prompt cards (428x138 css); backs: template thumbnails (318x102 css windows)
const FRONT: [number, number][] = [[100, 509], [540, 509], [980, 509], [100, 660]];
const BACK: [number, number][] = [[1091, 240], [100, 240], [431, 232], [761, 228]];

export const Flip: React.FC = () => {
  const f = useCurrentFrame();
  const push = interpolate(f, [0, 177], [1, 1.05]);
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: -40, filter: 'blur(14px) brightness(0.3)' }}><Shot file={FILE} style={{ transform: 'scale(1.5)', transformOrigin: '0 0', marginLeft: -60, marginTop: -90 }} /></div>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push})` }}>
        {FRONT.map((fr, k) => {
          const a = angleAt(f, k);
          const col = k % 2, row = Math.floor(k / 2);
          const x = 960 - (CW * 2 + GX) / 2 + col * (CW + GX), y = 540 - (CH * 2 + GY) / 2 + row * (CH + GY) + 20;
          const inP = interpolate(f, [2 + k * 3, 14 + k * 3], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
          const rim = Math.min(1, Math.max(0, (a - 150) / 30));
          return (
            <div key={k} style={{ position: 'absolute', left: x, top: y + (1 - inP) * 40, width: CW, height: CH, perspective: 1200, opacity: inP }}>
              <div style={{ width: '100%', height: '100%', position: 'relative', transformStyle: 'preserve-3d', transform: `rotateY(${a}deg)` }}>
                <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', borderRadius: 22, overflow: 'hidden', border: '2px solid rgba(255,255,255,0.16)', boxSizing: 'border-box', background: '#0b0b0b' }}>
                  <View file={FILE} x={fr[0]} y={fr[1]} w={428} h={138} s={CW / 428} />
                  <Sheen a={a} />
                </div>
                <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', transform: 'rotateY(180deg)', borderRadius: 22, overflow: 'hidden', boxSizing: 'border-box', border: `3px solid ${LIME}`, boxShadow: `0 0 ${40 * rim}px ${LIME}aa` }}>
                  <View file={FILE} x={BACK[k][0]} y={BACK[k][1]} w={318} h={102.7} s={CW / 318} />
                  <Sheen a={a} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <ResultPill />
    </Stage>
  );
};
