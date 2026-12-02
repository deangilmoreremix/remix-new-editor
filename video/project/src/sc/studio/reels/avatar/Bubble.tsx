// bubble-swarm-takeover ported from demos/transition/bubble-swarm-takeover/BubbleSwarmTakeover.tsx (1920x1080, 1:1).
// Kept: PEAK 75 hard cut (frame < PEAK ? A : B), 34 seeded bubbles (mulberry32 1000+i*97, edge starts, t0 8-50, layers r 45-100 / 100-190 / 210-360 with blur 7 / 0.5 / 9, wobble sin(f*.09) 10-32 px),
// 6 giant bubbles on the 2x3 grid (r 430-570, t0 22-36, blur 3) as the cover guarantee, whitewash 0 -> .92 (42-68) hold to 82 -> 0 (104) sandwiched between page and bubbles, breathe 1+.02 sin(f*.045),
// disperse 1700 px radial ease-in quad PEAK+2 -> 118 with x0.65 shrink and tail fade, near bubbles in front of the wash. Skin: pearl tints shifted to lime/white/mint (no text capsules: copy rule).
// Surface: A = the Native audio screenshot, B = the Advanced options screenshot (one chapter, two steps); the swarm clock starts 24 f into the shot so A reads first and B holds ~80 f.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, CL, IMG_X, IMG_Y, Pill, Shot, mulberry32 } from './common';

const PEAK = 75;
const OFF = 24;
const W = 1920, H = 1080, CX = W / 2, CY = H / 2;
const TINTS = [
  ['rgba(235,255,170,0.55)', 'rgba(255,255,230,0.45)'],
  ['rgba(200,255,220,0.55)', 'rgba(235,255,190,0.45)'],
  ['rgba(255,255,240,0.5)', 'rgba(210,255,200,0.45)'],
  ['rgba(215,255,245,0.5)', 'rgba(240,255,190,0.45)'],
];
type Spec = { startX: number; startY: number; targetX: number; targetY: number; r: number; t0: number; blur: number; tint: number; wp: number; wa: number; z: number };
const makeBubbles = (): Spec[] => {
  const s: Spec[] = [];
  for (let i = 0; i < 34; i++) {
    const rng = mulberry32(1000 + i * 97);
    const edge = Math.floor(rng() * 4);
    const along = rng();
    let sx = 0, sy = 0;
    if (edge === 0) { sx = along * W; sy = -320; }
    if (edge === 1) { sx = W + 320; sy = along * H; }
    if (edge === 2) { sx = along * W; sy = H + 320; }
    if (edge === 3) { sx = -320; sy = along * H; }
    const layer = i % 3;
    const r = layer === 0 ? 45 + rng() * 55 : layer === 1 ? 100 + rng() * 90 : 210 + rng() * 150;
    s.push({ startX: sx, startY: sy, targetX: 140 + rng() * (W - 280), targetY: 100 + rng() * (H - 200), r, t0: 8 + rng() * 42, blur: layer === 0 ? 7 : layer === 1 ? 0.5 : 9, tint: Math.floor(rng() * TINTS.length), wp: rng() * Math.PI * 2, wa: 10 + rng() * 22, z: layer });
  }
  [[340, 300], [960, 240], [1580, 330], [320, 800], [980, 860], [1600, 780]].forEach(([gx, gy], i) => {
    const rng = mulberry32(7000 + i * 131);
    const edge = i % 4;
    let sx = 0, sy = 0;
    if (edge === 0) { sx = gx; sy = -600; }
    if (edge === 1) { sx = W + 600; sy = gy; }
    if (edge === 2) { sx = gx; sy = H + 600; }
    if (edge === 3) { sx = -600; sy = gy; }
    s.push({ startX: sx, startY: sy, targetX: gx, targetY: gy, r: 430 + rng() * 140, t0: 22 + rng() * 14, blur: 3, tint: i % TINTS.length, wp: rng() * Math.PI * 2, wa: 8, z: 2 });
  });
  return s;
};
const BUBBLES = makeBubbles();

const Bubble: React.FC<{ spec: Spec; frame: number }> = ({ spec, frame }) => {
  const pIn = interpolate(frame, [spec.t0, PEAK], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const disperse = interpolate(frame, [PEAK + 2, 118], [0, 1], { ...CL, easing: Easing.in(Easing.quad) });
  const wob = Math.sin(frame * 0.09 + spec.wp) * spec.wa * pIn;
  let x = spec.startX + (spec.targetX - spec.startX) * pIn + wob;
  let y = spec.startY + (spec.targetY - spec.startY) * pIn + wob * 0.6;
  const dx = spec.targetX - CX, dy = spec.targetY - CY;
  const dl = Math.max(Math.hypot(dx, dy), 60);
  x += (dx / dl) * disperse * 1700;
  y += (dy / dl) * disperse * 1700;
  const scale = interpolate(frame, [spec.t0, PEAK], [0.22, 1], { ...CL, easing: Easing.out(Easing.quad) }) * (1 - disperse * 0.35);
  const opacity = interpolate(frame, [spec.t0, spec.t0 + 7], [0, 1], CL) * interpolate(disperse, [0.55, 1], [1, 0], CL);
  if (opacity <= 0.01) return null;
  const [c1, c2] = TINTS[spec.tint];
  const d = spec.r * 2 * scale;
  return <div style={{ position: 'absolute', left: x - spec.r * scale, top: y - spec.r * scale, width: d, height: d, borderRadius: '50%', opacity, filter: `blur(${spec.blur}px)`, background: `radial-gradient(circle at 34% 28%, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0.45) 22%, ${c1} 52%, ${c2} 76%, rgba(255,255,255,0.65) 96%)`, boxShadow: 'inset 0 0 40px rgba(255,255,255,0.55), 0 0 30px rgba(217,255,0,0.25)' }} />;
};

export const BubbleReel: React.FC<{ D: number }> = ({ D }) => {
  void D;
  const F = useCurrentFrame();
  const f = F - OFF;
  const whiteout = interpolate(f, [42, 68, 82, 104], [0, 0.92, 0.92, 0], { ...CL, easing: Easing.inOut(Easing.quad) });
  const breathe = 1 + 0.02 * Math.sin(Math.max(0, f) * 0.045);
  const B = f >= PEAK;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${breathe})` }}>
        <div style={{ position: 'absolute', left: IMG_X, top: IMG_Y }}><Shot file={B ? 'advanced-options' : 'native-audio-toggle'} /></div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: '#f6ffd6', opacity: whiteout }} />
      {f > 0 && BUBBLES.filter((b) => b.z < 2).map((b, i) => <Bubble key={i} spec={b} frame={f} />)}
      {f > 0 && BUBBLES.filter((b) => b.z === 2).map((b, i) => <Bubble key={i} spec={b} frame={f} />)}
      <Pill step={4} f={F} a={0} b={8} c={OFF + 38} d={OFF + 50} />
      <Pill step={5} f={F} a={OFF + PEAK + 22} b={OFF + PEAK + 32} />
    </AbsoluteFill>
  );
};
