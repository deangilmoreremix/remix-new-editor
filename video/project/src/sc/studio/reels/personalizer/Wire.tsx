// wall-reveal-moves, variant C = wireframe-draw-on (the first 15 reels used A bento-light-up and B grid-wave-flip). Port of demos/ui-entrance/wall-reveal-moves/WireframeDrawOn.tsx.
// Kept: hold 20 f; blueprint groups drawn in staggered, each group 30 f -> here 24 f, boxes +stagger f (pathLength=1, dashoffset 1->0, grey 2.5 px round);
// ~6 f breath between the last line and the scan; lime vertical scan line crosses left -> right in 30 f with bezier(0.55,0,0.25,1)-style ease, the REAL
// screenshot is revealed by a clip-path inset driven by the SAME scan value as the line (one source), blueprint lines are clipped away behind the front,
// line fades in 4 f / out 8 f; true stillness >= 15 f afterwards.
// Changed: the blueprint boxes outline the real UI regions of the screenshot (measured on the still), not a redrawn dashboard; accent amber -> lime.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, seg } from '../../../Motion';
import { Cr, LIME, Pill, cl, type R } from './common';

export type Group = { start: number; stagger: number; boxes: R[] };
export const wireSfx = (at: number) => [{ at, src: 'sweep-short', vol: 0.35 }];

export const Wire: React.FC<{ n: number; file: string; crop: R; groups: Group[]; scanAt?: number }> = ({ n, file, crop, groups, scanAt }) => {
  const f = useCurrentFrame();
  const cw = crop[2] - crop[0], ch = crop[3] - crop[1];
  const s = Math.min(1640 / cw, 930 / ch);
  const w = cw * s, h = ch * s;
  const end = Math.max(...groups.map((g) => g.start + (g.boxes.length - 1) * g.stagger + 24));
  const scan0 = scanAt ?? end + 6, scan1 = scan0 + 30;
  const p = seg(f, scan0, scan1, E.inOutCubic);
  const lineO = interpolate(f, [scan0 - 4, scan0, scan1 - 2, scan1 + 6], [0, 1, 1, 0], cl);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <Pill n={n} f={f} />
      <div style={{ position: 'absolute', left: 960 - w / 2, top: 60 + (1080 - 60 - h) / 2, width: w, height: h, borderRadius: 18, background: '#080b10', boxShadow: `0 0 0 1px rgba(255,255,255,0.08)` }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 18, overflow: 'hidden', clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}><Cr file={file} r={crop} s={s} /></div>
        <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0, clipPath: `inset(0 0 0 ${p * 100}%)` }}>
          {groups.flatMap((g, gi) => g.boxes.map((b, i) => {
            const t = seg(f, g.start + i * g.stagger, g.start + i * g.stagger + 24, E.outCubic);
            if (t <= 0) return null;
            return <rect key={`${gi}-${i}`} x={(b[0] - crop[0]) * s} y={(b[1] - crop[1]) * s} width={(b[2] - b[0]) * s} height={(b[3] - b[1]) * s} rx={10} fill="none" stroke="#8f9aa6" strokeWidth={2.5} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - t} />;
          }))}
        </svg>
        {lineO > 0 && <div style={{ position: 'absolute', top: -6, bottom: -6, left: p * w - 2, width: 4, borderRadius: 2, background: LIME, opacity: lineO, boxShadow: `0 0 14px ${LIME}, 0 0 38px ${LIME}aa` }} />}
      </div>
    </AbsoluteFill>
  );
};
