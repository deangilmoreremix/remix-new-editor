// draw-svg-trace (ui-entrance) ported from demos/ui-entrance/draw-svg-trace/DrawSvgTrace.tsx.
// Kept (all tuned): pathLength=1 + dasharray 1, dashoffset 1->0 over f8-48 (Easing.inOut(cubic)), pen = second stroke 7px dash 0.045,
// close flash f48-50 up / f50-56 down (4 -> 8px), content 8f fade-in f48-56, trace fades f54-64 (the element's own border = the real
// screenshot border takes over), underline short version f68-86 out cubic (pen dash 0.09), real stillness from f90 (>= 35f).
// Changed: grey fixture card -> a real crop of the studio screenshot whose outline is the element named (the stroke follows the true radius);
// ink 4px black -> lime 4px (dark surface); the close flash goes WHITE and thicker (the dark-surface equivalent of "deeper").
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, Crop, Rect, TopPill, clamp, stepFile, stepLabel } from './common';

const PEN = 0.045;

export const Trace: React.FC<{
  n: number; R: Rect; D: Rect; T: Rect; rx: number; // R: crop (units), D: where it sits on stage (px), T: traced element (units), rx: its corner radius (units)
  under?: { x1: number; x2: number; y: number }; bd?: string; // underline in units
}> = ({ n, R, D, T, rx, under, bd }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  const s = D.w / R.w;
  const X = (u: number) => D.x + (u - R.x) * s, Y = (u: number) => D.y + (u - R.y) * s;
  const tx = X(T.x), ty = Y(T.y), tw = T.w * s, th = T.h * s, r = rx * s;

  const p = interpolate(f, [8, 48], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const fu = interpolate(f, [48, 50], [0, 1], clamp);
  const fd = interpolate(f, [50, 56], [1, 0], { ...clamp, easing: Easing.out(Easing.quad) });
  const flash = f < 50 ? fu : fd;
  const sw = 4 + flash * 4;
  const col = flash > 0.5 ? '#ffffff' : BRAND.lime;
  const contentOp = interpolate(f, [48, 56], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
  const traceOp = interpolate(f, [54, 64], [1, 0], clamp);
  const penOn = p > 0.02 && p < 0.985;
  const up = interpolate(f, [68, 86], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const upPen = up > 0.03 && up < 0.97;

  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <Backdrop file={bd ?? stepFile(n)} op={0.16} />
      <div style={{ position: 'absolute', left: D.x, top: D.y, opacity: contentOp, filter: `drop-shadow(0 0 ${30 * contentOp}px rgba(0,0,0,0.8))` }}>
        <Crop file={file} R={R} k={s} radius={22} />
      </div>
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {traceOp > 0.001 && (
          <g opacity={traceOp} style={{ filter: `drop-shadow(0 0 10px ${BRAND.lime}99)` }}>
            <rect x={tx} y={ty} width={tw} height={th} rx={r} fill="none" stroke={col} strokeWidth={sw} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} strokeLinecap="round" />
            {penOn && <rect x={tx} y={ty} width={tw} height={th} rx={r} fill="none" stroke={BRAND.lime} strokeWidth={7} pathLength={1} strokeDasharray={`${PEN} ${1 - PEN}`} strokeDashoffset={PEN - p} strokeLinecap="round" />}
          </g>
        )}
        {under && up > 0.001 && (
          <g style={{ filter: `drop-shadow(0 0 8px ${BRAND.lime}99)` }}>
            <line x1={X(under.x1)} y1={Y(under.y)} x2={X(under.x2)} y2={Y(under.y)} stroke={BRAND.lime} strokeWidth={4} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - up} strokeLinecap="round" />
            {upPen && <line x1={X(under.x1)} y1={Y(under.y)} x2={X(under.x2)} y2={Y(under.y)} stroke="#fff" strokeWidth={7} pathLength={1} strokeDasharray={`${PEN * 2} ${1 - PEN * 2}`} strokeDashoffset={PEN * 2 - up} strokeLinecap="round" />}
          </g>
        )}
      </svg>
      <TopPill n={n} label={stepLabel(n)} op={interpolate(f, [50, 62], [0, 1], clamp)} y={interpolate(f, [50, 62], [-14, 0], clamp)} />
    </AbsoluteFill>
  );
};
