// runway-ground-skim (ui-entrance) ported from demos/ui-entrance/runway-ground-skim/RunwayGroundSkim.tsx (v6).
// Kept (all tuned): START0 6f, GAP 1.5f + seeded jitter <= 1.2f (order never flips), FALL 9f with distance ~ t^2, ZERO rebound,
// hover heights 560 + (i%3)*160, in-air brighten 1.35x, dark ground brightness 0.32 -> 0.8 -> 1.0, rise rotX 66 -> 0 over f38-94 (easeRise),
// camera z -620 -> -320 -> end, perspective 1050, perspectiveOrigin y 30% -> 50%, anchor 58% -> 50%, haze / near-blur / sky-dark / vignette fading with the rise.
// Changed: grey dashboard + placeholder cards -> real slices of the studio screenshot landing in their true slots (the empty black ground is the page
// background), so when the page stands up it IS the screenshot. Ground = 1728x1080 page x G; end z solved so the page fills exactly the 1728x1080 frame.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, Rect, IW, IH, OX, clamp, stepPill } from './common';

const easeRise = Easing.bezier(0.42, 0, 0.16, 1);
const mulberry32 = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const G = 4464 / IW; // ground units per 1728-space px (demo ground is ~4600 wide)
const GW = IW * G, GH = IH * G;
const Z_END = -1050 * (GW / IW - 1);

// real slices (1728x1080 space), row-major, covering every non-black element of the page
const RECTS: Rect[] = [
  { x: 0, y: 0, w: IW, h: 66 },        // header band
  { x: 0, y: 66, w: 82, h: IH - 66 },  // rail
  { x: 111, y: 96, w: 1590, h: 242 },  // banner
  { x: 111, y: 358, w: 1590, h: 220 }, // composer
  { x: 111, y: 617, w: 786, h: 105 },  // step cards
  { x: 911, y: 617, w: 788, h: 105 },
  { x: 111, y: 735, w: 786, h: 105 },
  { x: 911, y: 735, w: 788, h: 105 },
  { x: 108, y: 850, w: 130, h: 30 },   // quick tips
  { x: 108, y: 908, w: 450, h: 56 },   // gallery heading
  { x: 108, y: 983, w: 1592, h: 74 },  // sort + chips
];

export const Runway: React.FC<{ file: string; n: number; reverse?: boolean; seed?: number }> = ({ file, n, reverse = false, seed = 20260718 }) => {
  const frame = useCurrentFrame();
  const rects = reverse ? [...RECTS].reverse() : RECTS;
  const rand = mulberry32(seed);
  const jit = rects.map(() => rand() * 1.2);

  const START0 = 6, GAP = 1.5, FALLF = 9;
  const lifts = rects.map((_, i) => {
    const t = frame - (START0 + i * GAP + jit[i]);
    const H = 560 + (i % 3) * 160;
    if (t <= 0) return H;
    const p = t / FALLF;
    return p < 1 ? H * (1 - p * p) : 0; // gravity, lands and stops: zero rebound
  });

  const riseP = interpolate(frame, [38, 94], [0, 1], { easing: easeRise, ...clamp });
  const landP = interpolate(frame, [0, 34], [0, 1], { easing: Easing.bezier(0.3, 0.1, 0.6, 0.9), ...clamp });
  const rx = interpolate(landP, [0, 1], [72, 66]) - 66 * riseP;
  const z = interpolate(landP, [0, 1], [-620, -320]) + riseP * (Z_END - -320);
  const bright = interpolate(frame, [0, 32, 86], [0.32, 0.8, 1.0], clamp);
  const anchorTop = 58 - riseP * 8;
  const perspY = 30 + riseP * 20;
  const airOp = 1 - riseP;

  const cam = (children: React.ReactNode) => (
    <AbsoluteFill style={{ perspective: 1050, perspectiveOrigin: `50% ${perspY}%` }}>
      <div style={{ position: 'absolute', left: '50%', top: `${anchorTop}%`, width: 0, height: 0, transformStyle: 'preserve-3d', transform: `translateZ(${z}px) rotateX(${rx}deg)` }}>
        {children}
      </div>
    </AbsoluteFill>
  );

  const scene = (
    <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translate(${-GW / 2}px, ${-GH / 2}px)` }}>
      <div style={{ width: GW, height: GH, background: '#050505', filter: `brightness(${bright})`, boxShadow: `inset 0 0 0 ${10 * airOp}px ${BRAND.lime}55` }} />
      {rects.map((r, i) => {
        const h = lifts[i];
        if (h < 2) return null;
        return (
          <div key={'sh' + i} style={{
            position: 'absolute', left: r.x * G + 20, top: r.y * G + 14, width: r.w * G - 40, height: r.h * G - 20,
            transform: `translateZ(1px) translate(${h * 0.08}px, ${h * 0.12}px) scale(${1 + h * 0.0004})`,
            background: 'rgba(0,0,0,0.9)', borderRadius: 24, filter: `blur(${10 + h * 0.03}px)`, opacity: Math.max(0.12, 0.38 - h * 0.0003),
          }} />
        );
      })}
      {rects.map((r, i) => {
        const h = lifts[i];
        const airLit = h > 2 ? Math.max(1.35, bright) : bright;
        return (
          <div key={'c' + i} style={{
            position: 'absolute', left: r.x * G, top: r.y * G, transform: `translateZ(${h}px)`, filter: `brightness(${airLit})`,
            boxShadow: h > 2 ? `0 0 ${30 + h * 0.05}px rgba(217,255,0,${Math.min(0.3, h * 0.0004)})` : 'none',
          }}>
            <Crop file={file} rect={r} k={G} radius={r.h < 70 || r.w > 1500 ? 0 : 14 * G * 0.4} />
          </div>
        );
      })}
    </div>
  );

  return (
    <AbsoluteFill style={{ background: '#030408' }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 60% 14% at 50% 40%, rgba(217,255,0,${(0.12 + landP * 0.08) * airOp}), transparent 75%)` }} />
      {cam(scene)}
      {airOp > 0.02 && (
        <AbsoluteFill style={{
          filter: 'blur(10px) brightness(0.88)', opacity: airOp,
          WebkitMaskImage: 'linear-gradient(180deg, transparent 60%, rgba(0,0,0,0.7) 84%, black 98%)',
          maskImage: 'linear-gradient(180deg, transparent 60%, rgba(0,0,0,0.7) 84%, black 98%)',
        }}>
          {cam(scene)}
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(3,3,6,0.9) 0%, rgba(3,3,6,0.35) 16%, transparent 32%)', opacity: airOp, pointerEvents: 'none' }} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 95% 90% at 50% 55%, transparent 50%, rgba(2,2,5,0.55) 85%, rgba(1,1,4,0.88) 100%)', opacity: 1 - riseP, pointerEvents: 'none' }} />
      {stepPill(n, interpolate(frame, [58, 72], [0, 1], clamp), interpolate(frame, [58, 72], [-14, 0], clamp))}
    </AbsoluteFill>
  );
};
void OX;
