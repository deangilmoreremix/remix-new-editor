// glow-flyline-moves, form C orb-flyline-relay (= A glow-orb-ambient + B flyline-arc). Steps 6 and 7.
// Kept: near-black stage, two blur(100px) radial orbs on multi-sine organic drift (cycles 94-138 f, amplitude sums >= 200 px), 0-95 f linear then 95-120 f out-sine convergence, frozen after;
// three cards start half-dark (.55); bezier flyline (100 samples, 24 f out-cubic grow, bright head leads, fading tail, 4 f hold, 14 f linear fade, head only mounted while growing);
// the landing frame lights the card (8 f) + border pulse (6 f out-cubic up, 16 f linear down to .3) AND the neighbouring orb surges on the SAME frame (+1.6 x surge, 5 f up / 15 f down);
// line 1 f18 -> lands f42, line 2 f52 -> lands f76.
// Changed: orbs lime/white, cards are real crops of the step screenshot, dim full screenshot as ground; relay target positions per step.
import React, { useId } from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, SHOT_L, SHOT_T, Shot, h } from './common';

const TAU = Math.PI * 2;
type Pt = { x: number; y: number };
const bez = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => { const u = 1 - t; return { x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y }; };
const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const N = 100;

export type RelayCard = { x: number; y: number; crop: { x: number; y: number; w: number; h: number }; k: number };
type Orb = { size: number; peak: number; bx: number; by: number; p1: number; p2: number; ax1: number; ax2: number; ay1: number; ay2: number; seed: number; surgeAt: number; rgb: string };
const orbPos = (o: Orb, t: number) => {
  const F = (i: number) => h(o.seed * 7 + i) * TAU;
  return { x: o.bx + o.ax1 * Math.sin((TAU * t) / o.p1 + F(1)) + o.ax2 * Math.sin((TAU * t) / o.p2 + F(2)), y: o.by + o.ay1 * Math.sin((TAU * t) / o.p2 + F(3)) + o.ay2 * Math.sin((TAU * t) / o.p1 + F(4)) };
};
const surge = (f: number, at: number) => (f < at || f > at + 20 ? 0 : f <= at + 5 ? interpolate(f, [at, at + 5], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) }) : interpolate(f, [at + 5, at + 20], [1, 0], CL));

const Flyline: React.FC<{ f: number; start: number; haloId: string; p0: Pt; p1: Pt; p2: Pt; p3: Pt }> = ({ f, start, haloId, p0, p1, p2, p3 }) => {
  const DUR = 24, HOLD = 4, FADE = 14;
  if (f < start || f >= start + DUR + HOLD + FADE) return null;
  const e = interpolate(f, [start, start + DUR], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const growing = f < start + DUR;
  const fade = interpolate(f, [start + DUR + HOLD, start + DUR + HOLD + FADE], [1, 0], CL);
  const pts: Pt[] = [];
  for (let i = 0; i < Math.max(2, Math.ceil(e * N) + 1); i++) pts.push(bez(p0, p1, p2, p3, Math.min(i / N, e)));
  const head = bez(p0, p1, p2, p3, e);
  pts[pts.length - 1] = head;
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const ts = Math.min(i / N, e) / Math.max(e, 0.001);
    segs.push(<line key={i} x1={pts[i].x} y1={pts[i].y} x2={pts[i + 1].x} y2={pts[i + 1].y} stroke="#f6ffc2" strokeWidth={5} strokeLinecap="round" strokeOpacity={(0.12 + 0.88 * ts * ts) * fade} />);
  }
  return (
    <g>
      <polyline points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} fill="none" stroke={BRAND.lime} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.2 * fade} />
      {segs}
      {growing && <g><circle cx={head.x} cy={head.y} r={34} fill={`url(#${haloId})`} /><circle cx={head.x} cy={head.y} r={8} fill="#fff" /></g>}
    </g>
  );
};

const Card: React.FC<{ file: string; f: number; litAt: number; c: RelayCard }> = ({ file, f, litAt, c }) => {
  const lit = interpolate(f, [litAt, litAt + 8], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const pulse = f < litAt ? 0 : f <= litAt + 6 ? interpolate(f, [litAt, litAt + 6], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) }) : interpolate(f, [litAt + 6, litAt + 22], [1, 0.3], CL);
  const col = `rgba(${Math.round(70 + 147 * pulse)},${Math.round(80 + 175 * pulse)},${Math.round(80 - 80 * pulse)},1)`;
  return (
    <div style={{ position: 'absolute', left: c.x, top: c.y, opacity: 0.55 + 0.45 * lit, borderRadius: 16, overflow: 'hidden', background: '#0a0d13', border: `2px solid ${col}`, boxShadow: pulse > 0 ? `0 0 ${28 * pulse}px ${6 * pulse}px rgba(217,255,0,${(0.3 * pulse).toFixed(3)})` : 'none' }}>
      <Shot file={file} x={c.crop.x} y={c.crop.y} w={c.crop.w} h={c.crop.h} k={c.k} />
    </div>
  );
};

export const Relay: React.FC<{ file: string; n: number; cards: [RelayCard, RelayCard, RelayCard] }> = ({ file, n, cards }) => {
  const f = useCurrentFrame();
  const haloId = `halo-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const ctr = (c: RelayCard): Pt => ({ x: c.x + (c.crop.w * c.k) / 2, y: c.y + (c.crop.h * c.k) / 2 });
  const [A, B, C] = cards.map(ctr);
  const orbs: Orb[] = [
    { size: 720, peak: 0.26, bx: B.x, by: B.y - 40, p1: 104, p2: 138, ax1: 130, ax2: 95, ay1: 120, ay2: 92, seed: 1, surgeAt: 42, rgb: '217,255,0' },
    { size: 640, peak: 0.2, bx: C.x, by: C.y + 20, p1: 122, p2: 94, ax1: 125, ax2: 88, ay1: 128, ay2: 90, seed: 2, surgeAt: 76, rgb: '236,244,255' },
  ];
  const te = f <= 95 ? f : 95 + interpolate(f, [95, 120], [0, 14.5], { ...CL, easing: Easing.out(Easing.sin) });
  const fadeIn = interpolate(f, [0, 20], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const arc = (a: Pt, b: Pt, side: number) => { const dx = b.x - a.x, dy = b.y - a.y; const nx = -dy * 0.28 * side, ny = dx * 0.28 * side; return { p0: a, p1: { x: a.x + dx * 0.33 + nx, y: a.y + dy * 0.33 + ny }, p2: { x: a.x + dx * 0.66 + nx, y: a.y + dy * 0.66 + ny }, p3: b }; };
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: SHOT_L, top: SHOT_T, opacity: 0.12 }}><Shot file={file} r={20} /></div>
      {orbs.map((o, i) => {
        const p = orbPos(o, te);
        return <div key={i} style={{ position: 'absolute', left: p.x - o.size / 2, top: p.y - o.size / 2, width: o.size, height: o.size, borderRadius: '50%', background: `radial-gradient(circle, rgba(${o.rgb},${o.peak}) 0%, rgba(${o.rgb},${o.peak * 0.5}) 42%, rgba(${o.rgb},0) 70%)`, filter: 'blur(100px)', opacity: fadeIn * (1 + 1.6 * surge(f, o.surgeAt)) }} />;
      })}
      <Card file={file} f={f} litAt={8} c={cards[0]} />
      <Card file={file} f={f} litAt={42} c={cards[1]} />
      <Card file={file} f={f} litAt={76} c={cards[2]} />
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
        <defs><radialGradient id={haloId}><stop offset="0%" stopColor="rgba(255,255,230,0.6)" /><stop offset="55%" stopColor="rgba(217,255,0,0.22)" /><stop offset="100%" stopColor="rgba(217,255,0,0)" /></radialGradient></defs>
        <Flyline f={f} start={18} haloId={haloId} {...arc(A, B, 1)} />
        <Flyline f={f} start={52} haloId={haloId} {...arc(B, C, -1)} />
      </svg>
      <ChapterPill n={n} at={8} />
    </div>
  );
};
