// CHAPTERS 3-4: list-reveal (ui-entrance). The screenshot is sliced into six horizontal rows (the "menu items"). Each row finds its
// place by scale (0.78 -> 1, outBack, tiny overshoot) with a small translateY, 0.09 stagger; the whole list drifts linearly upward
// on its own layer. Two uncoupled motions.
// Kept from the demo: stagger 0.09, window 0.24 starting at 0.06, ease E.outBack, scale 0.78 + p*0.22, opacity min(1, p*2.2),
// container drift linear over the whole 108f timeline (never returns to 0), drift > 2x the per-item offset, 6 items, nowrap.
// Changed: the placeholder rows are real slices of the screenshot (0.9 scale, 135px each, 12px gap); the numbers are in screen px
// (design 4x): drift +/-50 (design 16 -> kept ratio ~2x the 48px item offset), item offset 48 (design 14).
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import type { StudioSfx } from '../../StudioFilm';
import { Crop, LIME, Pill, Stage, stepOf } from './common';

const DUR = 108, SC = 0.9, GAPY = 12;

export const listSfx = (): StudioSfx[] => [{ at: 6, src: 'swoosh-quick', vol: 0.28 }, { at: 70, src: 'sparkle-touch', vol: 0.2 }];

/** cuts = 7 y boundaries (CSS px of the 1440x900 screenshot) chosen in the gaps between UI rows, so no row of text is sliced. */
export const ListReveal: React.FC<{ i: number; cuts: number[] }> = ({ i, cuts }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const t = Math.min(1, f / (DUR - 1));
  const LIST_H = (cuts[6] - cuts[0]) * SC + 5 * GAPY;
  return (
    <Stage>
      <div style={{ position: 'absolute', left: (1920 - 1440 * SC) / 2, top: (1080 - LIST_H) / 2, width: 1440 * SC, height: LIST_H, transform: `translateY(${lerp(t, 50, -50)}px)` }}>
        {Array.from({ length: 6 }).map((_, k) => {
          const p = seg(t, 0.06 + k * 0.09, 0.06 + k * 0.09 + 0.24, E.outBack);
          const pc = Math.max(0, p);
          const y0 = cuts[k], bh = (cuts[k + 1] - y0) * SC;
          return (
            <div key={k} style={{ position: 'absolute', left: 0, top: (y0 - cuts[0]) * SC + k * GAPY, width: 1440 * SC, height: bh, opacity: Math.min(1, p * 2.2), transform: `scale(${0.78 + pc * 0.22}) translateY(${lerp(pc, 48, 0)}px)`, whiteSpace: 'nowrap' }}>
              <Crop file={file} x={0} y={y0} w={1440} h={cuts[k + 1] - y0} scale={SC} style={{ borderRadius: 14, boxShadow: `0 0 0 1.5px ${LIME}55` }} />
            </div>
          );
        })}
      </div>
      <Pill i={i} top={986} />
    </Stage>
  );
};
