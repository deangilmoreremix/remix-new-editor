// CLOSE: neon-frame-orbit-drop. Kept: gradient neon frame traced from the left-edge midpoint both ways in 14f, rotateY +38 -> -26 arc over 128f with the
// perspective origin following (30% -> 64%), ALL components lifted and landing at the SAME moment (LAND 0.52, FALL 0.3, zero stagger; only heights differ),
// same-shape soft shadows converging with the lift, background neon tube frames, frame line fading 1 -> 0.35 after f96, true rest after landing.
// Surface: the pieces are real slices of the final step screenshot (sidebar, top bar, banner, toolbar, five cards, rest); neon recoloured to the lime skin.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, FILES, Shot, cl, hh } from './common';

const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);
const LAND = 0.52;
const liftOf = (t: number, H: number) => { const FALL = 0.3; const p = Math.min(1, Math.max(0, (t - (LAND - FALL)) / FALL)); return (1 - easeFall(p)) * H; };
export const closeSfx = (): StudioSfx[] => [{ at: 4, src: 'sweep-short', vol: 0.3 }, { at: 62, src: 'impact-cine-big', vol: 0.4, dur: 45 }];

const PS = 0.97; // layout scale of the page in the panel
const PW = 1440 * PS, PH = 900 * PS, PL = 1000;
const FRAME_D = `M 0 ${PH / 2} L 0 0 L ${PW} 0 L ${PW} ${PH} L 0 ${PH} Z`;
// slices (css px of the 1440x900 screenshot) that tile the whole page; h = lift height
const SLICES: { x: number; y: number; w: number; h: number; H: number }[] = [
  { x: 0, y: 0, w: 68, h: 225, H: 90 }, { x: 0, y: 225, w: 68, h: 225, H: 120 }, { x: 0, y: 450, w: 68, h: 225, H: 84 }, { x: 0, y: 675, w: 68, h: 225, H: 110 },
  { x: 68, y: 0, w: 1372, h: 56, H: 150 }, { x: 68, y: 56, w: 1372, h: 206, H: 104 }, { x: 68, y: 262, w: 1372, h: 68, H: 130 },
  { x: 68, y: 330, w: 246, h: 250, H: 96 }, { x: 314, y: 330, w: 220, h: 250, H: 140 }, { x: 534, y: 330, w: 220, h: 250, H: 86 }, { x: 754, y: 330, w: 220, h: 250, H: 124 }, { x: 974, y: 330, w: 220, h: 250, H: 100 }, { x: 1194, y: 330, w: 246, h: 250, H: 118 },
  { x: 68, y: 580, w: 1372, h: 320, H: 70 },
];
const FloatWrap: React.FC<{ h: number; children: React.ReactNode }> = ({ h, children }) => (
  <div style={{ position: 'relative', width: '100%', height: '100%' }}>
    {h > 1 && <div style={{ position: 'absolute', inset: 0, transform: `translate(${h * 0.26}px, ${h * 0.48}px) scale(${1 + h * 0.0012})`, filter: `blur(${2.5 + h * 0.09}px) brightness(0.32) saturate(0.4)`, opacity: Math.min(0.4, 0.16 + h * 0.005), pointerEvents: 'none' }}>{children}</div>}
    <div style={{ width: '100%', height: '100%', transform: `translate(${-h * 0.36}px, ${-h * 0.82}px)` }}>{children}</div>
  </div>
);
const rng = (() => { let k = 0; return () => hh(++k * 7.7); })();
const HUES = ['#d9ff00', '#7dffb0', '#b8ff3c', '#3cffd2', '#eaff6a', '#a2ff7a'];
const BG = Array.from({ length: 18 }).map(() => ({ x: rng() * 2000 - 120, y: rng() * 1100 - 60, w: 160 + rng() * 480, h: 70 + rng() * 220, hue: HUES[Math.floor(rng() * HUES.length)], phase: rng() * 90, period: 55 + rng() * 70, skew: -14 + rng() * 10 }));

export const Close: React.FC<{ D: number }> = ({ D }) => {
  const f0 = useCurrentFrame();
  const f = f0 * (138 / D); // tuned 138f timeline stretched over the shot
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const trace = interpolate(f, [0, 14], [0, 1], { ...cl, easing: Easing.bezier(0.3, 0.1, 0.3, 1) });
  const lit = interpolate(f, [8, 30], [0.25, 1], { ...cl, easing: Easing.bezier(0.35, 0, 0.3, 1) });
  const frameLine = interpolate(f, [96, 130], [1, 0.35], cl);
  const rimGlow = interpolate(f, [0, 20, 108, 138], [0.7, 1, 0.75, 0.5], cl);
  const bgLit = interpolate(f, [0, 30, 100, 136], [0.3, 1, 0.85, 0.1], cl);
  const orbit = interpolate(f, [0, 128], [0, 1], { ...cl, easing: Easing.bezier(0.42, 0.05, 0.32, 1) });
  const rotY = 38 - 64 * orbit, rotX = 6 - 2.5 * orbit, rotZ = 3 - 7.5 * orbit;
  const scale = 0.9 + 0.1 * Math.sin(orbit * Math.PI) + 0.02 * orbit;
  const pOrigin = 30 + 34 * orbit;
  const headP = trace * (PL / 2);
  const drop = interpolate(f, [10, 118], [0, 1], cl);
  const txt = interpolate(f0, [D - 40, D - 26], [0, 1], cl);
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute' }}>
        <defs><filter id={`bg-${uid}`} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation={7} /></filter></defs>
        {BG.map((b, i) => {
          const breath = 0.5 + 0.5 * Math.sin(((f + b.phase) / b.period) * Math.PI * 2);
          const op = bgLit * (0.18 + 0.4 * breath);
          return (
            <g key={i} transform={`translate(${b.x} ${b.y}) skewY(${b.skew * 0.4}) skewX(${b.skew})`}>
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={7} filter={`url(#bg-${uid})`} opacity={op * 0.8} />
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={2} opacity={op} />
            </g>
          );
        })}
      </svg>
      <div style={{ position: 'absolute', inset: 0, perspective: 1500, perspectiveOrigin: `${pOrigin}% 44%` }}>
        <div style={{ position: 'absolute', left: (1920 - PW) / 2, top: (1080 - PH) / 2 - 24, transform: `scale(${scale}) rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`, transformStyle: 'preserve-3d' }}>
          <div style={{ position: 'relative', width: PW, height: PH, opacity: trace > 0.4 ? 1 : 0, filter: `brightness(${Math.max(0.05, lit)})`, background: '#050505', borderRadius: 6, overflow: 'visible' }}>
            {SLICES.map((s, i) => (
              <div key={i} style={{ position: 'absolute', left: s.x * PS, top: s.y * PS, width: s.w * PS, height: s.h * PS }}>
                <FloatWrap h={liftOf(drop, s.H)}>
                  <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
                    <Shot file={FILES[5]} s={PS} style={{ position: 'absolute', left: -s.x * PS, top: -s.y * PS }} />
                  </div>
                </FloatWrap>
              </div>
            ))}
            <div style={{ position: 'absolute', inset: 0, borderRadius: 6, background: 'linear-gradient(150deg, rgba(10,30,20,0.5), rgba(0,0,0,0.78))', opacity: 1 - lit, pointerEvents: 'none' }} />
          </div>
          <div style={{ position: 'absolute', left: -10, top: -10, width: PW + 20, height: PH + 20, borderRadius: 12, opacity: rimGlow * Math.min(1, trace * 1.6), boxShadow: '-18px -8px 42px 6px rgba(217,255,0,0.34), 22px 24px 56px 12px rgba(60,255,190,0.26), 0 14px 80px 22px rgba(180,255,80,0.18)' }} />
          <svg width={PW + 80} height={PH + 80} viewBox={`-40 -40 ${PW + 80} ${PH + 80}`} style={{ position: 'absolute', left: -40, top: -40 }}>
            <defs>
              <linearGradient id={`g-${uid}`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={PW} y2={PH}>
                <stop offset="0%" stopColor="#d9ff00" /><stop offset="45%" stopColor="#b6ff4a" /><stop offset="100%" stopColor="#4dffc0" />
              </linearGradient>
              <filter id={`b1-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={10} /></filter>
              <filter id={`b2-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={3} /></filter>
            </defs>
            {[1, -1].map((dir) => (
              <g key={dir}>
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#g-${uid})`} strokeWidth={14} filter={`url(#b1-${uid})`} strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.6 * rimGlow} />
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#g-${uid})`} strokeWidth={3.5} strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.95 * frameLine} />
                {trace < 1 && <path d={FRAME_D} pathLength={PL} fill="none" stroke="#fff" strokeWidth={6} strokeLinecap="round" filter={`url(#b2-${uid})`} strokeDasharray={`8 ${PL}`} strokeDashoffset={dir === 1 ? -Math.max(0, headP - 8) : -(PL - headP)} opacity={0.95} />}
              </g>
            ))}
          </svg>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 28, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif', fontWeight: 900, opacity: txt, transform: `translateY(${(1 - txt) * 14}px)` }}>
        <span style={{ fontSize: 30, color: '#fff' }}>Every creative tool, one place.</span>
        <span style={{ fontSize: 30, color: '#d9ff00', marginLeft: 36 }}>smartvid.app</span>
      </div>
    </AbsoluteFill>
  );
};
