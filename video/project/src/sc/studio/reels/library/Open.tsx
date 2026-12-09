// stroke-segment-build (opening): "LIBRARY" is cut into disconnected butt-cap strokes that light up in a scrambled order; the key
// segments (the ones that make the word readable) land last, then the whole word pulses once and holds still.
// Kept: butt caps, unlit segments are NOT rendered (true stillness at the end), 6f in-time per segment (opacity 0->1 + 12px slide along
// the stroke direction, out cubic), key segments last, pulse 1 -> peak -> 1 over 8f out cubic, >= 30f true still hold, 4 letters of
// the suspense held until ~70% of the build.
// Changed: 27 segments (demo 16) so the stagger is 3f (demo 6f) to land at f92 inside the 9-beat shot; pulse peak 1.08 (card allows
// up to 1.10); white strokes with the key segments in lime so the reveal moment pops on the near-black skin.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { rand } from '../../../Motion';
import { LIME, STUDIO_NAME, Stage } from './common';

type S4 = [number, number, number, number];
const hb = (y: number, a = 0, b = 128): S4 => [a, y, b, y];
const vb = (x: number, a: number, b: number): S4 => [x, a, x, b];
const LETTERS: { segs: S4[]; key?: number[] }[] = [
  { segs: [vb(15, 0, 220), hb(205, 15, 113)], key: [1] },                                              // L
  { segs: [hb(15, 24, 104), vb(64, 15, 205), hb(205, 24, 104)] },                                       // I
  { segs: [vb(15, 0, 220), hb(15, 15, 98), vb(113, 25, 95), hb(110, 15, 98), vb(113, 125, 195), hb(205, 15, 98)], key: [0] }, // B
  { segs: [vb(15, 0, 220), hb(15, 15, 113), vb(113, 0, 125), hb(110, 15, 113), [60, 110, 118, 220]] },  // R
  { segs: [[4, 220, 58, 0], [124, 220, 70, 0], hb(155, 30, 98)], key: [2] },                            // A
  { segs: [vb(15, 0, 220), hb(15, 15, 113), vb(113, 0, 125), hb(110, 15, 113), [60, 110, 118, 220]] },  // R
  { segs: [[6, 0, 64, 112], [122, 0, 64, 112], vb(64, 110, 220)] },                                    // Y
];
const ADV = 176;
const ALL = LETTERS.flatMap((L, li) => L.segs.map((s, si) => ({ s: [s[0] + li * ADV, s[1], s[2] + li * ADV, s[3]] as S4, key: !!L.key?.includes(si) })));
const NON_KEY = ALL.map((_, i) => i).filter((i) => !ALL[i].key).map((i) => ({ i, r: rand(i + 3.91) })).sort((a, b) => a.r - b.r).map((o) => o.i);
const ORDER = [...NON_KEY, ...ALL.map((_, i) => i).filter((i) => ALL[i].key)];
const RANK = ORDER.reduce<number[]>((acc, idx, k) => { acc[idx] = k; return acc; }, []);

const FIRST = 8, STEP = 3, SEG_IN = 6;
export const OPEN_LAND = FIRST + (ALL.length - 1) * STEP + SEG_IN;
const PULSE_END = OPEN_LAND + 8;
const WORD_W = LETTERS.length * ADV - 48, SC = 1.25;
const OX = (1920 - WORD_W * SC) / 2, OY = (1080 - 220 * SC) / 2;

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const pulse = interpolate(f, [OPEN_LAND, OPEN_LAND + 3, PULSE_END], [1, 1.08, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Stage>
      <svg aria-label={STUDIO_NAME} width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, transform: pulse === 1 ? undefined : `scale(${pulse})`, transformOrigin: '50% 50%' }}>
        {ALL.map((a, i) => {
          const start = FIRST + RANK[i] * STEP;
          if (f < start) return null;
          const t = interpolate(f, [start, start + SEG_IN], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const [x1, y1, x2, y2] = a.s;
          const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
          const sl = 12 * (1 - t);
          const ox = (-dx / len) * sl, oy = (-dy / len) * sl;
          return <line key={i} x1={OX + (x1 + ox) * SC} y1={OY + (y1 + oy) * SC} x2={OX + (x2 + ox) * SC} y2={OY + (y2 + oy) * SC} stroke={a.key ? LIME : '#ffffff'} strokeWidth={34} strokeLinecap="butt" opacity={t} />;
        })}
      </svg>
    </Stage>
  );
};
