// magician-card-flourish (opening) ported from demos/opening/magician-card-flourish (v9.6). Kept (all tuned): 9f star flash (X-shaped needle beams -38deg/52deg, long 840 / short 420,
// three layers per axis (blur glow + bright beam + over-exposed core), saturated blue #3f9bff->#2277f2, 26px core + 140px blue halo + 10 short spikes counter-rotating,
// rotates 90deg inOut-quad, grow 2.5f / flicker / collapse, ends f12), take-off f9, 50f flight, hard freeze at f59 (zero rebound), perspective z 14000->0 with F=900,
// slow-in 14% -> kick -> cubic ease-out arc (sin arch +360/-250), 13 full turns around the card diagonal (first 40% near-constant, last 60% decays ^2.4 so it lands face-on),
// sheen sweep 8f after landing (26f, overlay + screen bands, brightness lift .07), flash layer kept separate from the blurred card layer.
// Changed: grey poster card -> the REAL overview screenshot (1440x900) as the card face (hero count line patched out), back = brand dark with lime ring. The card is 4x wider than the
// demo's, so the in-card perspective is 4600 (demo 1300 on a 380px card). landing scale 1.128 => card height 1015px = 94% of frame as tuned.
// @remotion/motion-blur is not installed here, so CameraMotionBlur (shutter 150 deg, 7 samples) is reproduced as 5 sub-frame samples averaged (opacity 1/(i+1)) during the flight.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Shot } from './common';

const CARD_W = 1440, CARD_H = 900;
const AX = CARD_W / Math.hypot(CARD_W, CARD_H), AY = CARD_H / Math.hypot(CARD_W, CARD_H);
const TAKEOFF = 9, FLASH_END = 12, FLIGHT = 50, LAND = TAKEOFF + FLIGHT, SHEEN_START = LAND + 8, SHEEN_DUR = 26, TURNS = 13;
const FINAL_SCALE = 1.128;
const R = 28;

const CardBack: React.FC = () => (
  <div style={{ position: 'absolute', inset: 0, borderRadius: R, background: '#0b0f16', border: '4px solid #2b3340', boxSizing: 'border-box', overflow: 'hidden' }}>
    <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(45deg, rgba(217,255,0,0.06) 0 40px, transparent 40px 80px)' }} />
    <div style={{ position: 'absolute', inset: 120, borderRadius: 40, border: '4px solid rgba(217,255,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 260, height: 260, borderRadius: 130, border: `12px solid ${BRAND.lime}`, opacity: 0.8 }} />
    </div>
  </div>
);

const SpawnFlash: React.FC<{ f: number }> = ({ f }) => {
  const SPIKE_ID = `mcf-needle-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (f > FLASH_END) return null;
  const grow = interpolate(f, [0, 2.5], [0.2, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const shrink = interpolate(f, [6, TAKEOFF, FLASH_END], [1, 0.3, 0.05], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad) });
  const s = grow * shrink;
  const flicker = 0.94 + 0.06 * (0.5 + 0.5 * Math.sin(f * 1.9) * Math.sin(f * 0.83 + 1.7));
  const opacity = interpolate(f, [0, 2, 6, FLASH_END], [0, 1, 1, 0], { extrapolateRight: 'clamp' }) * flicker;
  const rot = interpolate(f, [0, FLASH_END], [0, 90], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad) });
  const needle = (deg: number, len: number, w0: number, op: number) => (
    <g key={`${deg}-${len}`} transform={`rotate(${deg})`} opacity={op}>
      <path d={`M 0 ${-w0 / 2} L ${len} 0 L 0 ${w0 / 2} Z`} fill={`url(#${SPIKE_ID})`} />
      <path d={`M 0 ${-w0 / 2} L ${len} 0 L 0 ${w0 / 2} Z`} fill={`url(#${SPIKE_ID})`} transform="scale(-1,1)" />
    </g>
  );
  return (
    <div style={{ position: 'absolute', left: 960, top: 540, width: 0, height: 0, transform: `scale(${s})`, opacity, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: -13, top: -13, width: 26, height: 26, borderRadius: 13, background: 'radial-gradient(circle, #ffffff 0%, rgba(225,245,255,0.95) 45%, rgba(140,215,255,0) 80%)', filter: 'blur(0.6px)' }} />
      <div style={{ position: 'absolute', left: -70, top: -70, width: 140, height: 140, borderRadius: 70, background: 'radial-gradient(circle, rgba(90,175,255,0.75) 0%, rgba(50,130,245,0.35) 45%, rgba(40,110,235,0) 75%)', filter: 'blur(4px)' }} />
      <svg width={260} height={260} viewBox="-130 -130 260 260" style={{ position: 'absolute', left: -130, top: -130, transform: `rotate(${-rot * 0.6}deg)` }}>
        {[15, 52, 88, 123, 160, 197, 231, 268, 305, 341].map((deg) => {
          const i = [15, 52, 88, 123, 160, 197, 231, 268, 305, 341].indexOf(deg);
          const ln = 46 + ((i * 37) % 3) * 16;
          return (<g key={deg} transform={`rotate(${deg})`} opacity={0.75}><path d={`M 8 -1.1 L ${ln} 0 L 8 1.1 Z`} fill="rgba(150,210,255,0.85)" filter="blur(0.8px)" /></g>);
        })}
      </svg>
      <svg width={3200} height={3200} viewBox="-1600 -1600 3200 3200" style={{ position: 'absolute', left: -1600, top: -1600, transform: `rotate(${rot}deg)` }}>
        <defs>
          <linearGradient id={SPIKE_ID} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#eaf6ff" stopOpacity="1" />
            <stop offset="0.05" stopColor="#8cc8ff" stopOpacity="0.95" />
            <stop offset="0.3" stopColor="#3f9bff" stopOpacity="0.88" />
            <stop offset="0.62" stopColor="#2277f2" stopOpacity="0.6" />
            <stop offset="0.88" stopColor="#1b64e0" stopOpacity="0.25" />
            <stop offset="1" stopColor="#1a5fd8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g filter="blur(7px)" opacity={0.75}>{needle(-38, 826, 26, 1)}</g>
        <g filter="blur(1.8px)">{needle(-38, 840, 8, 1)}</g>
        {needle(-38, 819, 3, 1)}
        <g filter="blur(5px)" opacity={0.75}>{needle(52, 413, 20, 1)}</g>
        <g filter="blur(1.5px)">{needle(52, 420, 6.5, 1)}</g>
        {needle(52, 410, 2.6, 1)}
      </svg>
    </div>
  );
};

const Card: React.FC<{ f: number }> = ({ f }) => {
  const tEff = Math.min(1, Math.max(0, (f - TAKEOFF) / FLIGHT));
  const airborne = f >= TAKEOFF;
  const spinP = tEff < 0.4 ? tEff * 1.55 : 0.62 + 0.38 * (1 - Math.pow(1 - (tEff - 0.4) / 0.6, 2.4));
  const theta = TURNS * 360 * Math.min(1, spinP);
  const tp = tEff < 0.14 ? 0.06 * (tEff / 0.14) * (tEff / 0.14) : 0.06 + 0.94 * (1 - Math.pow(1 - (tEff - 0.14) / 0.86, 3));
  const arc = Math.sin(tp * Math.PI);
  const cx = 960 + arc * 360, cy = 540 - arc * 250;
  const FOCAL = 900;
  const z = interpolate(tp, [0, 1], [14000, 0]);
  const scale = FINAL_SCALE * (FOCAL / (FOCAL + z));
  const facingBack = Math.cos((theta * Math.PI) / 180) < 0;
  const sheenP = interpolate(f, [SHEEN_START, SHEEN_START + SHEEN_DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const sheenVisible = f >= SHEEN_START && f <= SHEEN_START + SHEEN_DUR;
  const sheenLift = sheenVisible ? 0.07 * Math.sin(sheenP * Math.PI) : 0;
  const rad = (theta * Math.PI) / 180;
  return (
    <div style={{ position: 'absolute', left: cx - CARD_W / 2, top: cy - CARD_H / 2, width: CARD_W, height: CARD_H, transform: `scale(${scale})`, transformOrigin: '50% 50%', opacity: airborne ? 1 : 0 }}>
      <div style={{ width: '100%', height: '100%', transform: `perspective(4600px) rotate3d(${AX}, ${AY}, 0, ${theta}deg)`, transformOrigin: '50% 50%', position: 'relative', borderRadius: R, filter: sheenLift > 0 ? `brightness(${1 + sheenLift})` : undefined }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: R, overflow: 'hidden', border: '3px solid #20262f', boxSizing: 'border-box' }}><Shot file="overview" k={1} /></div>
        <div style={{ opacity: facingBack ? 1 : 0, position: 'absolute', inset: 0 }}><CardBack /></div>
        <div style={{ position: 'absolute', inset: 0, borderRadius: R, pointerEvents: 'none', background: `linear-gradient(${115 + Math.sin(rad) * 30}deg, rgba(255,255,255,0) 30%, rgba(255,255,255,${0.14 + 0.14 * Math.abs(Math.sin(rad))}) 50%, rgba(255,255,255,0) 70%)`, mixBlendMode: 'screen' }} />
        {sheenVisible && (
          <div style={{ position: 'absolute', inset: 0, borderRadius: R, overflow: 'hidden', pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', top: '-45%', bottom: '-45%', left: `${-70 + sheenP * 215}%`, width: '42%', background: 'linear-gradient(100deg, rgba(200,200,205,0) 0%, rgba(225,225,230,0.5) 34%, rgba(255,255,255,0.9) 50%, rgba(225,225,230,0.5) 66%, rgba(200,200,205,0) 100%)', transform: 'rotate(16deg)', mixBlendMode: 'overlay' }} />
            <div style={{ position: 'absolute', top: '-45%', bottom: '-45%', left: `${-70 + sheenP * 215}%`, width: '26%', background: 'linear-gradient(100deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.45) 45%, rgba(255,255,255,0.8) 50%, rgba(255,255,255,0.45) 55%, rgba(255,255,255,0) 100%)', transform: 'rotate(16deg)', mixBlendMode: 'screen' }} />
          </div>
        )}
      </div>
    </div>
  );
};

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const moving = f > TAKEOFF && f < LAND + 1;
  const N = 5, shutter = 150 / 360;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      {moving
        ? Array.from({ length: N }, (_, i) => (
            <div key={i} style={{ position: 'absolute', inset: 0, opacity: 1 / (i + 1) }}><Card f={f + (i / (N - 1) - 0.5) * shutter} /></div>
          ))
        : <Card f={f} />}
      <SpawnFlash f={f} />
    </AbsoluteFill>
  );
};
