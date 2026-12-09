// list-reveal (ui-entrance), ported from demos/ui-entrance/list-reveal/ListReveal.tsx.
// Kept (all tuned): per-item window seg(t, 0.06+i*0.09, +0.24, E.outBack), scale(0.78+p*0.22) + translateY(14 -> 0 design px), opacity min(1, p*2.2) (items are opaque cards),
// container drifts linearly translateY(16 -> -16 design px) over the whole 108f clip, two decoupled layers, drift does not return. 108f timeline then the last frame held.
// Changed (variant vs the slice-rows form in the first reels): items are hand-picked real card crops (not equal slices) stacked as a right-hand column over the full screenshot
// dimmed and slowly drifting behind; design px x4 (1920 stage). Each item carries a lime hairline; the item matching the step highlight gets a lime outline.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Crop, Pill, Rect } from './common';

export const ListStack: React.FC<{ n: number; file: string; items: Rect[]; k: number; gap?: number; hi?: number; cx?: number }> = ({ n, file, items, k, gap = 30, hi = -1, cx = 1330 }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 108);
  const hs = items.map((r) => r.h * k);
  const total = hs.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  const w = items[0].w * k;
  let y = 0;
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      {/* dimmed context, slow drift */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, overflow: 'hidden', opacity: 0.32, filter: 'brightness(0.8)' }}>
        <div style={{ position: 'absolute', left: -140, top: lerp(t, -40, -90) }}><Crop file={file} R={{ x: 0, y: 0, w: 2000, h: 1224 }} k={0.96} /></div>
      </div>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg,rgba(5,7,11,0.1),rgba(5,7,11,0.72) 55%)' }} />
      <div style={{ position: 'absolute', left: cx - w / 2, top: (1080 - total) / 2 + lerp(t, 64, -64) }}>
        {items.map((r, i) => {
          const p = seg(t, 0.06 + i * 0.09, 0.06 + i * 0.09 + 0.24, E.outBack);
          const top = y; y += hs[i] + gap;
          return (
            <div key={i} style={{ position: 'absolute', left: 0, top, width: w, height: hs[i], opacity: Math.min(1, p * 2.2), transform: `scale(${0.78 + Math.max(0, p) * 0.22}) translateY(${lerp(Math.max(0, p), 56, 0)}px)`,
              borderRadius: 26, overflow: 'hidden', boxShadow: i === hi ? `0 0 0 4px ${BRAND.lime}, 0 0 40px ${BRAND.lime}66, 0 24px 60px rgba(0,0,0,.6)` : `0 0 0 2px ${BRAND.lime}33, 0 24px 60px rgba(0,0,0,.6)` }}>
              <Crop file={file} R={r} k={k} />
            </div>
          );
        })}
      </div>
      <Pill n={n} />
    </AbsoluteFill>
  );
};
