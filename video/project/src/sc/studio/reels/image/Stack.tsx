// card-stack (ui-entrance) ported from demos/ui-entrance/card-stack/CardStack.tsx.
// Kept (all tuned): N=8, stagger 0.033 (~4f), entry window 0.3 with E.spring(inT, 0.3), start y 300 (x4 design->1920 px = 1200), opacity min(1, inT*4),
// ONE shared fan clock seg(t, 0.55, 0.8, inOutCubic), fan = rot k*8deg, tx k*34 (x4), tz -10|k| (x4), transform-origin 50% 130%, zIndex 20-|k*2|,
// perspective 900 (x4); t = frame/126 (demo is 126 f). Cards overlay-free: no fan "white stop", the last card lands exactly at 0.551 and the fan opens at 0.55.
// Changed: grey gradient cards with glyphs -> the 8 real tiles (4x2) of the studio screenshot (432x540 px each at the 1.2x page scale), with the tile
// that holds the lime highlight placed on the top centre cards. ADDED after the fan (demo ends on the fan): f108->~145 each tile flies back to its
// own spot and the screenshot re-assembles seamlessly, so the chapter ends on the full real step image (then still >= 17 f).
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { useCurrentFrame, interpolate, Easing } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Pic, IW, IH, OX, clamp, stepPill } from './common';

const N = 8, DEMO = 126, TW = IW / 4, TH = IH / 2; // tile 432 x 540
const SC = 4; // demo design px -> 1920 px
const R0 = 108, R_DUR = 26, R_GAP = 1.5;

export const Stack: React.FC<{ file: string; n: number; order: number[] }> = ({ file, n, order }) => {
  const frame = useCurrentFrame();
  const t = frame / DEMO;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, perspective: 900 * SC, overflow: 'hidden' }}>
      {Array.from({ length: N }, (_, i) => {
        const id = order[i];
        const c = id % 4, r = Math.floor(id / 4);
        const inT = seg(t, 0.02 + i * 0.033, 0.02 + i * 0.033 + 0.3);
        const y = lerp(E.spring(inT, 0.3), 300 * SC, 0);
        const fan = seg(t, 0.55, 0.8, E.inOutCubic);
        const k = i - (N - 1) / 2;
        // reassembly (added): per-card progress
        const p = interpolate(frame, [R0 + i * R_GAP, R0 + i * R_GAP + R_DUR], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.2, 1) });
        const tx = k * 34 * SC * fan * (1 - p) + (c * TW + TW / 2 - IW / 2) * p;
        const ty = y * (1 - p) + (r * TH + TH / 2 - IH / 2) * p;
        const rot = k * 8 * fan * (1 - p);
        const tz = -10 * SC * Math.abs(k) * fan * (1 - p);
        return (
          <div key={i} style={{
            position: 'absolute', left: '50%', top: '50%', width: TW, height: TH, margin: `${-TH / 2}px 0 0 ${-TW / 2}px`,
            borderRadius: 40 * (1 - p), overflow: 'hidden', transformOrigin: '50% 130%',
            boxShadow: `0 ${12 * SC}px ${34 * SC}px rgba(0,0,0,${0.55 * (1 - p)}), 0 0 0 ${3 * (1 - p)}px rgba(217,255,0,${0.4 * (1 - p)})`,
            transform: `translate3d(${tx}px,${ty}px,${tz}px) rotate(${rot}deg)`,
            opacity: Math.min(1, inT * 4), zIndex: 20 - Math.abs(k * 2),
          }}>
            <Pic file={file} style={{ position: 'absolute', left: -c * TW, top: -r * TH }} />
          </div>
        );
      })}
      {stepPill(n, interpolate(frame, [104, 118], [0, 1], clamp), interpolate(frame, [104, 118], [-14, 0], clamp))}
    </AbsoluteFill>
  );
};
void OX;
