// row-embed (ui-entrance) on the real step frames. Kept (tuned): row i cue = 12 + i*9, 12f flight with bezier(0.3,0,0.25,1), perspective(900px) translateY(-120*air) rotateX(16deg*air),
// scale 1.06 -> 0.995 then a 4f out-quad press back to 1, empty slot patch under the flyer (gone 2f after landing), 2px accent seam on the bottom edge spreading from the
// centre in 5f (out-cubic) and fading by 8f with a 6px glow, camera pans steadily over the 68f row rain (here 5 rows, last lands at 60f).
// Changed: page paper patch -> the sampled panel/track colour of the same frame; flyers are crops of the real screenshot (real UI rows, never redrawn); seam amber -> lime;
// camera range limited so the 1440x900 frame never leaves the stage.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { CHAT, Key, PANEL, Pill, Shot, Stage, TRACK, camAt, clamp, stepFile } from './common';

type R = { x: number; y: number; w: number; h: number; c: string };
const SETS: Record<number, { rows: R[]; keys: Key[] }> = {
  7: {
    rows: [
      { x: 1150, y: 412, w: 282, h: 32, c: CHAT }, { x: 1150, y: 446, w: 282, h: 48, c: CHAT },
      { x: 1150, y: 496, w: 282, h: 32, c: CHAT }, { x: 1150, y: 531, w: 282, h: 32, c: CHAT },
      { x: 1146, y: 578, w: 294, h: 52, c: CHAT },
    ],
    keys: [{ f: 0, cx: 1020, cy: 360, z: 1.25 }, { f: 75, cx: 1020, cy: 470, z: 1.2 }, { f: 400, cx: 1020, cy: 480, z: 1.18 }],
  },
  8: {
    rows: [
      { x: 68, y: 820, w: 1372, h: 56, c: TRACK }, { x: 68, y: 764, w: 1372, h: 56, c: TRACK }, { x: 68, y: 708, w: 1372, h: 56, c: TRACK },
      { x: 68, y: 640, w: 1372, h: 38, c: PANEL }, { x: 68, y: 236, w: 1372, h: 42, c: PANEL },
    ],
    keys: [{ f: 0, cx: 720, cy: 520, z: 1.12 }, { f: 75, cx: 720, cy: 450, z: 1.12 }, { f: 400, cx: 720, cy: 440, z: 1.15 }],
  },
};

const FLY = Easing.bezier(0.3, 0, 0.25, 1);

export const Rows: React.FC<{ n: number }> = ({ n }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  const set = SETS[n];
  return (
    <AbsoluteFill>
      <Stage file={file} cam={camAt(f, set.keys)}>
        {set.rows.map((r, i) => {
          const cue = 12 + i * 9, land = cue + 12;
          const patch = f < land + 2 ? 1 : 0;
          let flyer: React.ReactNode = null;
          if (f >= cue && f < cue + 16) {
            const p = interpolate(f, [cue, cue + 12], [0, 1], { ...clamp, easing: FLY });
            const appear = interpolate(f, [cue, cue + 3], [0, 1], clamp);
            const scale = f < land ? 1.06 - 0.065 * p : interpolate(f, [land, land + 4], [0.995, 1], { ...clamp, easing: Easing.out(Easing.quad) });
            const air = 1 - p;
            flyer = (
              <div style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: 8, overflow: 'hidden', opacity: appear, transform: `perspective(900px) translateY(${-120 * air}px) rotateX(${16 * air}deg) scale(${scale})`, boxShadow: `0 ${30 * air}px ${60 * air}px rgba(0,0,0,${0.6 * air}), 0 0 ${24 * air}px ${BRAND.lime}${air > 0.3 ? '66' : '22'}`, zIndex: 3 }}>
                <div style={{ position: 'absolute', left: -r.x, top: -r.y }}><Shot file={file} /></div>
              </div>
            );
          }
          let seam: React.ReactNode = null;
          if (f >= land && f < land + 8) {
            const spread = interpolate(f, [land, land + 5], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
            const op = interpolate(f, [land, land + 2, land + 8], [1, 1, 0], clamp);
            const w = r.w * spread;
            seam = <div style={{ position: 'absolute', left: r.x + (r.w - w) / 2, top: r.y + r.h - 2, width: w, height: 2, background: BRAND.lime, boxShadow: `0 0 6px ${BRAND.lime}`, opacity: op, zIndex: 4 }} />;
          }
          return (
            <React.Fragment key={i}>
              {patch ? <div style={{ position: 'absolute', left: r.x - 2, top: r.y - 2, width: r.w + 4, height: r.h + 4, background: r.c, zIndex: 1 }} /> : null}
              {flyer}{seam}
            </React.Fragment>
          );
        })}
      </Stage>
      <Pill n={n} f={f} />
    </AbsoluteFill>
  );
};
