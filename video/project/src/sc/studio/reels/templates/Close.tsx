// neon-frame-orbit-drop (ui-entrance). Tuned values kept: 14 f two-headed neon frame trace, rotateY +38 -> -26 / rotateX 6 -> 2.5 /
// rotateZ 3 -> -4.5 arc over 128 f with bezier(.42,.05,.32,1), perspective 1500 with origin 30% -> 64%, mid-arc push 0.9+0.1sin,
// ALL components land on the SAME frame (LAND .52, FALL .3, easeFall bezier(.5,.05,.6,1)) with same-shape soft shadows
// (FloatWrap) converging, background neon tube frames (seeded). Changed: the page is the real overview screenshot cut into its own
// components (each slice lands together), lime/cyan neon instead of violet/orange, the tagline + domain fade in under the settled page.
import React, { useId } from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { Cr, R, clamp } from './common';

const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);
/* 悬浮 + 同形软影（对标批次11 GrazeFaceTour FloatWrap）：
 * h=悬浮高度(px)。本体向左上抬起，原位留模糊压暗同形影，h→0 重合影消失 */
const FloatWrap: React.FC<{ h: number; children: React.ReactNode }> = ({ h, children }) => (
  <div style={{ position: 'relative' }}>
    {h > 1 && (
      <div style={{
        position: 'absolute', inset: 0,
        transform: `translate(${h * 0.26}px, ${h * 0.48}px) scale(${1 + h * 0.0012})`,
        filter: `blur(${2.5 + h * 0.09}px) brightness(0.32) saturate(0.4)`,
        opacity: Math.min(0.4, 0.16 + h * 0.005),
        pointerEvents: 'none',
      }}>{children}</div>
    )}
    <div style={{ transform: `translate(${-h * 0.36}px, ${-h * 0.82}px)` }}>{children}</div>
  </div>
);
const LAND = 0.52;
const liftOf = (t: number, land: number, H: number) => {
  const FALL = 0.3;
  const p = Math.min(1, Math.max(0, (t - (LAND - FALL)) / FALL));
  return (1 - easeFall(p)) * H;
};
const mulberry32 = (a: number) => () => {
  let t = (a += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
type BgFrame = { x: number; y: number; w: number; h: number; hue: string; phase: number; period: number; skew: number };
const HUES = ['#d9ff00', '#9cff3c', '#3cffb0', '#22d8ff', '#d9ff00', '#6cff7a', '#22d8ff'];
const rng = mulberry32(20260718);

const BG_FRAMES: BgFrame[] = Array.from({ length: 18 }).map(() => ({
  x: rng() * 2000 - 120, y: rng() * 1100 - 60,
  w: 160 + rng() * 480, h: 70 + rng() * 220,
  hue: HUES[Math.floor(rng() * HUES.length)],
  phase: rng() * 90, period: 55 + rng() * 70,
  skew: -14 + rng() * 10,
}));

const PW = 1440, PH = 900, PL = 1000;
const FRAME_D = `M 0 ${PH / 2} L 0 0 L ${PW} 0 L ${PW} ${PH} L 0 ${PH} Z`;
const SL: R[] = [
  [0, 0, 2000, 76], [0, 76, 95, 1250], [139, 111, 1955, 391], [139, 425, 1955, 490],
  [139, 535, 1038, 655], [1055, 535, 1955, 655], [139, 672, 1038, 792], [1055, 672, 1955, 792],
  [139, 805, 260, 840], [139, 880, 330, 915],
  [139, 940, 489, 1250], [506, 940, 856, 1250], [872, 940, 1222, 1250], [1239, 940, 1589, 1250], [1605, 940, 1955, 1250],
];
const HEIGHTS = [60, 80, 90, 76, 70, 74, 66, 70, 62, 64, 84, 78, 90, 80, 72];

export const Close: React.FC = () => {
  const frame = useCurrentFrame();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const trace = interpolate(frame, [0, 14], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0.1, 0.3, 1) });
  const lit = interpolate(frame, [8, 30], [0.25, 1], { ...clamp, easing: Easing.bezier(0.35, 0, 0.3, 1) });
  const frameLine = interpolate(frame, [96, 130], [1, 0.35], clamp);
  const rimGlow = interpolate(frame, [0, 20, 108, 138], [0.7, 1, 0.75, 0.5], clamp);
  const bgLit = interpolate(frame, [0, 30, 100, 136], [0.3, 1, 0.85, 0.1], clamp);
  const orbit = interpolate(frame, [0, 128], [0, 1], { ...clamp, easing: Easing.bezier(0.42, 0.05, 0.32, 1) });
  const rotY = 38 - 64 * orbit, rotX = 6 - 2.5 * orbit, rotZ = 3 - 7.5 * orbit;
  const scale = (0.9 + 0.1 * Math.sin(orbit * Math.PI) + 0.02 * orbit) * 0.86;
  const pOrigin = 30 + 34 * orbit;
  const headP = trace * (PL / 2);
  const drop = interpolate(frame, [10, 118], [0, 1], clamp);
  const tag = interpolate(frame, [104, 128], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute' }}>
        <defs><filter id={`obgblur-${uid}`} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation={7} /></filter></defs>
        {BG_FRAMES.map((b, i) => {
          const breath = 0.5 + 0.5 * Math.sin(((frame + b.phase) / b.period) * Math.PI * 2);
          const op = bgLit * (0.18 + 0.4 * breath);
          return (
            <g key={i} transform={`translate(${b.x} ${b.y}) skewY(${b.skew * 0.4}) skewX(${b.skew})`}>
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={7} filter={`url(#obgblur-${uid})`} opacity={op * 0.8} />
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={2} opacity={op} />
            </g>
          );
        })}
      </svg>
      <div style={{ position: 'absolute', inset: 0, perspective: 1500, perspectiveOrigin: `${pOrigin}% 44%` }}>
        <div style={{ position: 'absolute', left: (1920 - PW) / 2, top: (1080 - PH) / 2 - 40, transform: `scale(${scale}) rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`, transformStyle: 'preserve-3d' }}>
          <div style={{ opacity: trace > 0.4 ? 1 : 0, filter: `brightness(${Math.max(0.05, lit)})` }}>
            <div style={{ position: 'relative', width: PW, height: PH, background: '#08090b', borderRadius: 6, overflow: 'visible' }}>
              {SL.map((r, i) => (
                <div key={i} style={{ position: 'absolute', left: r[0] * 0.72, top: r[1] * 0.72 }}>
                  <FloatWrap h={liftOf(drop, LAND, HEIGHTS[i] * 1.7)}>
                    <Cr file="overview" r={r} s={0.72} radius={i < 4 ? 0 : 12} />
                  </FloatWrap>
                </div>
              ))}
            </div>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 6, background: 'linear-gradient(150deg, rgba(20,30,10,0.5), rgba(0,0,0,0.78))', opacity: 1 - lit, pointerEvents: 'none' }} />
          </div>
          <div style={{ position: 'absolute', left: -10, top: -10, width: PW + 20, height: PH + 20, borderRadius: 12, opacity: rimGlow * Math.min(1, trace * 1.6), boxShadow: '-18px -8px 42px 6px rgba(217,255,0,0.34), 22px 24px 56px 12px rgba(34,216,255,0.24), 0 14px 80px 22px rgba(120,255,120,0.18)' }} />
          <svg width={PW + 80} height={PH + 80} viewBox={`-40 -40 ${PW + 80} ${PH + 80}`} style={{ position: 'absolute', left: -40, top: -40 }}>
            <defs>
              <linearGradient id={`omainfg-${uid}`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={PW} y2={PH}>
                <stop offset="0%" stopColor="#d9ff00" /><stop offset="38%" stopColor="#9cff3c" /><stop offset="72%" stopColor="#3cffb0" /><stop offset="100%" stopColor="#22d8ff" />
              </linearGradient>
              <filter id={`ofblur-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={10} /></filter>
              <filter id={`ofblur2-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={3} /></filter>
            </defs>
            {[1, -1].map((dir) => (
              <g key={dir}>
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#omainfg-${uid})`} strokeWidth={14} strokeLinecap="butt" filter={`url(#ofblur-${uid})`} strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.6 * rimGlow} />
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#omainfg-${uid})`} strokeWidth={3.5} strokeLinecap="butt" strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.95 * frameLine} />
                {trace < 1 && <path d={FRAME_D} pathLength={PL} fill="none" stroke="#ffffff" strokeWidth={6} strokeLinecap="round" filter={`url(#ofblur2-${uid})`} strokeDasharray={`8 ${PL}`} strokeDashoffset={dir === 1 ? -Math.max(0, headP - 8) : -(PL - headP)} opacity={0.95} />}
              </g>
            ))}
          </svg>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 56, textAlign: 'center', fontFamily: BRAND.font, opacity: tag, transform: `translateY(${(1 - tag) * 14}px)` }}>
        <div style={{ fontWeight: 900, fontSize: 44, color: '#fff', letterSpacing: -0.5 }}>Every creative tool, one place.</div>
        <div style={{ fontWeight: 900, fontSize: 30, color: BRAND.lime, marginTop: 6 }}>smartvid.app</div>
      </div>
    </AbsoluteFill>
  );
};
