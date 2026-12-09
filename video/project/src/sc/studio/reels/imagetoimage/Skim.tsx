// runway-ground-skim (ui-entrance), VARIANT for this reel: not the whole page. Only the content column (banner, prompt panel, the four-card
// panel; no rail/header) lands on a dark ground in a low skim, the camera also slides in from the right while the column stands up and
// fills the frame; landing order = filler slivers, panels, then the four cards right-to-left on top.
// Kept (all tuned): START0 6f, GAP 1.5f + seeded jitter <= 1.2f (order never flips), FALL 9f with distance ~ t^2, ZERO rebound,
// hover 560 + (i%3)*160, in-air brighten 1.35x, ground brightness 0.32 -> 0.8 -> 1.0, rise rotX 66 -> 0 over f38-94 (easeRise), camera z -620 -> -320 -> end,
// perspective 1050, perspectiveOrigin y 30% -> 50%, anchor 58% -> 50%, haze / near-blur / sky-dark / vignette fading with the rise.
// Changed: pieces are real slices of the screenshot in true slots; lateral camera slide (x 520 -> 0) added; end z solved so the column fills the frame.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, Rect, TopPill, clamp, stepFile, stepLabel } from './common';

const easeRise = Easing.bezier(0.42, 0, 0.16, 1);
const mulberry32 = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const REGION: Rect = { x: 337, y: 111, w: 1421, h: 954 };
const G = 2.58; // ground px per unit
const GW = REGION.w * G, GH = REGION.h * G;
const Z_END = 1050 * (1 - G / 1.0);

// landing order (index = order): fillers (panel background between cards), panels, then cards right-to-left
const PIECES: Rect[] = [
  { x: 337, y: 806, w: 45, h: 213 }, { x: 698, y: 806, w: 23, h: 213 }, { x: 1035, y: 806, w: 24, h: 213 }, { x: 1375, y: 806, w: 22, h: 213 }, { x: 1712, y: 806, w: 46, h: 213 },
  { x: 337, y: 378, w: 1421, h: 242 },  // prompt panel
  { x: 337, y: 111, w: 1421, h: 245 },  // banner
  { x: 337, y: 620, w: 1421, h: 186 },  // gap + panel heading
  { x: 337, y: 1019, w: 1421, h: 46 },
  { x: 1397, y: 806, w: 315, h: 213 }, { x: 1059, y: 806, w: 316, h: 213 }, { x: 721, y: 806, w: 314, h: 213 }, { x: 382, y: 806, w: 316, h: 213 },
];

export const Skim: React.FC<{ n: number; seed?: number }> = ({ n, seed = 20261209 }) => {
  const frame = useCurrentFrame();
  const file = stepFile(n);
  const rand = mulberry32(seed);
  const jit = PIECES.map(() => rand() * 1.2);
  const START0 = 6, GAP = 1.5, FALLF = 9;
  const lifts = PIECES.map((_, i) => {
    const t = frame - (START0 + i * GAP + jit[i]);
    const H = 560 + (i % 3) * 160;
    if (t <= 0) return H;
    const p = t / FALLF;
    return p < 1 ? H * (1 - p * p) : 0;
  });
  const riseP = interpolate(frame, [38, 94], [0, 1], { easing: easeRise, ...clamp });
  const landP = interpolate(frame, [0, 34], [0, 1], { easing: Easing.bezier(0.3, 0.1, 0.6, 0.9), ...clamp });
  const rx = interpolate(landP, [0, 1], [72, 66]) - 66 * riseP;
  const z = interpolate(landP, [0, 1], [-620, -320]) + riseP * (Z_END - -320);
  const slide = interpolate(frame, [0, 94], [520, 0], { easing: easeRise, ...clamp });
  const bright = interpolate(frame, [0, 32, 86], [0.32, 0.8, 1.0], clamp);
  const anchorTop = 58 - riseP * 8;
  const perspY = 30 + riseP * 20;
  const airOp = 1 - riseP;

  const cam = (children: React.ReactNode) => (
    <AbsoluteFill style={{ perspective: 1050, perspectiveOrigin: `50% ${perspY}%` }}>
      <div style={{ position: 'absolute', left: '50%', top: `${anchorTop}%`, width: 0, height: 0, transformStyle: 'preserve-3d', transform: `translateX(${slide}px) translateZ(${z}px) rotateX(${rx}deg)` }}>
        {children}
      </div>
    </AbsoluteFill>
  );

  const scene = (
    <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translate(${-GW / 2}px, ${-GH / 2}px)` }}>
      <div style={{ width: GW, height: GH, background: '#050505', filter: `brightness(${bright})`, boxShadow: `inset 0 0 0 ${10 * airOp}px ${BRAND.lime}55` }} />
      {PIECES.map((r, i) => {
        const h = lifts[i];
        if (h < 2) return null;
        return (
          <div key={'sh' + i} style={{
            position: 'absolute', left: (r.x - REGION.x) * G + 20, top: (r.y - REGION.y) * G + 14, width: r.w * G - 40, height: r.h * G - 20,
            transform: `translateZ(1px) translate(${h * 0.08}px, ${h * 0.12}px) scale(${1 + h * 0.0004})`,
            background: 'rgba(0,0,0,0.9)', borderRadius: 24, filter: `blur(${10 + h * 0.03}px)`, opacity: Math.max(0.12, 0.38 - h * 0.0003),
          }} />
        );
      })}
      {PIECES.map((r, i) => {
        const h = lifts[i];
        const airLit = h > 2 ? Math.max(1.35, bright) : bright;
        return (
          <div key={'c' + i} style={{
            position: 'absolute', left: (r.x - REGION.x) * G, top: (r.y - REGION.y) * G, transform: `translateZ(${h}px)`, filter: `brightness(${airLit})`,
            boxShadow: h > 2 ? `0 0 ${30 + h * 0.05}px rgba(217,255,0,${Math.min(0.3, h * 0.0004)})` : 'none',
          }}>
            <Crop file={file} R={r} k={G} radius={r.w > 300 && r.w < 400 ? 40 : 0} />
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
      <TopPill n={n} label={stepLabel(n)} op={interpolate(frame, [58, 72], [0, 1], clamp)} y={interpolate(frame, [58, 72], [-14, 0], clamp)} />
    </AbsoluteFill>
  );
};
