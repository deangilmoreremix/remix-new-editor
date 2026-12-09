// beat-cut-moves form B paparazzi-flash (result; the studio has no result clips, so the final step screenshot is the result).
// Kept: live material first, then three hard cuts on the flashes (50/72/90 -> gaps 22f/18f), each cut = a different crop of the SAME frame (pano -> panel -> close-up, ordered
// wide-to-tight), white flash 0.95 -> 0 over 4f ease-out with +-2px seeded jitter, shutter settle scale 1.03 -> 1 over 6f and -16px sink to 0, the third crop holds >= 60f (here 117f).
// Changed: the three crops are real slices of review-and-arrange (full page / discovered-assets panel / right brand card) instead of Footage scale/origin; the live
// pre-roll is a slow drifting push of the full page. No cross-fades at the cuts (true hard cuts).
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, CL, F_REV, ResultPill, Shot, Stage, h } from './common';

const CUTS = [60, 82, 100];
const frame = (extra?: React.CSSProperties): React.CSSProperties => ({ position: 'absolute', borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}88, 0 24px 70px rgba(0,0,0,.55)`, ...extra });
export const Result: React.FC = () => {
  const f = useCurrentFrame();
  const idx = f < CUTS[0] ? -1 : f < CUTS[1] ? 0 : f < CUTS[2] ? 1 : 2;
  const since = idx < 0 ? 99 : f - CUTS[idx];
  const settle = interpolate(since, [0, 6], [0, 1], { ...CL, easing: Easing.out(Easing.quad) });
  const sc = 1 + 0.03 * (1 - settle), sink = -16 * (1 - settle);
  const jx = since < 2 ? (h(f * 3.1) - 0.5) * 4 : 0, jy = since < 2 ? (h(f * 7.7) - 0.5) * 4 : 0;
  const flash = idx >= 0 ? 0.95 * (1 - Easing.out(Easing.quad)(Math.min(1, since / 4))) : 0;
  const live = interpolate(f, [0, CUTS[0]], [0, 1], CL);
  const drift = interpolate(f, [CUTS[2], 207], [0, 1], CL);
  let body: React.ReactNode;
  if (idx < 0) body = <div style={frame({ left: 96, top: 0, transform: `translateY(${540 - 450 * 1.2 + (1 - live) * 0}px) rotateZ(${(1 - live) * -2}deg) scale(${1.2 + live * 0.06})`, transformOrigin: '0 0', width: 1440, height: 900, borderRadius: 14 })}><Shot file={F_REV} /></div>;
  else if (idx === 0) body = <div style={frame({ left: 96, top: 0, width: 1440, height: 900, transformOrigin: '0 0', transform: 'scale(1.2)', borderRadius: 14 })}><Shot file={F_REV} /></div>;
  else if (idx === 1) body = <div style={frame({ left: 960 - (918 * 1.45) / 2, top: 540 - (630 * 1.45) / 2 })}><Shot file={F_REV} x={47} y={235} w={918} h={630} k={1.45} /></div>;
  else body = <div style={frame({ left: 960 - (396 * (1.9 + drift * 0.03)) / 2, top: 540 - (351 * (1.9 + drift * 0.03)) / 2 })}><Shot file={F_REV} x={995} y={234} w={396} h={351} k={1.9 + drift * 0.03} /></div>;
  if (idx < 0) body = <div style={{ position: 'absolute', left: 0, top: 0, transform: `scale(${1})` }}>{body}</div>;
  return (
    <Stage bg={<Backdrop t={0.7 + f / 700} op={0.95} />}>
      <div style={{ position: 'absolute', inset: 0, transform: `translate(${jx}px, ${jy + sink}px) scale(${sc})` }}>{body}</div>
      <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: flash, pointerEvents: 'none' }} />
      <ResultPill at={CUTS[0] + 4} />
    </Stage>
  );
};
