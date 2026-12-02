// cube-navigation (transition). Tuned values kept: S=190, perspective 760, six faces rotateX/Y(+-90/180) translateZ(S/2) with
// backface hidden, camera rig = translateZ + rotateX + rotateY, CAM poses (close d=235 / iso d=-130 ...), five windows
// [.10,.24][.30,.44][.50,.62][.66,.78][.84,.97] with inOutCubic via cumulative acc(), per-face normal lighting
// brightness(0.5+lit*0.62) saturate(0.8+lit*0.4), per-face hue identity, 0-0.08 fade-in.
// Changed: faces are real screenshot crops (hue only tints them, soft-light); the demo's x264 R-channel crush overlay is dropped.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, seg } from '../../../Motion';
import { Cover, Pill, R, stepLabel } from './common';
import { BRAND } from '../../../beat';

const S = 190, H = S / 2;
const FACES = [
  { tr: `translateZ(${H}px)`, nm: [0, 0, 1], hue: 224 },
  { tr: `rotateY(90deg) translateZ(${H}px)`, nm: [1, 0, 0], hue: 268 },
  { tr: `rotateY(180deg) translateZ(${H}px)`, nm: [0, 0, -1], hue: 330 },
  { tr: `rotateY(-90deg) translateZ(${H}px)`, nm: [-1, 0, 0], hue: 190 },
  { tr: `rotateX(90deg) translateZ(${H}px)`, nm: [0, -1, 0], hue: 154 },
  { tr: `rotateX(-90deg) translateZ(${H}px)`, nm: [0, 1, 0], hue: 34 },
];
type Cam = { rx: number; ry: number; d: number };
const CAM: Cam[] = [
  { rx: 0, ry: 0, d: 235 }, { rx: -22, ry: -38, d: -130 }, { rx: 0, ry: -90, d: 235 },
  { rx: -27, ry: -142, d: -130 }, { rx: 0, ry: -180, d: 235 }, { rx: -24, ry: -226, d: -95 },
];
const WIN: [number, number][] = [[0.10, 0.24], [0.30, 0.44], [0.50, 0.62], [0.66, 0.78], [0.84, 0.97]];
const KEYS = ['rx', 'ry', 'd'] as const;
const acc = (t: number): Cam => {
  const out: Cam = { ...CAM[0] };
  WIN.forEach((w, i) => { const u = seg(t, w[0], w[1], E.inOutCubic); for (const k of KEYS) out[k] += u * (CAM[i + 1][k] - CAM[i][k]); });
  return out;
};
const RAD = Math.PI / 180;

export const Cube: React.FC<{ n: number; file: string; crops: R[] }> = ({ n, file, crops }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 179);
  const v = acc(t);
  const cy = Math.cos(v.ry * RAD), sy = Math.sin(v.ry * RAD), cx = Math.cos(v.rx * RAD), sx = Math.sin(v.rx * RAD);
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <AbsoluteFill style={{ zoom: 4 }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 480, height: 270, background: 'radial-gradient(110% 100% at 50% 10%,#141a12,#05070b 72%)', perspective: 760, overflow: 'hidden', opacity: seg(t, 0, 0.08, E.outCubic) }}>
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d', transform: `translateZ(${v.d}px) rotateX(${v.rx}deg) rotateY(${v.ry}deg)` }}>
            {FACES.map((fc, i) => {
              const [nx, ny, nz] = fc.nm;
              const z1 = -nx * sy + nz * cy;
              const lit = Math.max(0, ny * sx + z1 * cx);
              return (
                <div key={i} style={{ position: 'absolute', left: -H, top: -H, width: S, height: S, transform: fc.tr, backfaceVisibility: 'hidden', borderRadius: 6, overflow: 'hidden', boxShadow: `inset 0 0 0 1px hsla(${fc.hue},70%,70%,.4)`, filter: `brightness(${(0.5 + lit * 0.62).toFixed(3)}) saturate(${(0.8 + lit * 0.4).toFixed(2)})` }}>
                  <Cover file={file} r={crops[i]} w={S} h={S} />
                  <div style={{ position: 'absolute', inset: 0, background: `hsla(${fc.hue},60%,50%,0.22)`, mixBlendMode: 'soft-light' }} />
                  <div style={{ position: 'absolute', inset: 0, borderRadius: 6, boxShadow: `inset 0 0 0 1px hsla(${fc.hue},70%,70%,.4)` }} />
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
      <Pill n={n} label={stepLabel(n)} f={f} />
    </AbsoluteFill>
  );
};

export const CUBE3: R[] = [[100, 380, 740, 1020], [740, 20, 1380, 660], [1340, 610, 1980, 1250], [100, 20, 740, 660], [740, 610, 1380, 1250], [1340, 20, 1980, 660]];
export const CUBE4: R[] = [[405, 295, 1145, 1035], [400, 510, 1140, 1250], [380, 60, 1120, 800], [1130, 500, 1870, 1240], [0, 80, 740, 820], [1130, 60, 1870, 800]];
