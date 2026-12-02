// spotlight-sweep-moves (effects), result chapter. Form A (glow-wake-sleep-panel, 133f) then form C (corner-spotlight-reveal, 100f).
// A kept: panel tilt rotateY -13 / rotateX 9 / rotateZ -17 (perspective 1700, origin 46% 40%), spotlight head sx linear 4..120 over -260..W+260,
// env [0,16,100,130], 3-layer purple... here lime-white EdgeStreak (blur26 / blur9 / core / pink offset) riding the top edge, right-edge vertical
// streak, logo ring glow, head flare, ghost back panel, blue tail glow, slow drift -150..150 / -36..36.
// C kept: radius STRICT linear 160 -> 1300 over 100f, centre 140,90 -> 420,260 over 96f, feather .85r, drift scale 1.75 -> 1.47 + rotate -1.2 -> 0
// with origin 18% 12%, white-hot halo opacity [0,10,60,90].
// Changed: panel = real result screenshot + the 5 s result clip as a lime-framed card over it; accent purple -> lime-leaning; no easing anywhere.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, ResultClip } from '../../StudioFilm';
import { ResultPill, ST } from './common';

const W = 1250, H = 781, R = 26;
const LIME = '217,255,0';

const Panel: React.FC<{ clip?: string }> = ({ clip }) => (
  <div style={{ width: W, height: H, position: 'relative', borderRadius: R, overflow: 'hidden', background: '#05070b', boxShadow: `0 0 0 2px rgba(${LIME},0.35)` }}>
    <GuideImg studio={ST} file="result-actions" style={{ width: W, height: H }} />
    {clip ? <div style={{ position: 'absolute', left: 690, top: 420, width: 520, height: 293, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 3px ${BRAND.lime}, 0 18px 50px rgba(0,0,0,.7)` }}><ResultClip name={clip} style={{ width: 520, height: 293 }} /></div> : null}
  </div>
);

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

export const SpotA: React.FC<{ clip: string }> = ({ clip }) => {
  const frame = useCurrentFrame();
  const sx = interpolate(frame, [4, 120], [-260, W + 260], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sy = 150;
  const env = interpolate(frame, [0, 16, 100, 130], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const rightNear = Math.max(0, Math.min(1, (sx - (W - 420)) / 420));
  const tailBlue = interpolate(frame, [100, 116, 132], [0, 0.8, 0.25], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const logoGlow = Math.exp(-((sx - 60) ** 2) / (2 * 230 ** 2)) * env;
  const drift = interpolate(frame, [0, 132], [-150, 150]);
  const driftY = interpolate(frame, [0, 132], [-36, 36]);
  return (
    <AbsoluteFill style={{ background: '#030507', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: 1700, perspectiveOrigin: '46% 40%' }}>
        <div style={{ position: 'absolute', left: 400, top: 150, transform: `translate(${drift}px, ${driftY}px) scale(1.05) rotateY(-13deg) rotateX(9deg) rotateZ(-17deg)`, transformStyle: 'preserve-3d' }}>
          <div style={{ position: 'absolute', left: sx - 520, top: -300, width: 1040, height: 700, background: `radial-gradient(ellipse at 50% 55%, rgba(${LIME},0.30), rgba(${LIME},0) 65%)`, filter: 'blur(34px)', opacity: env }} />
          <div style={{ position: 'absolute', left: -46, top: 34 }}>
            <div style={{ position: 'relative', filter: 'brightness(0.92)' }}>
              <Panel />
              <div style={{ position: 'absolute', inset: 0, borderRadius: R, background: `radial-gradient(circle 680px at ${sx - 46}px ${sy + 34}px, rgba(4,6,8,${1 - 0.45 * env}) 0%, rgba(4,6,8,${1 - 0.14 * env}) 55%, rgba(4,6,8,0.99) 88%)` }} />
            </div>
          </div>
          <div style={{ position: 'relative' }}>
            <Panel clip={clip} />
            <div style={{ position: 'absolute', inset: 0, borderRadius: R, background: `radial-gradient(circle 640px at ${sx}px ${sy}px, rgba(4,6,8,${0.12 * (1 - env)}) 0%, rgba(4,6,8,${1 - 0.72 * env}) 58%, rgba(4,6,8,0.985) 92%)` }} />
            <div style={{ position: 'absolute', inset: 0, borderRadius: R, background: 'linear-gradient(260deg, rgba(120,220,235,0.30) 0%, rgba(120,220,235,0) 16%)', opacity: tailBlue }} />
          </div>
          <EdgeStreak cx={sx} y={-2} len={980} opacity={env} />
          <EdgeStreak cx={260} y={W + 2} len={620} opacity={Math.max(rightNear * env, tailBlue * 0.9)} vertical />
          <div style={{ position: 'absolute', left: 8, top: 4, width: 70, height: 66, borderRadius: 33, boxShadow: `0 0 26px 8px rgba(${LIME},0.7), 0 0 60px 22px rgba(${LIME},0.35)`, opacity: logoGlow }} />
          <div style={{ position: 'absolute', left: sx - 190, top: -84, width: 380, height: 170, background: 'radial-gradient(ellipse, rgba(246,255,210,0.95), rgba(217,255,0,0.35) 45%, rgba(0,0,0,0) 72%)', filter: 'blur(12px)', opacity: env * 0.95 }} />
        </div>
      </div>
      <ResultPill />
    </AbsoluteFill>
  );
};

export const SpotC: React.FC<{ clip: string }> = ({ clip }) => {
  const frame = useCurrentFrame();
  const r = interpolate(frame, [0, 100], [160, 1300], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const cx = interpolate(frame, [0, 96], [140, 420], { extrapolateRight: 'clamp' });
  const cy = interpolate(frame, [0, 96], [90, 260], { extrapolateRight: 'clamp' });
  const feather = r * 0.85;
  const drift = interpolate(frame, [0, 100], [0, 1]);
  const scale = 1.75 - 0.28 * drift, tx = -40 + 70 * drift, ty = -30 + 50 * drift;
  const mask = `radial-gradient(circle ${r + feather}px at ${cx}px ${cy}px, rgba(255,255,255,1) ${Math.max(0, ((r - feather * 0.25) / (r + feather)) * 100)}%, rgba(255,255,255,0) 100%)`;
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ WebkitMaskImage: mask, maskImage: mask, transform: `scale(${scale}) translate(${tx}px, ${ty}px) rotate(${-1.2 + 1.2 * drift}deg)`, transformOrigin: '18% 12%' }}>
        <AbsoluteFill style={{ background: BRAND.bg }}>
          <GuideImg studio={ST} file="result-actions" style={{ position: 'absolute', left: 210, top: 71.25, width: 1500, height: 937.5, borderRadius: 18 }} />
          <div style={{ position: 'absolute', left: 360, top: 175, width: 800, height: 450, borderRadius: 22, overflow: 'hidden', boxShadow: `0 0 0 4px ${BRAND.lime}, 0 24px 70px rgba(0,0,0,.7)` }}><ResultClip name={clip} style={{ width: 800, height: 450 }} /></div>
        </AbsoluteFill>
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: cx - r * 0.7, top: cy - r * 0.7, width: r * 1.4, height: r * 1.4, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(255,255,255,0.85), rgba(255,255,255,0.25) 45%, transparent 75%)', filter: 'blur(26px)', opacity: interpolate(frame, [0, 10, 60, 90], [0, 0.9, 0.55, 0], { extrapolateRight: 'clamp' }), pointerEvents: 'none' }} />
      <ResultPill right />
    </AbsoluteFill>
  );
};
