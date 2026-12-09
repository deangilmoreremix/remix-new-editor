// neon-frame-forerun (ui-entrance, fresh protagonist) ported from demos/ui-entrance/neon-frame-forerun/NeonFrameForerun.tsx (v3).
// Kept (all tuned): trace [2,28] bezier(.3,.1,.3,1), two heads race from the middle of one edge round a right-angle frame (dash PL=1000, glow stroke 14/blur 10, core 3.5, white head 6),
// lit [24,46,78] 0 -> .3 -> 1 bezier(.35,0,.3,1) (brightness filter + cold cover), frameLine [50,90], rimGlow [28,60,108,132], bgLit [8,44,96,128] with 18 skewed neon tubes (seeded) that die
// mid-first/tail-last, settle [0,70] outCubic with strong perspective start (rotY -26, rotX 7, rotZ -9, scale .94 -> 1.04), perspective 1600 origin 42% 40%, drop [34,98], FloatWrap (lift
// = (1 - easeFall(p)) * H, shadow = blurred darkened copy offset (h*.26, h*.48)), easeFall bezier(.5,.05,.6,1), FALL .3, H = 1.7 * (60..90), staggered lands in reading order.
// Changed: the demo's grey placeholder UI is replaced by REAL crops of the step screenshot cut into bands/cells (each cell is one FloatWrap); the tilt settles to a gentler end pose
// (rotY -7, rotX 2, rotZ -2 instead of -11/4/-4.5) so small UI text stays readable; palette lime/amber/teal (skin); per-chapter crop, mirror (frame starts on the right edge) and hues.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, Rect, TopPill, clamp, stepFile, stepLabel } from './common';

const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);
const FloatWrap: React.FC<{ h: number; children: React.ReactNode }> = ({ h, children }) => (
  <div style={{ position: 'relative' }}>
    {h > 1 && (
      <div style={{ position: 'absolute', inset: 0, transform: `translate(${h * 0.26}px, ${h * 0.48}px) scale(${1 + h * 0.0012})`, filter: `blur(${2.5 + h * 0.09}px) brightness(0.32) saturate(0.4)`, opacity: Math.min(0.4, 0.16 + h * 0.005), pointerEvents: 'none' }}>{children}</div>
    )}
    <div style={{ transform: `translate(${-h * 0.36}px, ${-h * 0.82}px)` }}>{children}</div>
  </div>
);
const liftOf = (t: number, land: number, H: number) => {
  const FALL = 0.3;
  const p = Math.min(1, Math.max(0, (t - (land - FALL)) / FALL));
  return (1 - easeFall(p)) * H;
};
const mulberry32 = (a: number) => () => { let t = (a += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export type Cell = { r: Rect; land: number; h?: number };
export type NeonCfg = { n: number; R: Rect; k: number; cells: Cell[]; flip?: 1 | -1; hues: [string, string, string]; seed: number; dy?: number; file?: string };
const PL = 1000;

export const Neon: React.FC<{ cfg: NeonCfg }> = ({ cfg }) => {
  const frame = useCurrentFrame();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { R, k, cells, hues } = cfg;
  const flip = cfg.flip ?? 1;
  const file = cfg.file ?? stepFile(cfg.n);
  const PW = R.w * k, PH = R.h * k;
  const FRAME_D = flip === 1 ? `M 0 ${PH / 2} L 0 0 L ${PW} 0 L ${PW} ${PH} L 0 ${PH} Z` : `M ${PW} ${PH / 2} L ${PW} 0 L 0 0 L 0 ${PH} L ${PW} ${PH} Z`;
  const trace = interpolate(frame, [2, 28], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0.1, 0.3, 1) });
  const lit = interpolate(frame, [24, 46, 78], [0.0, 0.3, 1], { ...clamp, easing: Easing.bezier(0.35, 0, 0.3, 1) });
  const frameLine = interpolate(frame, [50, 90], [1, 0], clamp);
  const rimGlow = interpolate(frame, [28, 60, 108, 132], [0.9, 1, 0.75, 0.5], clamp);
  const bgLit = interpolate(frame, [8, 44, 96, 128], [0.15, 1, 0.85, 0.06], clamp);
  const settle = interpolate(frame, [0, 70], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const rotY = flip * (-26 + 19 * settle);
  const rotX = 7 - 5 * settle;
  const rotZ = flip * (-9 + 7 * settle);
  const scale = 0.94 + 0.1 * settle;
  const headP = trace * (PL / 2);
  const drop = interpolate(frame, [34, 98], [0, 1], clamp);
  const rng = mulberry32(cfg.seed);
  const HUES = [...hues, hues[0], hues[1], hues[0]];
  const BG = Array.from({ length: 18 }).map(() => ({ x: rng() * 2000 - 120, y: rng() * 1100 - 60, w: 160 + rng() * 480, h: 70 + rng() * 220, hue: HUES[Math.floor(rng() * HUES.length)], phase: rng() * 90, period: 55 + rng() * 70, skew: -14 + rng() * 10 }));
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute' }}>
        <defs><filter id={`bgblur-${uid}`} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation={7} /></filter></defs>
        {BG.map((b, i) => {
          const breath = 0.5 + 0.5 * Math.sin(((frame + b.phase) / b.period) * Math.PI * 2);
          const op = bgLit * (0.18 + 0.4 * breath);
          return (
            <g key={i} transform={`translate(${b.x} ${b.y}) skewY(${b.skew * 0.4}) skewX(${b.skew})`}>
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={7} filter={`url(#bgblur-${uid})`} opacity={op * 0.8} />
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={2} opacity={op} />
            </g>
          );
        })}
      </svg>
      <div style={{ position: 'absolute', inset: 0, perspective: 1600, perspectiveOrigin: '42% 40%' }}>
        <div style={{ position: 'absolute', left: (1920 - PW) / 2, top: (1080 - PH) / 2 + 24, transform: `scale(${scale}) rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`, transformStyle: 'preserve-3d' }}>
          <div style={{ opacity: trace > 0.55 ? 1 : 0, filter: `brightness(${Math.max(0.05, lit)})`, position: 'relative' }}>
            <div style={{ width: PW, height: PH, position: 'relative', background: '#07090c', borderRadius: 6 }}>
              {cells.map((c, i) => (
                <div key={i} style={{ position: 'absolute', left: (c.r.x - R.x) * k, top: (c.r.y - R.y) * k, width: c.r.w * k, height: c.r.h * k }}>
                  {(() => { const H = (c.h ?? 72) * 1.7, h = liftOf(drop, c.land, H); return <div style={{ opacity: 0.3 + 0.7 * (1 - h / H) }}><FloatWrap h={h}><Crop file={file} R={c.r} k={k} /></FloatWrap></div>; })()}
                </div>
              ))}
            </div>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 6, background: 'linear-gradient(150deg, rgba(20,40,10,0.5), rgba(0,0,0,0.78))', opacity: 1 - lit, pointerEvents: 'none' }} />
          </div>
          <div style={{ position: 'absolute', left: -10, top: -10, width: PW + 20, height: PH + 20, borderRadius: 12, opacity: rimGlow * Math.min(1, trace * 1.6), boxShadow: `-18px -8px 42px 6px ${hues[0]}55, 22px 24px 56px 12px ${hues[1]}40, 0 14px 80px 22px ${hues[2]}30`, pointerEvents: 'none' }} />
          <svg width={PW + 80} height={PH + 80} viewBox={`-40 -40 ${PW + 80} ${PH + 80}`} style={{ position: 'absolute', left: -40, top: -40, pointerEvents: 'none' }}>
            <defs>
              <linearGradient id={`mainfg-${uid}`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={PW} y2={PH}>
                <stop offset="0%" stopColor={hues[0]} /><stop offset="55%" stopColor={hues[1]} /><stop offset="100%" stopColor={hues[2]} />
              </linearGradient>
              <filter id={`fblur-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={10} /></filter>
              <filter id={`fblur2-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={3} /></filter>
            </defs>
            {[1, -1].map((dir) => (
              <g key={dir}>
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#mainfg-${uid})`} strokeWidth={14} strokeLinecap="butt" filter={`url(#fblur-${uid})`} strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.6 * rimGlow} />
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#mainfg-${uid})`} strokeWidth={3.5} strokeLinecap="butt" strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.95 * Math.max(frameLine, 0.25)} />
                {trace < 1 && (
                  <path d={FRAME_D} pathLength={PL} fill="none" stroke="#ffffff" strokeWidth={6} strokeLinecap="round" filter={`url(#fblur2-${uid})`} strokeDasharray={`8 ${PL}`} strokeDashoffset={dir === 1 ? -Math.max(0, headP - 8) : -(PL - headP)} opacity={0.95} />
                )}
              </g>
            ))}
          </svg>
        </div>
      </div>
      <TopPill n={cfg.n} label={stepLabel(cfg.n)} op={interpolate(frame, [30, 44], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
