// RESULT: spotlight-sweep-moves. No result clips exist, so both forms play on the final step screenshot (bookmarks) only.
// Form A glow-wake-sleep-panel, MIRRORED (kept from GlowWakeSleepPanel.tsx): 1250-wide panel tilted (perspective 1700, rotateX 9, rotateY/rotateZ mirrored to +13/+17), spotlight head linear
// over f4..120 along the top edge (here right -> left), env [0,16,100,130], 3-layer EdgeStreak (blur26 / blur9 / core / offset layer) hugging the edge, left-edge vertical streak when the head
// nears the end, logo ring glow, head flare, ghost back panel, edge tail glow, slow camera drift (-150..150 mirrored). Zero easing on the sweep.
// Form C corner-spotlight-reveal from the OPPOSITE corner (kept from CornerSpotlightReveal.tsx): radius STRICT linear 160 -> 1300 over 100f, centre travels 96f (mirrored 1780,990 -> 1500,820),
// feather .85r, scale 1.75 -> 1.47 with rotate +1.2 -> 0 about the corner origin, white-hot halo [0,10,60,90].
// Changed: panel = real bookmarks screenshot (patched); lime instead of purple; form C shows a different real crop (bookmarks block + header) placed so the settled frame fills the stage;
// the sweep ends in true black, C starts from black, and C holds still >= 18f after the radius saturates.
import React from 'react';
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, Shot, clamp } from './common';

const W = 1250, H = 781, R = 26, LIME = '217,255,0';
const FILE = 'bookmarks';
const Pill: React.FC = () => {
  const f = useCurrentFrame();
  const o = interpolate(f, [6, 16], [0, 1], clamp);
  return <div style={{ position: 'absolute', left: 56, top: 48, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>;
};

const EdgeStreak: React.FC<{ cx: number; y: number; len: number; opacity: number; vertical?: boolean }> = ({ cx, y, len, opacity, vertical = false }) => {
  const long = { position: 'absolute' as const, left: 0, top: 0, opacity };
  const grad = (c: string) => `linear-gradient(${vertical ? 180 : 90}deg, rgba(0,0,0,0) 0%, ${c} 45%, ${c} 55%, rgba(0,0,0,0) 100%)`;
  if (vertical) {
    return (
      <div style={long}>
        <div style={{ position: 'absolute', left: y - 30, top: cx - len / 2, width: 60, height: len, background: grad(`rgba(${LIME},0.5)`), filter: 'blur(26px)' }} />
        <div style={{ position: 'absolute', left: y - 11, top: cx - len / 2, width: 22, height: len, background: grad('rgba(225,255,90,0.85)'), filter: 'blur(9px)' }} />
        <div style={{ position: 'absolute', left: y - 2.5, top: cx - len * 0.4, width: 5, height: len * 0.8, background: grad('#f6ffd0'), filter: 'blur(1.4px)' }} />
      </div>
    );
  }
  return (
    <div style={long}>
      <div style={{ position: 'absolute', left: cx - len / 2, top: y - 34, width: len, height: 68, background: grad(`rgba(${LIME},0.55)`), filter: 'blur(26px)' }} />
      <div style={{ position: 'absolute', left: cx - len / 2, top: y - 12, width: len, height: 24, background: grad('rgba(225,255,90,0.9)'), filter: 'blur(9px)' }} />
      <div style={{ position: 'absolute', left: cx - len * 0.4, top: y - 3, width: len * 0.8, height: 6, background: grad('#f6ffd0'), filter: 'blur(1.6px)' }} />
      <div style={{ position: 'absolute', left: cx - len * 0.3, top: y - 7, width: len * 0.6, height: 12, background: grad('rgba(120,255,200,0.7)'), filter: 'blur(5px)' }} />
    </div>
  );
};

const Panel: React.FC = () => (
  <div style={{ width: W, height: H, position: 'relative', borderRadius: R, overflow: 'hidden', background: '#05070b', boxShadow: `0 0 0 2px rgba(${LIME},0.35)` }}>
    <Shot file={FILE} k={W / 1440} />
  </div>
);

const SweepA: React.FC = () => {
  const f = useCurrentFrame();
  const sx = interpolate(f, [4, 120], [W + 260, -260], clamp); // mirrored: right -> left
  const sy = 150;
  const env = interpolate(f, [0, 16, 100, 130], [0, 1, 1, 0], clamp);
  const leftNear = Math.max(0, Math.min(1, (420 - sx) / 420));
  const tail = interpolate(f, [100, 116, 132], [0, 0.8, 0.25], clamp);
  const logoGlow = Math.exp(-((sx - 40) ** 2) / (2 * 230 ** 2)) * env;
  const drift = interpolate(f, [0, 132], [150, -150]);
  const driftY = interpolate(f, [0, 132], [-36, 36]);
  return (
    <AbsoluteFill style={{ background: '#030507', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: 1700, perspectiveOrigin: '54% 40%' }}>
        <div style={{ position: 'absolute', left: 270, top: 150, transform: `translate(${drift}px, ${driftY}px) scale(1.05) rotateY(13deg) rotateX(9deg) rotateZ(17deg)`, transformStyle: 'preserve-3d' }}>
          <div style={{ position: 'absolute', left: sx - 520, top: -300, width: 1040, height: 700, background: `radial-gradient(ellipse at 50% 55%, rgba(${LIME},0.30), rgba(${LIME},0) 65%)`, filter: 'blur(34px)', opacity: env }} />
          <div style={{ position: 'absolute', left: 46, top: 34 }}>
            <div style={{ position: 'relative', filter: 'brightness(0.92)' }}>
              <Panel />
              <div style={{ position: 'absolute', inset: 0, borderRadius: R, background: `radial-gradient(circle 680px at ${sx + 46}px ${sy + 34}px, rgba(4,6,8,${1 - 0.45 * env}) 0%, rgba(4,6,8,${1 - 0.14 * env}) 55%, rgba(4,6,8,0.99) 88%)` }} />
            </div>
          </div>
          <div style={{ position: 'relative' }}>
            <Panel />
            <div style={{ position: 'absolute', inset: 0, borderRadius: R, background: `radial-gradient(circle 640px at ${sx}px ${sy}px, rgba(4,6,8,${0.12 * (1 - env)}) 0%, rgba(4,6,8,${1 - 0.72 * env}) 58%, rgba(4,6,8,0.985) 92%)` }} />
            <div style={{ position: 'absolute', inset: 0, borderRadius: R, background: 'linear-gradient(100deg, rgba(120,220,235,0.30) 0%, rgba(120,220,235,0) 16%)', opacity: tail }} />
          </div>
          <EdgeStreak cx={sx} y={-2} len={980} opacity={env} />
          <EdgeStreak cx={260} y={-2} len={620} opacity={Math.max(leftNear * env, tail * 0.9)} vertical />
          <div style={{ position: 'absolute', left: 4, top: -4, width: 62, height: 62, borderRadius: 31, boxShadow: `0 0 26px 8px rgba(${LIME},0.7), 0 0 60px 22px rgba(${LIME},0.35)`, opacity: logoGlow }} />
          <div style={{ position: 'absolute', left: sx - 190, top: -84, width: 380, height: 170, background: 'radial-gradient(ellipse, rgba(246,255,210,0.95), rgba(217,255,0,0.35) 45%, rgba(0,0,0,0) 72%)', filter: 'blur(12px)', opacity: env * 0.95 }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const CW = 1306, CH = 653; // content so that scale 1.47 gives the full 1920 width
const SweepC: React.FC = () => {
  const f = useCurrentFrame();
  const r = interpolate(f, [0, 100], [160, 1300], clamp);
  const cx = interpolate(f, [0, 96], [1780, 1500], clamp);
  const cy = interpolate(f, [0, 96], [990, 820], clamp);
  const feather = r * 0.85;
  const d = interpolate(f, [0, 100], [0, 1], clamp);
  const scale = 1.75 - 0.28 * d, tx = 40 - 60 * d, ty = 30 + 10 * d;
  const mask = `radial-gradient(circle ${r + feather}px at ${cx}px ${cy}px, rgba(255,255,255,1) ${Math.max(0, ((r - feather * 0.25) / (r + feather)) * 100)}%, rgba(255,255,255,0) 100%)`;
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ WebkitMaskImage: mask, maskImage: mask, transform: `scale(${scale}) translate(${tx}px, ${ty}px) rotate(${1.2 - 1.2 * d}deg)`, transformOrigin: '82% 88%' }}>
        <AbsoluteFill style={{ background: BRAND.bg }}>
          <div style={{ position: 'absolute', left: 524, top: 317, boxShadow: `0 0 0 3px rgba(${LIME},0.4)`, borderRadius: 18 }}><Crop file={FILE} r={{ x: 120, y: 100, w: 1200, h: 600 }} k={CW / 1200} radius={18} /></div>
        </AbsoluteFill>
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: cx - r * 0.7, top: cy - r * 0.7, width: r * 1.4, height: r * 1.4, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(255,255,255,0.85), rgba(255,255,255,0.25) 45%, transparent 75%)', filter: 'blur(26px)', opacity: interpolate(f, [0, 10, 60, 90], [0, 0.9, 0.55, 0], clamp), pointerEvents: 'none' }} />
    </AbsoluteFill>
  );
};

export const Result: React.FC = () => (
  <AbsoluteFill style={{ background: '#030507' }}>
    <Sequence durationInFrames={133}><SweepA /></Sequence>
    <Sequence from={133}><SweepC /></Sequence>
    <Pill />
  </AbsoluteFill>
);
