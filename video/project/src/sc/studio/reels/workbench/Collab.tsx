// collab-cursor-moves on the real step frames.式 B cast-ensemble (steps 4 and 6) and 式 A dialogue-duet (step 5).
// B kept (tuned): 5 cursors staggered 0/5/9/13/17f, spring(damping 15, stiffness 90, mass 0.9) fly-in, badge 12f later (+10px rise), dual-frequency sine drift
// (0.055/0.021 rad/f x +-46/30px, 0.047/0.017 y, per-cursor phase), settle ramp 26f/10f, gather at 92f (26f inOut-cubic) with drift left at 25%, never fully still.
// A kept (tuned): bezier entrances (out-cubic 24f), approach 26-56f, orbit swap 60-98f (upper arc blue / lower arc green, R=270), badge hand-over 70-84f
// (opacity .28+.72 lit, saturate .35+.65 lit, glow > .6), pulse 26-60f, blue exits 104-128f in-cubic, green grows 2.8 -> 70.8x in-cubic 100-134f to the corner.
// Changed: grey canvas / sticky notes / typing cameo -> the real screenshot (dimmed for the duet); name badges are empty colour chips (no invented names);
// the typing cameo becomes a cursor that glides to the lime-highlighted control and presses it (ripple); gather points sit on the highlighted area.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Pill, Stage, clamp, stepFile } from './common';

const c01 = (t: number) => Math.min(1, Math.max(0, t));
const eIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eO = (t: number) => 1 - Math.pow(1 - t, 3);
const eI = (t: number) => t * t * t;
const COL = [BRAND.lime, '#4C8DF6', '#2FBF71', '#F2994A', '#C084FC'];

const Cur: React.FC<{ x: number; y: number; color: string; badge: number; scale: number; lit?: number; badgeW?: number }> = ({ x, y, color, badge, scale, lit = 1, badgeW = 56 }) => (
  <div style={{ position: 'absolute', left: x, top: y, transform: `scale(${scale})`, transformOrigin: '0 0', zIndex: 20 }}>
    <svg width={30} height={44} viewBox="0 0 13.5 20" style={{ display: 'block', overflow: 'visible', filter: `drop-shadow(0 2px 6px rgba(0,0,0,.6))` }}>
      <path d="M0.5 0.5 L0.5 17.2 L4.7 13.4 L7.3 19.5 L10 18.3 L7.4 12.3 L13 12.3 Z" fill={color} stroke={color === BRAND.lime ? '#05070b' : '#fff'} strokeWidth={1.1} strokeLinejoin="round" />
    </svg>
    <div style={{ position: 'absolute', left: 24, top: 40, width: badgeW, height: 17, borderRadius: 7, background: color, opacity: badge * (0.28 + 0.72 * lit), transform: `translateY(${(1 - badge) * 10}px)`, filter: `saturate(${0.35 + 0.65 * lit})`, boxShadow: lit > 0.6 ? `0 0 ${16 * lit}px ${color}` : 'none' }} />
  </div>
);

type Actor = { from: [number, number]; home: [number, number]; delay: number; phase: number };
const ACTORS: Actor[] = [
  { from: [-160, 200], home: [330, 650], delay: 0, phase: 0 },
  { from: [2080, 160], home: [1330, 390], delay: 5, phase: 1.7 },
  { from: [-160, 900], home: [900, 660], delay: 9, phase: 3.1 },
  { from: [2080, 950], home: [1560, 740], delay: 13, phase: 4.4 },
  { from: [900, -180], home: [1000, 480], delay: 17, phase: 5.6 },
];

// screen-space gather targets per chapter; `point` = the control the 5th cursor presses (screen coords)
const ENS: Record<number, { gather: [number, number][]; point?: [number, number] }> = {
  4: { gather: [[1500, 400], [1800, 410], [1560, 500], [1790, 520], [1653, 300]], point: [1653, 300] },
  6: { gather: [[1450, 480], [1700, 520], [1480, 650], [1700, 700], [1590, 590]] },
};

const Ensemble: React.FC<{ n: number; f: number }> = ({ n, f }) => {
  const cfg = ENS[n];
  const gT = eIO(c01((f - 92) / 26));
  const press = cfg.point ? f >= 100 && f < 118 : false;
  const rip = cfg.point ? interpolate(f, [100, 118], [0, 1], clamp) : 0;
  return (
    <>
      {ACTORS.map((a, i) => {
        const s = spring({ frame: f - a.delay, fps: 30, config: { damping: 15, stiffness: 90, mass: 0.9 } });
        let x = a.from[0] + (a.home[0] - a.from[0]) * s, y = a.from[1] + (a.home[1] - a.from[1]) * s;
        const settled = c01((f - a.delay - 26) / 10);
        const dX = Math.sin(f * 0.055 + a.phase) * 46 + Math.sin(f * 0.021 + a.phase * 2) * 30;
        const dY = Math.cos(f * 0.047 + a.phase * 1.3) * 38 + Math.cos(f * 0.017 + a.phase) * 24;
        x += dX * settled * (1 - gT * 0.55); y += dY * settled * (1 - gT * 0.55);
        const g = cfg.gather[i];
        const keep = cfg.point && i === 4 ? 0 : 0.25;
        x = x + (g[0] + dX * keep - x) * gT; y = y + (g[1] + dY * keep - y) * gT;
        return <Cur key={i} x={x} y={y} color={COL[i]} badge={c01((f - a.delay - 12) / 12)} scale={1.7} />;
      })}
      {cfg.point && press ? <div style={{ position: 'absolute', left: cfg.point[0] - 40 * rip, top: cfg.point[1] - 40 * rip, width: 80 * rip, height: 80 * rip, borderRadius: 999, border: `4px solid ${BRAND.lime}`, opacity: 1 - rip, zIndex: 19 }} /> : null}
    </>
  );
};

const bez = (t: number, p0: [number, number], c1: [number, number], c2: [number, number], p3: [number, number]): [number, number] => {
  const u = 1 - t;
  return [u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1]];
};

const Duet: React.FC<{ f: number }> = ({ f }) => {
  const CX = 960, CY = 520, R = 270;
  let [dx, dy] = bez(eO(c01(f / 24)), [-140, 260], [300, 300], [520, 620], [CX - R, CY]);
  if (f > 26) { const t = eIO(c01((f - 26) / 30)); [dx, dy] = bez(t, [CX - R, CY], [CX - R + 120, CY - 150], [CX - 90, CY - 120], [CX - 120, CY - 24]); }
  if (f > 60) {
    const t = eIO(c01((f - 60) / 38)); const a = Math.PI + t * Math.PI;
    dx = CX + Math.cos(a) * (R - 40) * (1 - t * 0.15); dy = CY + Math.sin(a) * (R - 110);
    if (t < 0.08) { const m = t / 0.08; dx = (CX - 120) * (1 - m) + dx * m; dy = (CY - 24) * (1 - m) + dy * m; }
  }
  if (f > 104) { const t = eI(c01((f - 104) / 24)); dx = dx + (-320 - dx) * t; dy = dy + (1240 - dy) * t; }
  let [gx, gy] = bez(c01(eO(c01((f - 4) / 24))), [2080, 820], [1700, 760], [1420, 420], [CX + R, CY]);
  if (f > 30) { const t = eIO(c01((f - 30) / 28)); gx = CX + R + Math.sin(t * Math.PI) * 70 * 0.6; gy = CY - Math.sin(t * Math.PI * 2) * 40; }
  if (f > 60) { const t = eIO(c01((f - 60) / 38)); const a = t * Math.PI; gx = CX + Math.cos(a) * (R - 40); gy = CY + Math.sin(a) * (R - 110); }
  const blow = eI(c01((f - 100) / 34));
  if (f > 100) { gx = gx + (-160 - gx) * blow; gy = gy + (-140 - gy) * blow; }
  const hand = eIO(c01((f - 70) / 14));
  const dLit = f < 24 ? eO(c01(f / 24)) : 1 - hand;
  const pulse = f > 26 && f < 60 ? 1 + Math.sin((f - 26) * 0.5) * 0.05 : 1;
  return (
    <>
      {f <= 132 ? <Cur x={dx} y={dy} color={BRAND.lime} badge={eO(c01((f - 12) / 14)) * (f > 104 ? 1 - eI(c01((f - 104) / 18)) : 1)} scale={2.8 * pulse} lit={dLit} badgeW={44} /> : null}
      <Cur x={gx} y={gy} color="#4C8DF6" badge={eO(c01((f - 18) / 14)) * (1 - c01((f - 102) / 12))} scale={2.8 + blow * 66} lit={hand} badgeW={44} />
    </>
  );
};

export const Collab: React.FC<{ n: number; mode: 'ensemble' | 'duet' }> = ({ n, mode }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  return (
    <AbsoluteFill>
      <Stage file={file} cam={{ cx: 720, cy: 450, z: 1 }} dim={mode === 'duet' ? 0.5 : 1} />
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>{mode === 'ensemble' ? <Ensemble n={n} f={f} /> : <Duet f={f} />}</div>
      <Pill n={n} f={f} />
    </AbsoluteFill>
  );
};
