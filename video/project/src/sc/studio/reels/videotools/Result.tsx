// card-flock-tumble v5/v6 (demos/transition/card-flock-tumble/CardFlockTumble.tsx).
// Kept: timeline 130f (wall up 6-22, flight 10-54 as ONE Catmull-Rom spline per card k0 side-edge -> k1 mid -> k2 stair, Easing.out(cubic), seg split .55/.45,
// idle drift ry .34/rx -.1/rz .05 deg per f with 14f squared ramp until the 10f Easing.in(quad) convergence at 62-72 (opacity full for 60%),
// perspective 1400, zero blur on cards, ONE feTurbulence smoke ring from f70 (3 displacement layers, grad peach->pink->violet, slow decay), giant gradient outline word from f84
// (scale .6->1, 34f). Changed: the three cards are real: a screenshot crop and two portrait result clips (sizes differ so stair offsets are per card);
// the neon wall + giant word read "Result" (allowed copy); wall and word use the demo's yellow/pink/violet/blue neon.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, OffthreadVideo, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, ResultPill, RESULTS } from './common';

const FONT = 'Inter, system-ui, sans-serif';
const WALL_UP = [6, 22], FLIGHT = [10, 54], CARD_OUT = [62, 72], RING_T0 = 70, TEXT_T0 = 84;
const ROW_GRADS: [string, string][] = [['#ffe14d', '#5ad0ff'], ['#ff5ad0', '#7d8bff'], ['#ffb84d', '#b46bff']];

const Wall: React.FC<{ frame: number }> = ({ frame }) => {
  const up = interpolate(frame, [WALL_UP[0], WALL_UP[1]], [0.12, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const out = interpolate(frame, [CARD_OUT[0], CARD_OUT[1] + 4], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const blurOut = interpolate(frame, [CARD_OUT[0], CARD_OUT[1] + 4], [0, 26], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (out <= 0.01) return null;
  const drift = frame * 2.0;
  return (
    <AbsoluteFill style={{ overflow: 'hidden', opacity: up * out, filter: `blur(${blurOut}px)` }}>
      {[0, 1, 2].map((row) => {
        const [cL, cR] = ROW_GRADS[row];
        return (
          <div key={row} style={{ position: 'absolute', top: -140 + row * 380, left: 0, whiteSpace: 'nowrap', fontFamily: FONT, fontWeight: 900, fontStyle: 'italic', fontSize: 330, letterSpacing: 6, transform: `translateX(${(row % 2 === 0 ? -1 : 1) * drift - 600}px)` }}>
            {[0, 1, 2, 3].map((i) => <span key={i} style={{ marginRight: 70, color: 'transparent', WebkitTextStroke: `4px ${i % 2 === 0 ? cL : cR}`, filter: `drop-shadow(0 0 18px ${i % 2 === 0 ? cL : cR})`, opacity: 0.6 }}>Result</span>)}
          </div>
        );
      })}
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 30%, rgba(0,0,0,0.72) 85%)' }} />
    </AbsoluteFill>
  );
};

const SmokeRing: React.FC<{ frame: number }> = ({ frame }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const t = frame - RING_T0;
  if (t < 0) return null;
  const grow = Easing.out(Easing.cubic)(Math.min(1, t / 52));
  const R = 46 + 330 * grow + Math.max(0, t - 52) * 1.6;
  const op = interpolate(t, [0, 5, 30, 60], [0, 1, 0.92, 0.72], { extrapolateRight: 'clamp' });
  const w = R * interpolate(t, [0, 52], [0.36, 0.27], { extrapolateRight: 'clamp' });
  const disp = 60 + grow * 90, rot = t * 0.35;
  const flt = (id: string, bf: string, oct: number, seed: number) => (
    <filter id={`${id}-${uid}`} x="-60%" y="-60%" width="220%" height="220%">
      <feTurbulence type="fractalNoise" baseFrequency={bf} numOctaves={oct} seed={seed} result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale={id === 'sA' ? disp : id === 'sB' ? disp * 0.85 : disp * 1.1} xChannelSelector="R" yChannelSelector="G" />
    </filter>
  );
  return (
    <AbsoluteFill>
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        <defs>
          {flt('sA', '0.013 0.016', 4, 11)}{flt('sB', '0.021 0.018', 4, 37)}{flt('sC', '0.019 0.023', 3, 73)}
          <linearGradient id={`rg-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsla(28 45% 78% / 0.85)" /><stop offset="35%" stopColor="hsla(315 45% 74% / 0.85)" /><stop offset="100%" stopColor="hsla(276 42% 66% / 0.85)" />
          </linearGradient>
        </defs>
        <g transform={`rotate(${rot} 960 540)`} opacity={op}>
          <g style={{ filter: `url(#sA-${uid})` }}><circle cx={960} cy={540} r={R} fill="none" stroke="hsla(295 40% 68% / 0.26)" strokeWidth={w * 1.9} style={{ filter: 'blur(22px)' }} /></g>
          <g style={{ filter: `url(#sA-${uid})` }}><circle cx={960} cy={540} r={R} fill="none" stroke={`url(#rg-${uid})`} strokeWidth={w} style={{ filter: 'blur(9px)' }} opacity={0.85} /></g>
          <g style={{ filter: `url(#sB-${uid})` }}><circle cx={960} cy={540} r={R * 0.99} fill="none" stroke="hsla(310 60% 86% / 0.6)" strokeWidth={w * 0.45} style={{ filter: 'blur(6px)' }} /></g>
          <g style={{ filter: `url(#sC-${uid})` }}><circle cx={960} cy={540} r={R * 1.005} fill="none" stroke="hsla(262 40% 10% / 0.32)" strokeWidth={w * 0.4} style={{ filter: 'blur(7px)' }} /></g>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

type Pose = { x: number; y: number; rx: number; ry: number; rz: number; s: number };
const PK: (keyof Pose)[] = ['x', 'y', 'rx', 'ry', 'rz', 's'];
const cm = (p0: number, p1: number, p2: number, p3: number, t: number) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
const spline = (keys: Pose[], u: number): Pose => {
  const sg = u < 0.55 ? 0 : 1, lt = sg === 0 ? u / 0.55 : (u - 0.55) / 0.45;
  const o = {} as Pose;
  for (const k of PK) o[k] = cm(keys[Math.max(0, sg - 1)][k], keys[sg][k], keys[sg + 1][k], keys[Math.min(2, sg + 2)][k], lt);
  return o;
};
const lp = (a: Pose, b: Pose, t: number) => { const o = {} as Pose; for (const k of PK) o[k] = a[k] + (b[k] - a[k]) * t; return o; };

type Card = { k: [Pose, Pose, Pose]; conv: Pose; body: React.ReactNode };
const CARDS: Card[] = [
  { k: [{ x: 0, y: 0, rx: 8, ry: 89, rz: 12, s: 1.0 }, { x: -16, y: -7, rx: 13, ry: 38, rz: -7, s: 1.1 }, { x: -5, y: -2, rx: 3, ry: 11, rz: -2, s: 1.18 }], conv: { x: 0, y: 0, rx: 0, ry: 60, rz: 4, s: 0.12 },
    body: <Crop file="luma-flash-reframe" x={370} y={380} w={750} h={500} k={0.9} r={18} style={{ boxShadow: '0 0 60px rgba(190,140,255,0.3), 0 22px 60px rgba(0,0,0,0.55)' }} /> },
  { k: [{ x: -8, y: -16, rx: 9, ry: 88, rz: 12, s: 1.0 }, { x: -270, y: -80, rx: 16, ry: 44, rz: -8, s: 1.2 }, { x: -330, y: -60, rx: 4, ry: 13, rz: -2, s: 1.3 }], conv: { x: -20, y: -12, rx: 0, ry: 55, rz: 4, s: 0.12 },
    body: <ClipCard from={0} /> },
  { k: [{ x: 8, y: 16, rx: 7, ry: 90, rz: 12, s: 0.95 }, { x: 240, y: 70, rx: 11, ry: 34, rz: -6, s: 1.22 }, { x: 330, y: 70, rx: 2, ry: 9, rz: -1, s: 1.3 }], conv: { x: 15, y: 10, rx: 0, ry: 65, rz: 4, s: 0.12 },
    body: <ClipCard from={20} /> },
];
function ClipCard({ from }: { from: number }) {
  return <div style={{ width: 300, height: 533, borderRadius: 18, overflow: 'hidden', boxShadow: '0 0 60px rgba(190,140,255,0.3), 0 22px 60px rgba(0,0,0,0.55)' }}><OffthreadVideo src={staticFile(`results/${RESULTS[0]}.mp4`)} startFrom={from} muted style={{ width: 300, height: 533, objectFit: 'cover' }} /></div>;
}

export const Flock: React.FC = () => {
  const frame = useCurrentFrame();
  const gid = `sg-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const st = frame - TEXT_T0;
  const ts = interpolate(st, [0, 34], [0.6, 1.0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const to = interpolate(st, [0, 12, 34], [0, 0.8, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const idleAt = (f: number) => { const t = Math.min(f, CARD_OUT[0]) - FLIGHT[1] * 0.86; if (t <= 0) return { ry: 0, rx: 0, rz: 0 }; const r = Math.min(1, t / 14) ** 2; return { ry: t * 0.34 * r, rx: t * -0.1 * r, rz: t * 0.05 * r }; };
  const drift = idleAt(frame);
  return (
    <AbsoluteFill style={{ background: '#060509' }}>
      <Wall frame={frame} />
      {frame < CARD_OUT[1] + 2 && (
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', perspective: 1400 }}>
          {CARDS.map((c, i) => {
            let pose: Pose, op = 1;
            if (frame < FLIGHT[0]) pose = c.k[0];
            else if (frame < CARD_OUT[0]) {
              const u = Easing.out(Easing.cubic)(Math.min(1, (frame - FLIGHT[0]) / (FLIGHT[1] - FLIGHT[0])));
              pose = spline(c.k, u); pose = { ...pose, ry: pose.ry + drift.ry, rx: pose.rx + drift.rx, rz: pose.rz + drift.rz };
            } else {
              const r = Math.min(1, (frame - CARD_OUT[0]) / (CARD_OUT[1] - CARD_OUT[0])), e = Easing.in(Easing.quad)(r);
              pose = lp({ ...c.k[2], ry: c.k[2].ry + drift.ry, rx: c.k[2].rx + drift.rx, rz: c.k[2].rz + drift.rz }, c.conv, e);
              op = 1 - Easing.in(Easing.cubic)(Math.max(0, (r - 0.55) / 0.45));
            }
            return <div key={i} style={{ position: 'absolute', transform: `translate3d(${pose.x}px, ${pose.y}px, 0) rotateX(${pose.rx}deg) rotateY(${pose.ry}deg) rotateZ(${pose.rz}deg) scale(${pose.s})`, opacity: op, zIndex: 10 + i }}>{c.body}</div>;
          })}
        </AbsoluteFill>
      )}
      <SmokeRing frame={frame} />
      {st >= 0 && (
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
          <svg width={1920} height={560} viewBox="0 0 1920 560" style={{ transform: `scale(${ts})`, opacity: to, filter: 'drop-shadow(0 0 26px rgba(190,110,255,0.55))', overflow: 'visible' }}>
            <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#ffe14d" /><stop offset="30%" stopColor="#ff5ad0" /><stop offset="60%" stopColor="#b46bff" /><stop offset="100%" stopColor="#5ad0ff" /></linearGradient></defs>
            <text x="960" y="360" textAnchor="middle" fontFamily={FONT} fontWeight={900} fontStyle="italic" fontSize={400} fill="none" stroke={`url(#${gid})`} strokeWidth={4.5}>Result</text>
          </svg>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

/** Second result beat: the clip large with lime neon outline beside a tilted crop of the final screenshot. */
export const ClipBeside: React.FC = () => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 14], [0, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 40% 50%, rgba(217,255,0,0.1), rgba(5,7,11,0) 60%)' }} />
      <div style={{ position: 'absolute', left: 300, top: 90, width: 506, height: 900, borderRadius: 26, overflow: 'hidden', border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 60px ${BRAND.lime}55`, opacity: o, transform: `translateY(${(1 - o) * 30}px)` }}>
        <OffthreadVideo src={staticFile(`results/${RESULTS[1]}.mp4`)} startFrom={45} muted style={{ width: 506, height: 900, objectFit: 'cover' }} />
      </div>
      <div style={{ position: 'absolute', left: 900, top: 270, perspective: 1600, opacity: o }}>
        <div style={{ transform: `rotateY(${-16 + (1 - o) * -20}deg) rotateX(3deg)`, boxShadow: '0 30px 80px rgba(0,0,0,.7)' }}>
          <Crop file="luma-flash-reframe" x={330} y={340} w={800} h={420} k={1.15} r={18} />
        </div>
      </div>
      <ResultPill />
    </AbsoluteFill>
  );
};
