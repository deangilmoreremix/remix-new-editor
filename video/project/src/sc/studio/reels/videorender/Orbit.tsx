import React, { useId } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { BG, CL, LIME, Win } from './common';

// neon-frame-orbit-drop (ui-entrance), ported from demos/ui-entrance/neon-frame-orbit-drop/NeonFrameForerunOrbit.tsx (v5). Close chapter.
// Kept (all tuned): neon frame draws itself in 14 f from the left-edge midpoint both ways (bezier .3,.1,.3,1), panel lights 0.25 -> 1 over f8..30, orbit f0..128 with
// bezier(.42,.05,.32,1): rotateY +38 -> -26, rotateX 6 -> 3.5, rotateZ 3 -> -4.5, scale .9+.1*sin(pi*orbit)+.02*orbit, perspective 1500 with origin 30% -> 64% (44% y);
// THE POINT: every component lifts, falls and lands on the SAME frame (LAND=.52, FALL=.3 of drop = (f-10)/108, easeFall bezier(.5,.05,.6,1)), the same-shape soft shadow
// (blur 2.5+h*.09, offset h*.26/h*.48, opacity min(.4,.16+h*.005)) converges with them, zero stagger; background neon-tube frames (18, seeded mulberry32(20260718),
// breathing), frame line 1 -> .35 over f96..130, rim glow, bgLit fade out by f136.
// Changed: the grey demo page is the REAL overview screenshot cut into 7 real components (top bar, sidebar, hero banner, title+pipeline, player, queue, output panel) that all
// drop together (heights 90-180 px); neon palette purple/orange -> brand lime / mint; frame size 1224x765 (0.85 page) so smartvid.app fits below; smartvid.app fades in after the landing.
const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);
const FloatWrap: React.FC<{ h: number; children: React.ReactNode }> = ({ h, children }) => (
  <div style={{ position: 'relative', width: '100%', height: '100%' }}>
    {h > 1 && <div style={{ position: 'absolute', inset: 0, transform: `translate(${h * 0.26}px, ${h * 0.48}px) scale(${1 + h * 0.0012})`, filter: `blur(${2.5 + h * 0.09}px) brightness(0.32) saturate(0.4)`, opacity: Math.min(0.4, 0.16 + h * 0.005), pointerEvents: 'none' }}>{children}</div>}
    <div style={{ position: 'absolute', inset: 0, transform: `translate(${-h * 0.36}px, ${-h * 0.82}px)` }}>{children}</div>
  </div>
);
const LAND = 0.52;
const liftOf = (t: number, H: number) => { const FALL = 0.3; const p = Math.min(1, Math.max(0, (t - (LAND - FALL)) / FALL)); return (1 - easeFall(p)) * H; };
const mulberry32 = (a: number) => () => { let t = (a += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const K = 0.85, PW = 1440 * K, PH = 900 * K, PL = 1000;
const FRAME_D = `M 0 ${PH / 2} L 0 0 L ${PW} 0 L ${PW} ${PH} L 0 ${PH} Z`;
type Comp = { x: number; y: number; w: number; h: number; H: number; r?: number };
const COMPS: Comp[] = [
  { x: 0, y: 0, w: 1440, h: 56, H: 120 }, { x: 0, y: 56, w: 68, h: 844, H: 150 }, { x: 99, y: 88, w: 1309, h: 241, H: 170, r: 24 },
  { x: 100, y: 369, w: 945, h: 207, H: 110, r: 20 }, { x: 100, y: 590, w: 945, h: 310, H: 140, r: 20 }, { x: 1069, y: 369, w: 339, h: 370, H: 180, r: 20 }, { x: 1069, y: 745, w: 339, h: 155, H: 100, r: 20 },
];
const HUES = ['#d9ff00', '#a8ff4a', '#3dffc4', '#7dffe0', '#eaff6a', '#b5ff00', '#5cffa8'];
const rng = mulberry32(20260718);
const BG_FRAMES = Array.from({ length: 18 }).map(() => ({ x: rng() * 2000 - 120, y: rng() * 1100 - 60, w: 160 + rng() * 480, h: 70 + rng() * 220, hue: HUES[Math.floor(rng() * HUES.length)], phase: rng() * 90, period: 55 + rng() * 70, skew: -14 + rng() * 10 }));

export const OrbitClose: React.FC = () => {
  const frame = useCurrentFrame();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const trace = interpolate(frame, [0, 14], [0, 1], { ...CL, easing: Easing.bezier(0.3, 0.1, 0.3, 1) });
  const lit = interpolate(frame, [8, 30], [0.25, 1], { ...CL, easing: Easing.bezier(0.35, 0, 0.3, 1) });
  const frameLine = interpolate(frame, [96, 130], [1, 0.35], CL);
  const rimGlow = interpolate(frame, [0, 20, 108, 138], [0.7, 1, 0.75, 0.5], CL);
  const bgLit = interpolate(frame, [0, 30, 100, 136], [0.3, 1, 0.85, 0.1], CL);
  const orbit = interpolate(frame, [0, 128], [0, 1], { ...CL, easing: Easing.bezier(0.42, 0.05, 0.32, 1) });
  const rotY = 38 - 64 * orbit, rotX = 6 - 2.5 * orbit, rotZ = 3 - 7.5 * orbit;
  const scale = 0.9 + 0.1 * Math.sin(orbit * Math.PI) + 0.02 * orbit;
  const pOrigin = 30 + 34 * orbit;
  const headP = trace * (PL / 2);
  const drop = interpolate(frame, [10, 118], [0, 1], CL);
  const sub = interpolate(frame, [112, 132], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute' }}>
        <defs><filter id={`obg-${uid}`} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation={7} /></filter></defs>
        {BG_FRAMES.map((b, i) => {
          const breath = 0.5 + 0.5 * Math.sin(((frame + b.phase) / b.period) * Math.PI * 2);
          const op = bgLit * (0.18 + 0.4 * breath);
          return (
            <g key={i} transform={`translate(${b.x} ${b.y}) skewY(${b.skew * 0.4}) skewX(${b.skew})`}>
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={7} filter={`url(#obg-${uid})`} opacity={op * 0.8} />
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={2} opacity={op} />
            </g>
          );
        })}
      </svg>
      <div style={{ position: 'absolute', inset: 0, perspective: 1500, perspectiveOrigin: `${pOrigin}% 44%` }}>
        <div style={{ position: 'absolute', left: (1920 - PW) / 2, top: (1080 - PH) / 2 - 20, width: PW, height: PH, transform: `scale(${scale}) rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`, transformStyle: 'preserve-3d' }}>
          <div style={{ position: 'absolute', inset: 0, opacity: trace > 0.4 ? 1 : 0, filter: `brightness(${Math.max(0.05, lit)})` }}>
            <div style={{ position: 'absolute', inset: 0, background: '#0b0c0d', borderRadius: 6 }} />
            {COMPS.map((c, i) => (
              <div key={i} style={{ position: 'absolute', left: c.x * K, top: c.y * K, width: c.w * K, height: c.h * K }}>
                <FloatWrap h={liftOf(drop, c.H)}>
                  <Win file="overview" x={c.x} y={c.y} w={c.w} h={c.h} k={K} style={{ borderRadius: (c.r ?? 0) * K }} />
                </FloatWrap>
              </div>
            ))}
            <div style={{ position: 'absolute', inset: 0, borderRadius: 6, background: 'linear-gradient(150deg, rgba(10,30,20,0.5), rgba(0,0,0,0.78))', opacity: 1 - lit, pointerEvents: 'none' }} />
          </div>
          <div style={{ position: 'absolute', left: -10, top: -10, width: PW + 20, height: PH + 20, borderRadius: 12, opacity: rimGlow * Math.min(1, trace * 1.6), boxShadow: '-18px -8px 42px 6px rgba(217,255,0,0.34), 22px 24px 56px 12px rgba(61,255,196,0.26), 0 14px 80px 22px rgba(168,255,74,0.18)' }} />
          <svg width={PW + 80} height={PH + 80} viewBox={`-40 -40 ${PW + 80} ${PH + 80}`} style={{ position: 'absolute', left: -40, top: -40 }}>
            <defs>
              <linearGradient id={`omf-${uid}`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={PW} y2={PH}>
                <stop offset="0%" stopColor="#d9ff00" /><stop offset="40%" stopColor="#a8ff4a" /><stop offset="72%" stopColor="#3dffc4" /><stop offset="100%" stopColor="#7dffe0" />
              </linearGradient>
              <filter id={`ofb-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={10} /></filter>
              <filter id={`ofb2-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={3} /></filter>
            </defs>
            {[1, -1].map((dir) => (
              <g key={dir}>
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#omf-${uid})`} strokeWidth={14} filter={`url(#ofb-${uid})`} strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.6 * rimGlow} />
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#omf-${uid})`} strokeWidth={3.5} strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.95 * frameLine} />
                {trace < 1 && <path d={FRAME_D} pathLength={PL} fill="none" stroke="#ffffff" strokeWidth={6} strokeLinecap="round" filter={`url(#ofb2-${uid})`} strokeDasharray={`8 ${PL}`} strokeDashoffset={dir === 1 ? -Math.max(0, headP - 8) : -(PL - headP)} opacity={0.95} />}
              </g>
            ))}
          </svg>
        </div>
      </div>
      <div style={{ position: 'absolute', top: 968, left: 0, width: 1920, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: LIME, letterSpacing: '0.3em', opacity: sub }}>smartvid.app</div>
    </AbsoluteFill>
  );
};
export const orbitSfx = () => [{ at: 0, src: 'riser-cine', vol: 0.18, dur: 60 }, { at: 62, src: 'impact-cine-big', vol: 0.22 }, { at: 112, src: 'sparkle', vol: 0.25 }];
