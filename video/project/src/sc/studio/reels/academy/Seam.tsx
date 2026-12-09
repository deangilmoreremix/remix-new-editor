// transition-hidden-cut (fresh protagonist): the seam between two chapters IS the item boundary. Each side renders its 7 frames of the same continuous move.
// Form A invisible-cut (kept from InvisibleCut.tsx): occluder 1600x1000 at scale(1.6), x -2200 -> 2600 over 14f bezier(0.3,0,0.7,1), cut at the mid frame (full cover -280..2280),
// 4 manual after-images (opacity .35/.22/.13/.07, blur 14px, spacing .55f), card blur 8px + skewX(-v*0.018deg), background wind-shove +-40px (ease-in 7f before the cut, ease-out 13f after).
// Form C light-leak-burn (kept from LightLeakBurn.tsx): 3 screen-blended blobs d 1500/1950/2400 blur 90 along the diagonal (2350,-500)->(-650,1500), sweep bezier(.4,0,.3,1) over 70f,
// intensity ease-in 27f to the peak (the cut) then ease-out 43f, hot core opacity = intensity^2, 8% wash, page contrast -45% / brightness +35% at peak.
// Changed: the occluder is a real (patched) academy screenshot; CameraMotionBlur (not installed) = 4 sub-frame samples over a 300deg shutter (opacity 1/(i+1)); light colours amber -> lime-white.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { Shot, clamp } from './common';

export type SeamSpec = { kind: 'A'; dir: 1 | -1; file: string } | { kind: 'C' } | null;

const xAt = (g: number) => interpolate(g, [-7, 7], [-2200, 2600], { easing: Easing.bezier(0.3, 0, 0.7, 1), ...clamp });
const cxAt = (g: number, dir: 1 | -1) => (dir === 1 ? xAt(g) + 800 : 1920 - (xAt(g) + 800));
const Occ: React.FC<{ file: string; cx: number; skew: number; blur: number; op: number }> = ({ file, cx, skew, blur, op }) => (
  <div style={{ position: 'absolute', left: cx - 800, top: 40, width: 1600, height: 1000, opacity: op, transform: `scale(1.6) skewX(${skew}deg)`, filter: `blur(${blur}px)`, borderRadius: 20, overflow: 'hidden', boxShadow: '0 24px 80px rgba(0,0,0,0.4)' }}>
    <Shot file={file} k={1600 / 1440} />
  </div>
);

/** g = frames from the cut (negative before). */
export const SeamA: React.FC<{ g: number; dir: 1 | -1; file: string }> = ({ g, dir, file }) => {
  if (g <= -7 || g >= 7) return null;
  const v = (xAt(g + 0.5) - xAt(g - 0.5)) * dir;
  return (
    <AbsoluteFill style={{ zIndex: 40, pointerEvents: 'none' }}>
      {[4, 3, 2, 1].map((i) => <Occ key={i} file={file} cx={cxAt(g - i * 0.55, dir)} skew={0} blur={14} op={[0, 0.35, 0.22, 0.13, 0.07][i]} />)}
      {[0, 1, 2, 3].map((s) => <Occ key={s} file={file} cx={cxAt(g - s * 0.28, dir)} skew={-v * 0.018} blur={8} op={1 / (s + 1)} />)}
    </AbsoluteFill>
  );
};

/** wind-shove of the page layer (px). */
export const shoveA = (g: number, dir: 1 | -1) => (g < 0
  ? interpolate(g, [-7, 0], [0, -40 * dir], { easing: Easing.in(Easing.quad), ...clamp })
  : interpolate(g, [0, 13], [40 * dir, 0], { easing: Easing.out(Easing.cubic), ...clamp }));

const intensity = (g: number) => (g <= 0
  ? interpolate(g, [-27, 0], [0, 1], { easing: Easing.in(Easing.quad), ...clamp })
  : interpolate(g, [0, 43], [1, 0], { easing: Easing.out(Easing.cubic), ...clamp }));
export const leakFilter = (g: number) => { const I = intensity(g); return `contrast(${1 - I * 0.45}) brightness(${1 + I * 0.35})`; };

/** g = frames from the peak (-27 .. 43). */
export const SeamC: React.FC<{ g: number }> = ({ g }) => {
  const I = intensity(g);
  const sweep = interpolate(g, [-27, 43], [0, 1], { easing: Easing.bezier(0.4, 0, 0.3, 1), ...clamp });
  const cx = interpolate(sweep, [0, 1], [2350, -650]);
  const cy = interpolate(sweep, [0, 1], [-500, 1500]);
  const blobs = [0, 1, 2].map((i) => {
    const j1 = (Math.sin(i * 127.3) * 43758) % 1, j2 = (Math.sin(i * 311.7) * 27183) % 1;
    return { dx: i * 260 - 260 + j1 * 90, dy: i * 200 - 200 + j2 * 70, d: 1500 + i * 450, color: ['#f2ffa0', '#d9ff00', '#a7cc00'][i], alpha: [0.95, 0.8, 0.55][i] };
  });
  if (I <= 0.001) return null;
  return (
    <AbsoluteFill style={{ zIndex: 45, pointerEvents: 'none', overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: '#d9ff00', opacity: I * 0.08, mixBlendMode: 'screen' }} />
      {blobs.map((b, i) => (
        <div key={i} style={{ position: 'absolute', left: cx + b.dx - b.d / 2, top: cy + b.dy - b.d / 2, width: b.d, height: b.d, borderRadius: '50%', background: `radial-gradient(circle, ${b.color} 0%, ${b.color}cc 30%, transparent 68%)`, filter: 'blur(90px)', mixBlendMode: 'screen', opacity: b.alpha * I }} />
      ))}
      <div style={{ position: 'absolute', left: cx - 550, top: cy - 550, width: 1100, height: 1100, borderRadius: '50%', background: 'radial-gradient(circle, #fbffe0 0%, #e9ff6aaa 45%, transparent 70%)', filter: 'blur(80px)', mixBlendMode: 'screen', opacity: I * I }} />
    </AbsoluteFill>
  );
};
