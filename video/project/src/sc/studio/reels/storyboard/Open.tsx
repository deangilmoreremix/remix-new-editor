// OPEN: stroke-segment-build (opening). "STORYBOARD" is split into disconnected butt-cap stroke segments that light up in a
// scrambled order; the key segments land last, then the whole word pulses once and holds still.
// Kept from the demo: butt caps (no round joins), unlit segments are not rendered, 12px slide along the stroke direction + opacity
// 0->1 over 6f (out cubic), key segments last, pulse 1 -> peak -> 1 over 8f (out cubic), >= 30f true stillness at the end.
// Changed: ten letters need ~41 segments, so the stagger is 2f (not 6f) to keep the same ~95f build; pulse peak 1.08 (card allows up to 1.10).
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { rand } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Stage } from './common';

type Seg = [number, number, number, number];
const hb = (y: number, a = 0, b = 128): Seg => [a, y, b, y];
const vb = (x: number, a: number, b: number): Seg => [x, a, x, b];
const LETTERS: { c: string; segs: Seg[]; key?: number[] }[] = [
  { c: 'S', segs: [hb(15), vb(15, 0, 125), hb(110), vb(113, 95, 220), hb(205)] },
  { c: 'T', segs: [hb(15), vb(64, 0, 220)], key: [1] },
  { c: 'O', segs: [hb(15, 15, 113), vb(15, 0, 220), vb(113, 0, 220), hb(205, 15, 113)] },
  { c: 'R', segs: [vb(15, 0, 220), hb(15, 15, 113), vb(113, 0, 125), hb(110, 15, 113), [60, 110, 118, 220]] },
  { c: 'Y', segs: [[6, 0, 64, 112], [122, 0, 64, 112], vb(64, 110, 220)] },
  { c: 'B', segs: [vb(15, 0, 220), hb(15, 15, 98), vb(113, 25, 95), hb(110, 15, 98), vb(113, 125, 195), hb(205, 15, 98)], key: [0] },
  { c: 'O', segs: [hb(15, 15, 113), vb(15, 0, 220), vb(113, 0, 220), hb(205, 15, 113)] },
  { c: 'A', segs: [[4, 220, 58, 0], [124, 220, 70, 0], hb(155, 30, 98)] },
  { c: 'R', segs: [vb(15, 0, 220), hb(15, 15, 113), vb(113, 0, 125), hb(110, 15, 113), [60, 110, 118, 220]] },
  { c: 'D', segs: [vb(15, 0, 220), hb(15, 15, 98), hb(205, 15, 98), vb(113, 25, 195)], key: [0] },
];
const ADV = 176;
const ALL = LETTERS.flatMap((L, li) => L.segs.map((s, si) => ({ s: [s[0] + li * ADV, s[1], s[2] + li * ADV, s[3]] as Seg, key: !!L.key?.includes(si) })));
// seeded shuffle of the non-key segments, key segments last (they make the word readable)
const NON_KEY = ALL.map((_, i) => i).filter((i) => !ALL[i].key).map((i) => ({ i, r: rand(i + 7.31) })).sort((a, b) => a.r - b.r).map((o) => o.i);
const ORDER = [...NON_KEY, ...ALL.map((_, i) => i).filter((i) => ALL[i].key)];
const RANK = ORDER.reduce<number[]>((acc, idx, k) => { acc[idx] = k; return acc; }, []);

const FIRST = 8, STEP = 2, SEG_IN = 6;
export const OPEN_LAND = FIRST + (ALL.length - 1) * STEP + SEG_IN; // last segment settled
const PULSE_END = OPEN_LAND + 8;
const OX = (1920 - (LETTERS.length * ADV - 48)) / 2, OY = (1080 - 220) / 2;

export const OpenTitle: React.FC = () => {
  const f = useCurrentFrame();
  const pulse = interpolate(f, [OPEN_LAND, OPEN_LAND + 3, PULSE_END], [1, 1.08, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Stage>
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, transform: pulse === 1 ? undefined : `scale(${pulse})`, transformOrigin: '50% 50%' }}>
        {ALL.map((a, i) => {
          const start = FIRST + RANK[i] * STEP;
          if (f < start) return null;
          const t = interpolate(f, [start, start + SEG_IN], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const [x1, y1, x2, y2] = a.s;
          const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
          const sl = 12 * (1 - t);
          const ox = (-dx / len) * sl, oy = (-dy / len) * sl;
          return <line key={i} x1={OX + x1 + ox} y1={OY + y1 + oy} x2={OX + x2 + ox} y2={OY + y2 + oy} stroke={BRAND.lime} strokeWidth={30} strokeLinecap="butt" opacity={t} />;
        })}
      </svg>
    </Stage>
  );
};
