import React from 'react';
import { interpolate, useCurrentFrame, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { CL, Full, Pill, Win } from './kit';

// trailer-grammar-moves C (smash-cut): everything ease-in(quad) and still accelerating at the cut; 5 real-crop cards fly through in two passes
// (second pass shorter = faster), background push 1->~1.4 + rotate 1.8deg, speed-gated blur 1+4p over a constant 1.5px bg blur.
// One-frame hard cut to a perfectly still panorama (no animated property at all), held >= 50 f.
const CUT = 44;
type Fly = { from: [number, number]; to: [number, number]; rot: [number, number] };
const FLIES: Fly[] = [
  { from: [-1400, -120], to: [1400, 60], rot: [-6, 5] },
  { from: [1400, 180], to: [-1400, -100], rot: [7, -4] },
  { from: [-300, -900], to: [200, 900], rot: [-3, 8] },
  { from: [-1300, 800], to: [1300, -750], rot: [5, -7] },
  { from: [1350, -780], to: [-1350, 820], rot: [-8, 4] },
];
const win = (i: number, k: number): [number, number] => { const s = i * 4 + k * 20; return [s, s + (k === 0 ? 16 : 12)]; };

const Flyer: React.FC<{ file: string; fly: Fly; i: number; f: number; rx: number; ry: number }> = ({ file, fly, i, f, rx, ry }) => {
  let a: [number, number] | null = null;
  for (let k = 0; k < 2; k++) { const [s, e] = win(i, k); if (f >= s && f < e) { a = [s, e]; break; } }
  if (!a) return null;
  const p = interpolate(f, a, [0, 1], { ...CL, easing: Easing.in(Easing.quad) });
  const sc = 0.95 + 0.95 * p; // layout-level scale: region is 480x300 CSS px, never above 1.9
  const w = 480 * sc, h = 300 * sc;
  const x = fly.from[0] + (fly.to[0] - fly.from[0]) * p;
  const y = fly.from[1] + (fly.to[1] - fly.from[1]) * p;
  const rot = fly.rot[0] + (fly.rot[1] - fly.rot[0]) * p;
  return (
    <div style={{ position: 'absolute', left: 960 - w / 2, top: 540 - h / 2, transform: `translate(${x}px, ${y}px) rotate(${rot}deg)`, filter: `blur(${1 + 4 * p}px)` }}>
      <Win file={file} x={rx} y={ry} s={sc} w={w} h={h} style={{ borderRadius: 22, border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 40px ${BRAND.lime}66, 0 14px 44px rgba(0,0,0,.5)`, background: BRAND.bg }} />
    </div>
  );
};

export const Smash: React.FC<{ file: string; n: number; label: string; regions: [number, number][] }> = ({ file, n, label, regions }) => {
  const f = useCurrentFrame();
  if (f >= CUT) return <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden' }}><Full file={file} cx={720} cy={450} s={1.333} /><Pill n={n} label={label} /></div>;
  const ez = { ...CL, easing: Easing.in(Easing.quad) };
  const bg = interpolate(f, [0, CUT], [1.333, 1.85], ez);
  const rot = interpolate(f, [0, CUT], [0, 1.8], ez);
  return (
    <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden' }}>
      <div style={{ transform: `rotate(${rot}deg)`, filter: 'blur(1.5px) brightness(.7)' }}><Full file={file} cx={720} cy={450} s={bg} /></div>
      {FLIES.map((fl, i) => <Flyer key={i} file={file} fly={fl} i={i} f={f} rx={regions[i][0]} ry={regions[i][1]} />)}
    </div>
  );
};
