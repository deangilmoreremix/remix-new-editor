// magician-card-flourish (opening), ported from demos/opening/magician-card-flourish (v9.6).
// Kept (tuned): 9f star flash (X needles -38/52 deg, 840/420, 3 layers per axis, blue #3f9bff->#2277f2, 26px core + 140px halo + 10 spikes), rotates 90deg inOut-quad, ends f12;
// take-off f9, 50f flight, hard freeze f59 with zero rebound, perspective z 14000->0 (F 900), slow-in 14% -> kick -> cubic ease-out arc, 13 turns round the card diagonal
// (first 40% near-constant, last 60% decays ^2.4), sheen sweep 8f after landing (26f, overlay + screen), flash layer separate from the blurred card.
// Changed: the card is a REAL feed card cropped from the overview screenshot (portrait poster like the demo's 380x540, not a wide screenshot), landing at 1.8x (texture-sharp, 77% of frame
// height instead of 94%), landing point shifted right so the studio name can land beside it; motion blur = 5 sub-frame samples (package not installed).
import React, { useId } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, NAME } from './common';

const CW = 388, CH = 398;
const AX = CW / Math.hypot(CW, CH), AY = CH / Math.hypot(CW, CH);
const TAKEOFF = 9, FLASH_END = 12, FLIGHT = 50, LAND = TAKEOFF + FLIGHT, SHEEN = LAND + 8, SHEEN_DUR = 26, TURNS = 13, FS = 1.8;
const LX = 1260; // landing centre x

const CardFace: React.FC = () => (
  <div style={{ width: CW, height: CH, borderRadius: 18, overflow: 'hidden', border: `2px solid ${BRAND.lime}`, boxSizing: 'border-box', background: '#05070b' }}>
    <div style={{ marginLeft: -2, marginTop: -2 }}><Crop file="overview" x={950} y={436} w={CW} h={CH} k={1} /></div>
  </div>
);
const CardBack: React.FC = () => (
  <div style={{ position: 'absolute', inset: 0, borderRadius: 18, background: '#0b0e14', border: `2px solid ${BRAND.lime}`, boxSizing: 'border-box', overflow: 'hidden' }}>
    <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(45deg, rgba(217,255,0,0.10) 0 14px, transparent 14px 28px)' }} />
    <div style={{ position: 'absolute', inset: 34, borderRadius: 12, border: '2px solid rgba(217,255,0,0.4)', display: 'grid', placeItems: 'center' }}>
      <div style={{ width: 72, height: 72, borderRadius: 36, border: `3px solid ${BRAND.lime}` }} />
    </div>
  </div>
);

const SpawnFlash: React.FC<{ f: number }> = ({ f }) => {
  const SPIKE = `mcf-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (f > FLASH_END) return null;
  const grow = interpolate(f, [0, 2.5], [0.2, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const shrink = interpolate(f, [6, TAKEOFF, FLASH_END], [1, 0.3, 0.05], { ...{ extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const, easing: Easing.in(Easing.quad) });
  const s = grow * shrink;
  const flicker = 0.94 + 0.06 * (0.5 + 0.5 * Math.sin(f * 1.9) * Math.sin(f * 0.83 + 1.7));
  const opacity = interpolate(f, [0, 2, 6, FLASH_END], [0, 1, 1, 0], { extrapolateRight: 'clamp' }) * flicker;
  const rot = interpolate(f, [0, FLASH_END], [0, 90], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad) });
  const needle = (deg: number, len: number, w0: number) => (
    <g key={`${deg}-${len}`} transform={`rotate(${deg})`}>
      <path d={`M 0 ${-w0 / 2} L ${len} 0 L 0 ${w0 / 2} Z`} fill={`url(#${SPIKE})`} />
      <path d={`M 0 ${-w0 / 2} L ${len} 0 L 0 ${w0 / 2} Z`} fill={`url(#${SPIKE})`} transform="scale(-1,1)" />
    </g>
  );
  return (
    <div style={{ position: 'absolute', left: 960, top: 540, width: 0, height: 0, transform: `scale(${s})`, opacity, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: -13, top: -13, width: 26, height: 26, borderRadius: 13, background: 'radial-gradient(circle, #ffffff 0%, rgba(225,245,255,0.95) 45%, rgba(140,215,255,0) 80%)', filter: 'blur(0.6px)' }} />
      <div style={{ position: 'absolute', left: -70, top: -70, width: 140, height: 140, borderRadius: 70, background: 'radial-gradient(circle, rgba(90,175,255,0.75) 0%, rgba(50,130,245,0.35) 45%, rgba(40,110,235,0) 75%)', filter: 'blur(4px)' }} />
      <svg width={260} height={260} viewBox="-130 -130 260 260" style={{ position: 'absolute', left: -130, top: -130, transform: `rotate(${-rot * 0.6}deg)` }}>
        {[15, 52, 88, 123, 160, 197, 231, 268, 305, 341].map((deg, i) => (
          <g key={deg} transform={`rotate(${deg})`} opacity={0.75}><path d={`M 8 -1.1 L ${46 + ((i * 37) % 3) * 16} 0 L 8 1.1 Z`} fill="rgba(150,210,255,0.85)" filter="blur(0.8px)" /></g>
        ))}
      </svg>
      <svg width={3200} height={3200} viewBox="-1600 -1600 3200 3200" style={{ position: 'absolute', left: -1600, top: -1600, transform: `rotate(${rot}deg)` }}>
        <defs>
          <linearGradient id={SPIKE} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#eaf6ff" stopOpacity="1" /><stop offset="0.05" stopColor="#8cc8ff" stopOpacity="0.95" />
            <stop offset="0.3" stopColor="#3f9bff" stopOpacity="0.88" /><stop offset="0.62" stopColor="#2277f2" stopOpacity="0.6" />
            <stop offset="0.88" stopColor="#1b64e0" stopOpacity="0.25" /><stop offset="1" stopColor="#1a5fd8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g filter="blur(7px)" opacity={0.75}>{needle(-38, 826, 26)}</g>
        <g filter="blur(1.8px)">{needle(-38, 840, 8)}</g>{needle(-38, 819, 3)}
        <g filter="blur(5px)" opacity={0.75}>{needle(52, 413, 20)}</g>
        <g filter="blur(1.5px)">{needle(52, 420, 6.5)}</g>{needle(52, 410, 2.6)}
      </svg>
    </div>
  );
};

const CardAt: React.FC<{ f: number; opacity?: number }> = ({ f, opacity = 1 }) => {
  const tEff = Math.min(1, Math.max(0, (f - TAKEOFF) / FLIGHT));
  const spinP = tEff < 0.4 ? tEff * 1.55 : 0.62 + 0.38 * (1 - Math.pow(1 - (tEff - 0.4) / 0.6, 2.4));
  const theta = TURNS * 360 * Math.min(1, spinP);
  const tp = tEff < 0.14 ? 0.06 * (tEff / 0.14) ** 2 : 0.06 + 0.94 * (1 - Math.pow(1 - (tEff - 0.14) / 0.86, 3));
  const arc = Math.sin(tp * Math.PI);
  const cx = 960 + (LX - 960) * tp + arc * 300;
  const cy = 540 - arc * 250;
  const z = interpolate(tp, [0, 1], [14000, 0]);
  const scale = FS * (900 / (900 + z));
  const back = Math.cos((theta * Math.PI) / 180) < 0;
  const sp = interpolate(f, [SHEEN, SHEEN + SHEEN_DUR], [0, 1], { ...clamp0, easing: Easing.inOut(Easing.cubic) });
  const sv = f >= SHEEN && f <= SHEEN + SHEEN_DUR;
  const lift = sv ? 0.07 * Math.sin(sp * Math.PI) : 0;
  if (f < TAKEOFF) return null;
  return (
    <div style={{ position: 'absolute', left: cx - CW / 2, top: cy - CH / 2, width: CW, height: CH, transform: `scale(${scale})`, opacity }}>
      <div style={{ width: '100%', height: '100%', transform: `perspective(1300px) rotate3d(${AX}, ${AY}, 0, ${theta}deg)`, position: 'relative', borderRadius: 18, filter: lift > 0 ? `brightness(${1 + lift})` : undefined, boxShadow: `0 0 40px ${BRAND.lime}33` }}>
        <CardFace />
        <div style={{ opacity: back ? 1 : 0, position: 'absolute', inset: 0 }}><CardBack /></div>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 18, pointerEvents: 'none', mixBlendMode: 'screen', background: `linear-gradient(${115 + Math.sin((theta * Math.PI) / 180) * 30}deg, rgba(255,255,255,0) 30%, rgba(255,255,255,${0.1 + 0.12 * Math.abs(Math.sin((theta * Math.PI) / 180))}) 50%, rgba(255,255,255,0) 70%)` }} />
        {sv && (
          <div style={{ position: 'absolute', inset: 0, borderRadius: 18, overflow: 'hidden', pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', top: '-45%', bottom: '-45%', left: `${-70 + sp * 215}%`, width: '42%', background: 'linear-gradient(100deg, rgba(200,200,205,0) 0%, rgba(225,225,230,0.5) 34%, rgba(255,255,255,0.9) 50%, rgba(225,225,230,0.5) 66%, rgba(200,200,205,0) 100%)', transform: 'rotate(16deg)', mixBlendMode: 'overlay' }} />
            <div style={{ position: 'absolute', top: '-45%', bottom: '-45%', left: `${-70 + sp * 215}%`, width: '26%', background: 'linear-gradient(100deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.45) 45%, rgba(255,255,255,0.8) 50%, rgba(255,255,255,0.45) 55%, rgba(255,255,255,0) 100%)', transform: 'rotate(16deg)', mixBlendMode: 'screen' }} />
          </div>
        )}
      </div>
    </div>
  );
};
const clamp0 = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Whole opening at (possibly frozen) frame f. */
export const OpenScene: React.FC<{ f: number }> = ({ f }) => {
  const inFlight = f >= TAKEOFF && f < LAND;
  const nameT = interpolate(f, [LAND + 38, LAND + 56], [0, 1], { ...clamp0, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      {inFlight ? [0, 1, 2, 3, 4].map((i) => <CardAt key={i} f={f - i * 0.4} opacity={1 / (i + 1)} />) : <CardAt f={f} />}
      <div style={{ position: 'absolute', left: 110, top: 400, opacity: nameT, transform: `translateY(${(1 - nameT) * 30}px)`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 92, lineHeight: 0.98, color: '#fff', letterSpacing: -2 }}>
        {NAME.split(' ').slice(0, 2).join(' ')}<br /><span style={{ color: BRAND.lime }}>{NAME.split(' ')[2]}</span>
        <div style={{ marginTop: 22, height: 8, width: 150 * nameT, borderRadius: 4, background: BRAND.lime, boxShadow: `0 0 24px ${BRAND.lime}` }} />
      </div>
      <AbsoluteFill style={{ pointerEvents: 'none' }}><SpawnFlash f={f} /></AbsoluteFill>
    </AbsoluteFill>
  );
};
export const Open: React.FC = () => <OpenScene f={useCurrentFrame()} />;
export const OPEN_FROZEN = 200;
