// card-flock-tumble (transition), no result clips for this studio: the three "page cards" are three different crops of the final
// step screenshot (uploads-and-use-in-studio). Kept from the demo (timeline in frames): wall lights up 6-22, flight 10-54 on ONE
// Catmull-Rom spline k0 (edge-on, ry ~88-90) -> k1 -> k2 (stacked staircase, scale 1.62-1.74), Easing.out(cubic); idle slow spin from
// f46 (ry +0.34 deg/f, rx -0.1, rz +0.05, squared 14f ramp) until the 10f collapse (62-72, Easing.in(quad), opacity full for the first
// 60%); ONE turbulent smoke ring from f70 (3 feTurbulence displacement layers, grows 46 -> ~376 and keeps growing slowly, decays
// slowly to 0.72); giant outline word from f84 (scale .6 -> 1, opacity 0 -> .8 -> 1 over 34f); ZERO blur on the cards.
// Changed: lime / cream / deep-green palette instead of pink-purple; the wall repeats "Library" and the giant word is "Result"
// (allowed copy); cards are screenshot crops, not placeholder UI. The shot is longer than the 130f demo, so the end state simply holds.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { LIME, STUDIO_NAME, Shot, stepOf } from './common';

const FONT = BRAND.font;
const WALL_UP = [6, 22] as const, FLIGHT = [10, 54] as const, CARD_OUT = [62, 72] as const, RING_T0 = 70, TEXT_T0 = 84;
export const RESULT_FRAMES = { WALL_UP, FLIGHT, CARD_OUT, RING_T0, TEXT_T0 };
const FINAL_FILE = () => stepOf(5).file;

const ROW_GRADS: [string, string][] = [[LIME, '#ffffff'], ['#ffffff', LIME], [LIME, '#9be000']];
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
          <div key={row} style={{ position: 'absolute', top: -140 + row * 380, left: 0, whiteSpace: 'nowrap', fontFamily: FONT, fontWeight: 900, fontSize: 330, letterSpacing: 6, transform: `translateX(${(row % 2 === 0 ? -1 : 1) * drift - 600}px)` }}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} style={{ marginRight: 70, color: 'transparent', WebkitTextStroke: `4px ${i % 2 === 0 ? cL : cR}`, filter: `drop-shadow(0 0 18px ${i % 2 === 0 ? cL : cR})`, opacity: 0.5 }}>{STUDIO_NAME}</span>
            ))}
          </div>
        );
      })}
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 30%, rgba(0,0,0,0.72) 85%)' }} />
    </AbsoluteFill>
  );
};

// crop windows of the 1440x900 final screenshot [x, y], each 1000 x 628 css px, drawn at 0.7 into a 700x440 card
const CROPS: [number, number][] = [[0, 0], [440, 0], [0, 272]];
const Card: React.FC<{ crop: [number, number] }> = ({ crop }) => (
  <div style={{ width: 700, height: 440, borderRadius: 18, overflow: 'hidden', position: 'relative', background: BRAND.bg, boxShadow: `0 0 0 3px ${LIME}, 0 0 70px rgba(217,255,0,0.35), 0 22px 60px rgba(0,0,0,0.55)` }}>
    <Shot file={FINAL_FILE()} style={{ position: 'absolute', left: -crop[0] * 0.7, top: -crop[1] * 0.7, transform: 'scale(0.7)', transformOrigin: '0 0' }} />
  </div>
);

const SmokeRing: React.FC<{ frame: number }> = ({ frame }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const t = frame - RING_T0;
  if (t < 0) return null;
  const grow = Easing.out(Easing.cubic)(Math.min(1, t / 52));
  const R = 46 + 330 * grow + Math.max(0, t - 52) * 1.6;
  const op = interpolate(t, [0, 5, 30, 60], [0, 1, 0.92, 0.72], { extrapolateRight: 'clamp' });
  const w = R * interpolate(t, [0, 52], [0.36, 0.27], { extrapolateRight: 'clamp' });
  const disp = 60 + grow * 90;
  const rot = Math.min(t, 140) * 0.35;
  return (
    <AbsoluteFill>
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        <defs>
          <filter id={`sa-${uid}`} x="-60%" y="-60%" width="220%" height="220%"><feTurbulence type="fractalNoise" baseFrequency="0.013 0.016" numOctaves={4} seed={11} result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale={disp} xChannelSelector="R" yChannelSelector="G" /></filter>
          <filter id={`sb-${uid}`} x="-60%" y="-60%" width="220%" height="220%"><feTurbulence type="fractalNoise" baseFrequency="0.021 0.018" numOctaves={4} seed={37} result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale={disp * 0.85} xChannelSelector="R" yChannelSelector="G" /></filter>
          <filter id={`sc-${uid}`} x="-60%" y="-60%" width="220%" height="220%"><feTurbulence type="fractalNoise" baseFrequency="0.019 0.023" numOctaves={3} seed={73} result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale={disp * 1.1} xChannelSelector="R" yChannelSelector="G" /></filter>
          <linearGradient id={`rg-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsla(64 70% 86% / 0.85)" /><stop offset="35%" stopColor="hsla(68 85% 62% / 0.85)" /><stop offset="100%" stopColor="hsla(100 55% 38% / 0.85)" />
          </linearGradient>
        </defs>
        <g transform={`rotate(${rot} 960 540)`} opacity={op}>
          <g style={{ filter: `url(#sa-${uid})` }}><circle cx={960} cy={540} r={R} fill="none" stroke="hsla(72 60% 60% / 0.26)" strokeWidth={w * 1.9} style={{ filter: 'blur(22px)' }} /></g>
          <g style={{ filter: `url(#sa-${uid})` }}><circle cx={960} cy={540} r={R} fill="none" stroke={`url(#rg-${uid})`} strokeWidth={w} style={{ filter: 'blur(9px)' }} opacity={0.85} /></g>
          <g style={{ filter: `url(#sb-${uid})` }}><circle cx={960} cy={540} r={R * 0.99} fill="none" stroke="hsla(64 80% 92% / 0.6)" strokeWidth={w * 0.45} style={{ filter: 'blur(6px)' }} /></g>
          <g style={{ filter: `url(#sc-${uid})` }}><circle cx={960} cy={540} r={R * 1.005} fill="none" stroke="hsla(120 40% 8% / 0.32)" strokeWidth={w * 0.4} style={{ filter: 'blur(7px)' }} /></g>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

type Pose = { x: number; y: number; rx: number; ry: number; rz: number; s: number };
const KEYS: (keyof Pose)[] = ['x', 'y', 'rx', 'ry', 'rz', 's'];
const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
const splinePose = (keys: Pose[], u: number): Pose => {
  const sg = u < 0.55 ? 0 : 1;
  const lt = sg === 0 ? u / 0.55 : (u - 0.55) / 0.45;
  const out = {} as Pose;
  for (const k of KEYS) out[k] = catmull(keys[Math.max(0, sg - 1)][k], keys[sg][k], keys[sg + 1][k], keys[Math.min(2, sg + 2)][k], lt);
  return out;
};
const CARDS: { k: [Pose, Pose, Pose]; conv: Pose }[] = [
  { k: [{ x: -8, y: -16, rx: 9, ry: 88, rz: 12, s: 1.05 }, { x: -135, y: -92, rx: 16, ry: 44, rz: -8, s: 1.38 }, { x: -108, y: -76, rx: 4, ry: 13, rz: -2, s: 1.62 }], conv: { x: -20, y: -12, rx: 0, ry: 55, rz: 4, s: 0.12 } },
  { k: [{ x: 0, y: 0, rx: 8, ry: 89, rz: 12, s: 1.0 }, { x: -16, y: -7, rx: 13, ry: 38, rz: -7, s: 1.42 }, { x: -5, y: -2, rx: 3, ry: 11, rz: -2, s: 1.68 }], conv: { x: 0, y: 0, rx: 0, ry: 60, rz: 4, s: 0.12 } },
  { k: [{ x: 8, y: 16, rx: 7, ry: 90, rz: 12, s: 0.95 }, { x: 112, y: 78, rx: 11, ry: 34, rz: -6, s: 1.46 }, { x: 90, y: 70, rx: 2, ry: 9, rz: -1, s: 1.74 }], conv: { x: 15, y: 10, rx: 0, ry: 65, rz: 4, s: 0.12 } },
];
const lerpPose = (a: Pose, b: Pose, t: number) => { const o = {} as Pose; for (const k of KEYS) o[k] = a[k] + (b[k] - a[k]) * t; return o; };

export const Result: React.FC = () => {
  const frame = useCurrentFrame();
  const gid = `sg-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const st = frame - TEXT_T0;
  const textScale = interpolate(st, [0, 34], [0.6, 1.0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const textOpacity = interpolate(st, [0, 12, 34], [0, 0.8, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const idleAt = (f: number) => {
    const t = Math.min(f, CARD_OUT[0]) - FLIGHT[1] * 0.86;
    if (t <= 0) return { ry: 0, rx: 0, rz: 0 };
    const ramp = Math.min(1, t / 14) ** 2;
    return { ry: t * 0.34 * ramp, rx: t * -0.1 * ramp, rz: t * 0.05 * ramp };
  };
  const drift = idleAt(frame);
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <Wall frame={frame} />
      {frame < CARD_OUT[1] + 2 && (
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', perspective: 1400 }}>
          {CARDS.map((c, i) => {
            let pose: Pose, op = 1;
            if (frame < FLIGHT[0]) pose = c.k[0];
            else if (frame < CARD_OUT[0]) {
              const u = Easing.out(Easing.cubic)(Math.min(1, (frame - FLIGHT[0]) / (FLIGHT[1] - FLIGHT[0])));
              pose = splinePose(c.k, u);
              pose = { ...pose, ry: pose.ry + drift.ry, rx: pose.rx + drift.rx, rz: pose.rz + drift.rz };
            } else {
              const r = Math.min(1, (frame - CARD_OUT[0]) / (CARD_OUT[1] - CARD_OUT[0]));
              const e = Easing.in(Easing.quad)(r);
              pose = lerpPose({ ...c.k[2], ry: c.k[2].ry + drift.ry, rx: c.k[2].rx + drift.rx, rz: c.k[2].rz + drift.rz }, c.conv, e);
              op = 1 - Easing.in(Easing.cubic)(Math.max(0, (r - 0.55) / 0.45));
            }
            return <div key={i} style={{ position: 'absolute', transform: `translate3d(${pose.x}px, ${pose.y}px, 0) rotateX(${pose.rx}deg) rotateY(${pose.ry}deg) rotateZ(${pose.rz}deg) scale(${pose.s})`, opacity: op, zIndex: 10 + i }}><Card crop={CROPS[i]} /></div>;
          })}
        </AbsoluteFill>
      )}
      <SmokeRing frame={frame} />
      {st >= 0 && (
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
          <svg width={1920} height={560} viewBox="0 0 1920 560" style={{ transform: `scale(${textScale})`, opacity: textOpacity, filter: `drop-shadow(0 0 26px rgba(217,255,0,0.55))`, overflow: 'visible' }}>
            <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#ffffff" /><stop offset="50%" stopColor={LIME} /><stop offset="100%" stopColor="#9be000" /></linearGradient></defs>
            <text x="960" y="360" textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={352} letterSpacing={2} fill="none" stroke={`url(#${gid})`} strokeWidth={4.5}>Result</text>
          </svg>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
