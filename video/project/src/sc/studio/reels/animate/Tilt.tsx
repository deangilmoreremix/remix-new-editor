// steep-tilt-glide (camera) - MIRRORED variant (the first reels use the original right-near / left-far wall at rotateY -60 with a full screenshot + 2 crops).
// Kept from the demo: camera constants never move (perspective 1100, rotateY magnitude 60 inside the 55-65 band, rotateZ magnitude 2, scale .62); ONLY the page's
// local translateX moves, bezier(0.3,0.12,0.72,0.9) over 120f with a tail that never reaches zero slope (range 2060 units like the demo); velocity ghosts at
// f-2.5 / f-5 (opacity ~ speed, caps .42/.22); FloatWrap hover + same-shape soft shadow, staggered landing (FALL .32, bezier(.5,.05,.6,1)); reveal shade .7 -> 0
// over 44f plus an edge shadow that retreats with it.
// Changed: wall is mirrored (rotateY +60, rotateZ +2, perspective origin 70% 58%, anchored at its right edge, near side LEFT, page slides to the RIGHT / far side);
// panel content is a wall of real screenshot crops of this step (items placed by distance-from-start u, so the first thing seen is at the panel's right end);
// lime skin. Item list differs per chapter (one with the full screen first, one pure crop wall).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, Crop } from './common';

const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);
const FloatWrap: React.FC<{ h: number; children: React.ReactNode }> = ({ h, children }) => (
  <div style={{ position: 'relative' }}>
    {h > 2 && <div style={{ position: 'absolute', inset: 0, transform: `translate(${-h * 0.24}px, ${h * 0.46}px) scale(${1 + h * 0.0009})`, filter: `blur(${5 + h * 0.075}px) brightness(0.35) saturate(0.4)`, opacity: Math.min(0.38, 0.15 + h * 0.0016), pointerEvents: 'none' }}>{children}</div>}
    <div style={{ transform: `translate(${h * 0.34}px, ${-h * 0.8}px)` }}>{children}</div>
  </div>
);
const liftOf = (t: number, land: number, H = 230) => {
  const FALL = 0.32;
  const p = Math.min(1, Math.max(0, (t - (land - FALL)) / FALL));
  return (1 - easeFall(p)) * H;
};

export type TiltItem = { file: string; x: number; y: number; w: number; h: number; k: number; u: number; py: number; land: number; H?: number };
type Spec = { n: number; items: TiltItem[] };

const PW = 3700, PH = 1800;
const Panel: React.FC<{ spec: Spec; shade: number; t: number }> = ({ spec, shade, t }) => (
  <div style={{ width: PW, height: PH, background: '#0a0d13', borderRadius: 64, position: 'relative', overflow: 'hidden', boxShadow: `0 0 0 4px ${BRAND.lime}66, 0 0 220px rgba(217,255,0,0.16)` }}>
    {spec.items.map((c, i) => (
      <div key={i} style={{ position: 'absolute', left: PW - c.u - c.w * c.k, top: c.py }}>
        <FloatWrap h={liftOf(t, c.land, c.H ?? 260)}>
          <Crop file={c.file} x={c.x} y={c.y} w={c.w} h={c.h} k={c.k} r={30} style={{ boxShadow: `0 0 0 4px ${BRAND.lime}88` }} />
        </FloatWrap>
      </div>
    ))}
    <div style={{ position: 'absolute', inset: 0, background: '#050409', opacity: shade }} />
    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(270deg, rgba(5,4,9,0.9), rgba(5,4,9,0) 42%)', opacity: Math.min(1, shade * 1.6) }} />
  </div>
);

const CAM = { persp: 1100, origin: '70% 58%', rotY: 60, rotZ: 2, left: '60%', top: '15%', scale: 0.62 };
const PanelLayer: React.FC<{ spec: Spec; lx: number; shade: number; opacity: number; t: number }> = ({ spec, lx, shade, opacity, t }) => (
  <AbsoluteFill style={{ opacity }}>
    <AbsoluteFill style={{ perspective: CAM.persp, perspectiveOrigin: CAM.origin }}>
      <div style={{ position: 'absolute', left: CAM.left, top: CAM.top, transform: `rotateY(${CAM.rotY}deg) rotateZ(${CAM.rotZ}deg)`, transformOrigin: 'left top' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, transform: `translateX(${(lx - PW) * CAM.scale}px) scale(${CAM.scale})`, transformOrigin: 'left top' }}>
          <Panel spec={spec} shade={shade} t={t} />
        </div>
      </div>
    </AbsoluteFill>
  </AbsoluteFill>
);

const GLIDE_RANGE = 2060; // |60 - (-2000)| of the demo
export const TiltMirror: React.FC<{ spec: Spec }> = ({ spec }) => {
  const frame = useCurrentFrame();
  const glide = Easing.bezier(0.3, 0.12, 0.72, 0.9);
  const lxAt = (f: number) => {
    const p = interpolate(f, [0, 120], [0, 1], { easing: glide, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return interpolate(p, [0, 1], [-60, GLIDE_RANGE - 60]);
  };
  const lx = lxAt(frame);
  const shade = interpolate(frame, [0, 18, 44], [0.7, 0.4, 0], { extrapolateRight: 'clamp' });
  const speed = Math.abs(lxAt(frame - 1) - lxAt(frame + 1)) / 2;
  const g1 = Math.min(0.42, speed * 0.03), g2 = Math.min(0.22, speed * 0.016);
  const drop = interpolate(frame, [4, 100], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const glow = interpolate(frame, [14, 70], [0.15, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <AbsoluteFill style={{ opacity: glow, background: 'radial-gradient(ellipse 40% 50% at 80% 66%, rgba(217,255,0,0.10), transparent 70%)' }} />
      {g2 > 0.02 && <PanelLayer spec={spec} lx={lxAt(frame - 5)} shade={shade} opacity={g2} t={drop} />}
      {g1 > 0.02 && <PanelLayer spec={spec} lx={lxAt(frame - 2.5)} shade={shade} opacity={g1} t={drop} />}
      <PanelLayer spec={spec} lx={lx} shade={shade} opacity={1} t={drop} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 105% 95% at 45% 42%, transparent 60%, rgba(3,2,8,0.25) 85%, rgba(2,1,6,0.5) 100%)', pointerEvents: 'none' }} />
      <ChapterPill n={spec.n} />
    </AbsoluteFill>
  );
};
