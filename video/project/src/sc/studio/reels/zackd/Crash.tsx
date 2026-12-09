import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, CL, LIME, Pill, Shot } from './kit';

// crash-zoom-punch (reused, new form): the screenshot floats as a framed card on a dark stage and is punched on a slight roll
// (dutch angle straightens as the zoom lands) instead of a flat full-frame push. Punch 6 f ease-in bezier(.55,0,.7,1), cx/cy ease-in
// quad; bounce = overshoot then settle 5 f; impact = 14px*exp(-t/1.8) shake, sharp (blur only wraps the punch). Pre-hold = slow 0.8 -> 0.86 breathe.
type Cam = { z: number; cx: number; cy: number; sx: number; sy: number; roll: number };
const camAt = (mode: 'bounce' | 'impact', hit: number, target: { x: number; y: number }, roll0: number, zt: number) => (f: number): Cam => {
  const rs = hit - 6;
  const zPre = (ff: number) => interpolate(ff, [0, rs], [0.8, 0.86], CL);
  const bez = Easing.bezier(0.55, 0, 0.7, 1);
  const t0 = zPre(rs);
  let z = mode === 'bounce'
    ? interpolate(f, [rs, hit, hit + 5], [t0, zt * 1.05, zt], { ...CL, easing: bez })
    : interpolate(f, [rs, hit], [t0, zt], { ...CL, easing: bez });
  if (f < rs) z = zPre(f);
  if (mode === 'bounce' && f > hit + 5) z = zt + 0.05 * interpolate(f, [hit + 5, hit + 60], [0, 1], CL);
  const cx = interpolate(f, [rs, hit], [720, target.x], { ...CL, easing: Easing.in(Easing.quad) });
  const cy = interpolate(f, [rs, hit], [450, target.y], { ...CL, easing: Easing.in(Easing.quad) });
  const roll = interpolate(f, [rs, hit], [roll0, 0], { ...CL, easing: bez });
  let sx = 0, sy = 0;
  if (mode === 'impact') { const s = f - hit; const env = s >= 0 ? 14 * Math.exp(-s / 1.8) : 0; sx = env * Math.sin(s * 3.3); sy = env * 0.7 * Math.sin(s * 4.1 + 0.9); }
  return { z, cx, cy, sx, sy, roll: f < rs ? roll0 + (0) : roll };
};

const Layer: React.FC<{ file: string; c: Cam }> = ({ file, c }) => (
  <div style={{ position: 'absolute', inset: 0, transform: `rotate(${c.roll}deg)`, transformOrigin: '50% 50%' }}>
    <div style={{ position: 'absolute', left: 960 - c.cx * c.z + c.sx, top: 540 - c.cy * c.z + c.sy, borderRadius: 20, boxShadow: `0 0 0 3px ${LIME}, 0 0 70px ${LIME}44`, overflow: 'hidden' }}>
      <Shot file={file} s={c.z} />
    </div>
  </div>
);

export const Crash: React.FC<{ file: string; n: number; label: string; mode: 'bounce' | 'impact'; hit: number; target: { x: number; y: number }; roll: number; zt?: number }> = ({ file, n, label, mode, hit, target, roll, zt = 2.0 }) => {
  const f = useCurrentFrame();
  const cam = camAt(mode, hit, target, roll, zt);
  const blur = f >= hit - 7 && f <= (mode === 'bounce' ? hit + 1 : hit);
  const N = 8;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(60% 60% at 50% 50%, ${LIME}12, transparent 75%), ${BG}`, overflow: 'hidden' }}>
      {blur
        ? Array.from({ length: N }).map((_, i) => <div key={i} style={{ position: 'absolute', inset: 0, opacity: 1 / (i + 1) }}><Layer file={file} c={cam(f + (i / (N - 1) - 0.5) * 0.56)} /></div>)
        : <Layer file={file} c={cam(f)} />}
      <Pill n={n} label={label} />
    </AbsoluteFill>
  );
};
