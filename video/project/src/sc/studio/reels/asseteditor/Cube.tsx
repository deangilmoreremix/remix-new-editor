// cube-navigation. Kept: S=190 cube, perspective 760, six-face transforms rotateX/Y(+-90/180) translateZ(S/2) backface hidden, camera rig translateZ+rotateX+rotateY,
// close-up d=235 / iso d=-130..-95 poses with rx -22..-27, cumulative acc() inOutCubic windows with holds between, per-face normal lighting brightness(.5+lit*.62)
// saturate(.8+lit*.4), per-face hue identity, opening fade 0-.08 (14f), ry monotonic.
// Changed (different form from the Templates reel): ONE cube carries FOUR different steps (text / font / colour / position), one side face each, with the step pill swapping as
// each face lands (instead of six crops of one step); windows are in frames (22f moves, 22f holds on close-ups) over 20 beats; faces are 460px real crops centred on the lime control;
// the demo's x264 R-channel crush overlay is dropped.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Crop, Pill, stepFile } from './common';

const S = 190, H = S / 2;
const FACES = [
  { tr: `translateZ(${H}px)`, nm: [0, 0, 1], hue: 224, n: 4, rect: [964, 20] },
  { tr: `rotateY(90deg) translateZ(${H}px)`, nm: [1, 0, 0], hue: 268, n: 5, rect: [964, 560] },
  { tr: `rotateY(180deg) translateZ(${H}px)`, nm: [0, 0, -1], hue: 330, n: 6, rect: [964, 358] },
  { tr: `rotateY(-90deg) translateZ(${H}px)`, nm: [-1, 0, 0], hue: 190, n: 7, rect: [964, 162] },
] as const;
type Cam = { rx: number; ry: number; d: number };
const CAM: Cam[] = [
  { rx: 0, ry: 0, d: 235 }, { rx: -22, ry: -38, d: -130 }, { rx: 0, ry: -90, d: 235 }, { rx: -27, ry: -142, d: -130 },
  { rx: 0, ry: -180, d: 235 }, { rx: -24, ry: -226, d: -95 }, { rx: 0, ry: -270, d: 235 }, { rx: -24, ry: -314, d: -110 },
];
const WIN: [number, number][] = [[24, 46], [53, 75], [97, 119], [126, 148], [170, 192], [199, 221], [243, 265]];
const KEYS = ['rx', 'ry', 'd'] as const;
const acc = (f: number): Cam => {
  const out: Cam = { ...CAM[0] };
  WIN.forEach((w, i) => { const u = seg(f, w[0], w[1], E.inOutCubic); for (const k of KEYS) out[k] += u * (CAM[i + 1][k] - CAM[i][k]); });
  return out;
};
const RAD = Math.PI / 180;

export const Cube: React.FC = () => {
  const f = useCurrentFrame();
  const v = acc(f);
  const cy = Math.cos(v.ry * RAD), sy = Math.sin(v.ry * RAD), cx = Math.cos(v.rx * RAD), sx = Math.sin(v.rx * RAD);
  const n = f >= 199 ? 7 : f >= 126 ? 6 : f >= 53 ? 5 : 4;
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <AbsoluteFill style={{ zoom: 4 }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 480, height: 270, background: 'radial-gradient(110% 100% at 50% 10%,#16190a,#05070b 72%)', perspective: 760, overflow: 'hidden', opacity: seg(f, 0, 14, E.outCubic) }}>
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d', transform: `translateZ(${v.d}px) rotateX(${v.rx}deg) rotateY(${v.ry}deg)` }}>
            {FACES.map((fc, i) => {
              const [nx, ny, nz] = fc.nm;
              const z1 = -nx * sy + nz * cy;
              const lit = Math.max(0, ny * sx + z1 * cx);
              return (
                <div key={i} style={{ position: 'absolute', left: -H, top: -H, width: S, height: S, transform: fc.tr, backfaceVisibility: 'hidden', borderRadius: 6, overflow: 'hidden', filter: `brightness(${(0.5 + lit * 0.62).toFixed(3)}) saturate(${(0.8 + lit * 0.4).toFixed(2)})` }}>
                  <Crop file={stepFile(fc.n)} x={fc.rect[0]} y={fc.rect[1]} w={460} h={460} ow={S} oh={S} />
                  <div style={{ position: 'absolute', inset: 0, background: `hsla(${fc.hue},60%,50%,0.14)`, mixBlendMode: 'soft-light' }} />
                  <div style={{ position: 'absolute', inset: 0, borderRadius: 6, boxShadow: `inset 0 0 0 1px hsla(${fc.hue},70%,70%,.45)` }} />
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
      <Pill n={n} f={f} />
    </AbsoluteFill>
  );
};
