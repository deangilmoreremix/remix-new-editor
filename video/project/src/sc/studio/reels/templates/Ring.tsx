// carousel-3d (ui-entrance). Tuned values kept: ring of 8, RADIUS 190, perspective 950, fixed camera
// translateZ(-90px) rotateX(-8deg) translateY(-10px), card = rotateY(i*45) translateZ(R) (never X/Z), front+back share one face
// with backface-visibility hidden, ground disc 460 rotateX(90), uniform 360/168 deg per frame spin (card + RADIUS ratio ~1.9).
// Changed: faces are real screenshot crops (the same crop on both layers), lime ground glow, spin decelerates in the last 48 f
// so the protagonist crop (index 0, carries the lime highlight) faces the viewer on the final frame.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { Cover, Pill, R, stepLabel, ease } from './common';
import { BRAND } from '../../../beat';
import { useCurrentFrame } from 'remotion';

const N = 8, RADIUS = 190, CW = 100, CH = 86, V = 360 / 168, UNI = 100;

export const Ring: React.FC<{ n: number; file: string; crops: R[]; dir?: 1 | -1 }> = ({ n, file, crops, dir = 1 }) => {
  const f = useCurrentFrame();
  const END = 148;
  const start = 360 - V * UNI - V * (END - UNI) / 2;
  const x = Math.max(0, (f - UNI) / (END - UNI));
  const spin = f <= UNI ? start + V * f : start + V * UNI + V * (END - UNI) * (Math.min(1, x) - Math.min(1, x) ** 2 / 2);
  const rot = dir * spin;
  const op = ease(f, 0, 14);
  const faceSize = { w: CW, h: CH };
  return (
    <AbsoluteFill style={{ background: BRAND.bg, opacity: op }}>
      <AbsoluteFill style={{ zoom: 1920 / 420 }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 420, height: 236, overflow: 'hidden', perspective: '950px', background: 'radial-gradient(ellipse at 50% 55%,#10150c 0%,#05070b 75%)' }}>
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d', transform: 'translateZ(-90px) rotateX(-8deg) translateY(-10px)' }}>
            <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `rotateY(${rot}deg)` }}>
              {crops.slice(0, N).map((r, i) => {
                const face: React.CSSProperties = { position: 'absolute', inset: 0, borderRadius: 8, overflow: 'hidden', backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', boxShadow: `0 12px 34px rgba(0,0,0,.5), 0 0 0 0.6px ${BRAND.lime}55` };
                const content = <Cover file={file} r={r} w={faceSize.w} h={faceSize.h} />;
                return (
                  <div key={i} style={{ position: 'absolute', left: -CW / 2, top: -CH / 2, width: CW, height: CH, transformStyle: 'preserve-3d', transform: `rotateY(${(i * 360) / N}deg) translateZ(${RADIUS}px)` }}>
                    <div style={face}>{content}</div>
                    <div style={{ ...face, transform: 'rotateY(180deg)' }}>{content}</div>
                  </div>
                );
              })}
            </div>
            <div style={{ position: 'absolute', left: -230, top: 70, width: 460, height: 460, borderRadius: '50%', transform: 'rotateX(90deg)', background: `radial-gradient(circle,${BRAND.lime}24 0%,transparent 62%)` }} />
          </div>
        </div>
      </AbsoluteFill>
      <Pill n={n} label={stepLabel(n)} f={f} />
    </AbsoluteFill>
  );
};

/** Chapter 1: overview. Crops are real regions of the overview screenshot (display px, ~1.17 aspect). */
export const RING1: R[] = [
  [130, 865, 580, 1250], // template cards (protagonist, ends facing front)
  [496, 865, 946, 1250],
  [862, 865, 1312, 1250],
  [1230, 865, 1680, 1250],
  [1550, 865, 2000, 1250],
  [1300, 110, 1750, 495], // hero banner artwork
  [130, 110, 580, 495], // library title
  [1060, 520, 1510, 905], // steps
];
/** Chapter 2: categories. Card 0 is the highlighted "Standard" chip. */
export const RING2: R[] = [
  [825, 265, 1275, 650],
  [130, 110, 580, 495],
  [1300, 110, 1750, 495],
  [130, 520, 580, 905],
  [1060, 520, 1510, 905],
  [130, 865, 580, 1250],
  [496, 865, 946, 1250],
  [862, 865, 1312, 1250],
];
