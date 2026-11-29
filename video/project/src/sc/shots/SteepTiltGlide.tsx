// Port of demos/camera/steep-tilt-glide/SteepTiltGlide.tsx (v7, card steep-tilt-glide).
// Kept from the demo: camera is a constant (perspective 1100, origin 30% 58%, rotateY -60, rotateZ -2, transformOrigin left top);
// the ONLY moving quantity is the page's local translateX (bezier 0.3,0.12,0.72,0.9, nonzero end slope, 120f);
// speed ghosts (f-2.5 / f-5 re-projection, opacity ~ speed); FloatWrap hover + same-shape soft shadow, staggered landing by travel;
// reveal from 0.7 shade over ~44f with an extra left-edge gradient.
// Changed: the fake 6200px ClickUp panel -> the REAL Storyboard Studio texture (2400px tall) cut into three columns laid side by side
// (cuts between sidebar items), so the whole real page slides past; ink/purple skin -> #05070b + lime edge light.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { Slice } from '../Slice';
import { Rect } from '../masks';

export const STEEPTILT_BEATS = 8; // ~118f: the demo's tuned 120f glide
export const STEEPTILT_SFX_HINTS = [
  { at: 0, kind: 'whoosh', note: 'wall starts sliding past the fixed camera' },
  { at: 30, kind: 'riser', note: 'slices fall onto the wall as the glide speeds up' },
  { at: 80, kind: 'whoosh', note: 'rail columns sweep through' },
];

const PAGE = 'storyboard';
const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);
const LIME = '#d9ff00';

const FloatWrap: React.FC<{ h: number; children: React.ReactNode }> = ({ h, children }) => (
  <div style={{ position: 'relative', width: '100%', height: '100%' }}>
    {h > 2 && (
      <div style={{
        position: 'absolute', inset: 0,
        transform: `translate(${h * 0.24}px, ${h * 0.46}px) scale(${1 + h * 0.0009})`,
        filter: `blur(${5 + h * 0.075}px) brightness(0.3) saturate(0.4)`,
        opacity: Math.min(0.5, 0.2 + h * 0.0016),
        pointerEvents: 'none',
      }}>{children}</div>
    )}
    <div style={{ transform: `translate(${-h * 0.34}px, ${-h * 0.8}px)`, width: '100%', height: '100%' }}>{children}</div>
  </div>
);

const liftOf = (t: number, land: number, H = 230) => {
  const FALL = 0.32;
  const p = Math.min(1, Math.max(0, (t - (land - FALL)) / FALL));
  return (1 - easeFall(p)) * H;
};

// ---- the real page cut into three columns (page CSS px); cuts fall between sidebar items ----
const GAP = 130;
const COLS = [
  { page: { x: 0, y: 0, w: 1920, h: 968 }, left: 0 },
  { page: { x: 0, y: 968, w: 330, h: 566 }, left: 1920 + GAP },
  { page: { x: 0, y: 1534, w: 330, h: 866 }, left: 1920 + GAP + 330 + GAP },
];
const PW = COLS[2].left + 330;
const PH = 968;

type Part = { r: Rect; radius?: number; H: number };
// protagonist slices of column 1 (page coordinates == panel coordinates), column 2/3 are single whole-strip parts
const PARTS: Part[] = [
  { r: { x: 0, y: 0, w: 1920, h: 70 }, H: 230 },
  { r: { x: 0, y: 70, w: 70, h: 898 }, H: 250 },
  { r: { x: 92, y: 80, w: 1802, h: 262 }, radius: 26, H: 280 },
  { r: { x: 100, y: 376, w: 1786, h: 398 }, radius: 28, H: 260 },
  { r: { x: 96, y: 786, w: 170, h: 30 }, H: 230 },
  { r: COLS[1].page, H: 250 },
  { r: COLS[2].page, H: 240 },
];

const place = (p: Part, i: number) => {
  if (i === 5) return { left: COLS[1].left, top: 0 };
  if (i === 6) return { left: COLS[2].left, top: 0 };
  return { left: p.r.x, top: p.r.y };
};

const Panel: React.FC<{ shade: number; t: number }> = ({ shade, t }) => (
  <div style={{ width: PW, height: PH, position: 'relative' }}>
    {COLS.map((c, i) => (
      <div key={i} style={{
        position: 'absolute', left: c.left, top: 0, width: c.page.w, height: c.page.h,
        background: '#090c11', borderRadius: 30,
        boxShadow: `0 0 0 3px rgba(217,255,0,0.55), 0 0 60px 6px rgba(217,255,0,0.18)`,
      }} />
    ))}
    {PARTS.map((p, i) => {
      const pos = place(p, i);
      const land = 0.34 + 0.56 * Math.min(1, (pos.left + p.r.w * 0.5) / PW); // staggered by travel: near/left lands first
      return (
        <div key={i} style={{ position: 'absolute', left: pos.left, top: pos.top, width: p.r.w, height: p.r.h }}>
          <FloatWrap h={liftOf(t, land, p.H)}>
            <Slice page={PAGE} rect={p.r} radius={p.radius ?? 0} />
          </FloatWrap>
        </div>
      );
    })}
    {/* shade reveal */}
    <div style={{ position: 'absolute', inset: -40, background: '#05070b', opacity: shade, pointerEvents: 'none' }} />
    <div style={{
      position: 'absolute', inset: 0,
      background: 'linear-gradient(90deg, rgba(5,7,11,0.92), rgba(5,7,11,0) 42%)',
      opacity: Math.min(1, shade * 1.6), pointerEvents: 'none',
    }} />
  </div>
);

// camera constants: never animated
const CAM = { persp: 1100, origin: '30% 58%', rotY: -60, rotZ: -2, left: '40%', top: '14%', scale: 0.8 };

const PanelLayer: React.FC<{ lx: number; shade: number; opacity: number; t: number }> = ({ lx, shade, opacity, t }) => (
  <AbsoluteFill style={{ opacity }}>
    <AbsoluteFill style={{ perspective: CAM.persp, perspectiveOrigin: CAM.origin }}>
      <div style={{
        position: 'absolute', left: CAM.left, top: CAM.top,
        transform: `rotateY(${CAM.rotY}deg) rotateZ(${CAM.rotZ}deg)`, transformOrigin: 'left top',
      }}>
        <div style={{ transform: `scale(${CAM.scale}) translateX(${lx}px)`, transformOrigin: 'left top' }}>
          <Panel shade={shade} t={t} />
        </div>
      </div>
    </AbsoluteFill>
  </AbsoluteFill>
);

const GLIDE = 120;
const LX0 = 60;
const LX1 = -(PW - 650);

export const SteepTiltGlide: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  void D; // glide is the demo's 120f; any extra frames hold at the end of the slide
  const glide = Easing.bezier(0.3, 0.12, 0.72, 0.9);
  const lxAt = (g: number) => {
    const p = interpolate(g, [0, GLIDE], [0, 1], { easing: glide, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return interpolate(p, [0, 1], [LX0, LX1]);
  };
  const lx = lxAt(f);
  const shade = interpolate(f, [0, 18, 44], [0.7, 0.4, 0], { extrapolateRight: 'clamp' });
  const speed = Math.abs(lxAt(f - 1) - lxAt(f + 1)) / 2;
  const g1 = Math.min(0.42, speed * 0.03);
  const g2 = Math.min(0.22, speed * 0.016);
  const drop = interpolate(f, [4, 100], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const glow = interpolate(f, [14, 70], [0.15, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ background: '#05070b', overflow: 'hidden' }}>
      <AbsoluteFill style={{
        opacity: glow,
        background: 'radial-gradient(ellipse 40% 50% at 20% 66%, rgba(217,255,0,0.14), transparent 70%)',
      }} />
      {g2 > 0.02 && <PanelLayer lx={lxAt(f - 5)} shade={shade} opacity={g2} t={drop} />}
      {g1 > 0.02 && <PanelLayer lx={lxAt(f - 2.5)} shade={shade} opacity={g1} t={drop} />}
      <PanelLayer lx={lx} shade={shade} opacity={1} t={drop} />
      <AbsoluteFill style={{
        background: 'radial-gradient(ellipse 105% 95% at 55% 42%, transparent 60%, rgba(3,4,7,0.3) 85%, rgba(2,3,5,0.55) 100%)',
        pointerEvents: 'none',
      }} />
    </AbsoluteFill>
  );
};
