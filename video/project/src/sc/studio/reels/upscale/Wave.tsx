// radial-wave (process step 1, fresh protagonist). Kept (tuned): 17x9 = 153 cells, normalized distance dist = hypot(c-8, r-4)/hypot(8,4) from the geometric centre, wave 1 per cell
// seg(t, dist*.35, dist*.35+.18, outCubic) (start staggered by distance, travel constant .18), scale w1*(1+.5*sin(w1*pi)) (overshoot to ~1.5 mid-travel), wave 2 reversed (outer ring first)
// pulse sin(w2*pi) adds .8 scale, hard colour cut at pulse2>.3 with glow, whole timeline 114f (t = f/114, then held still).
// Changed: surface. Each "dot" is a cell of the real Upscale overview screenshot (the 17x9 tiles re-assemble the frame as the wave passes), cell size 101x120 css-1.2x instead of 10px dots.
// Cells are flush (no gap, square) so text stays whole; pulse scale increment .28 (card .8; tiles overlap). Colours: the two-tone dots become the real pixels (wave 1) and a lime outline + glow (wave 2 peak, hard cut as in the card). Opacity .25+.75*w1 (+pulse) so the final tiles are 100% (card leaves
// dots at .75). Wave 2 start moved to .58+(1-dist)*.22 (card pit: centre dot's window ended at 1.02 -> the shot did not rest); ends at .95, 19f of true stillness.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, seg } from '../../../Motion';
import { ChapterPill, Shot, STEPS } from './common';

const COLS = 17, ROWS = 9, CX = 8, CY = 4, MAXD = Math.hypot(8, 4);
const K = 1.2, OX = 96, CW = (1440 * K) / COLS, CH = (900 * K) / ROWS, GAP = 0;
const CELLS = Array.from({ length: ROWS * COLS }, (_, i) => { const r = Math.floor(i / COLS), c = i % COLS; return { r, c, dist: Math.hypot(c - CX, r - CY) / MAXD }; });

export const Wave: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 114);
  const file = STEPS[0].file;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      {CELLS.map(({ r, c, dist }, i) => {
        const w1 = seg(t, dist * 0.35, dist * 0.35 + 0.18, E.outCubic);
        const w2s = 0.58 + (1 - dist) * 0.22;
        const w2 = seg(t, w2s, w2s + 0.15);
        const p2 = Math.sin(w2 * Math.PI);
        const s = w1 * (1 + 0.5 * Math.sin(w1 * Math.PI)) + p2 * 0.8 * 0.35;
        if (s <= 0.001) return null;
        const hot = p2 > 0.3;
        const x = OX + c * CW, y = r * CH;
        return (
          <div key={i} style={{ position: 'absolute', left: x + GAP / 2, top: y + GAP / 2, width: CW - GAP, height: CH - GAP, overflow: 'hidden', borderRadius: 0, transform: `scale(${s})`, opacity: Math.min(1, 0.25 + w1 * 0.75 + p2 * 0.25), outline: hot ? `3px solid ${BRAND.lime}` : 'none', boxShadow: hot ? `0 0 26px ${BRAND.lime}` : 'none', zIndex: hot ? 2 : 1 }}>
            <Shot file={file} k={K} style={{ position: 'absolute', left: -(c * CW + GAP / 2), top: -(r * CH + GAP / 2) }} />
          </div>
        );
      })}
      <ChapterPill n={1} at={10} />
    </AbsoluteFill>
  );
};
