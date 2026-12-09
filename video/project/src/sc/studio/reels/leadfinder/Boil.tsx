// line-boil (reused, new form "detail lamp"). Demo kept: feTurbulence fractalNoise 0.015 / 2 octaves, feDisplacementMap scale 8, seed = floor(f/3),
// filter + defs mounted ONLY in the boil window (still before, still >= 18 f after), only ONE group boils. Host here is NOT a full-page frame:
// a giant outline step numeral + outline step label + the loupe frame around a zoomed real crop (the screenshot itself never boils).
import React, { useId } from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, STU, Stage, stepFile } from './common';

export type Loupe = { w: number; h: number; cx: number; cy: number; z0: number; z1: number; left?: boolean };
const SW = { numeral: 4, label: 2.5 };

export const BoilChapter: React.FC<{ D: number; step: number; loupe: Loupe }> = ({ D, step, loupe }) => {
  const f = useCurrentFrame();
  const uid = `boil-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const st = STU.steps[step - 1];
  const on = 30, off = D - 18;
  const boiling = f >= on && f < off;
  const inK = interpolate(f, [0, 14], [0, 1], { extrapolateRight: 'clamp' });
  const e = 1 - Math.pow(1 - inK, 3);
  const k = interpolate(f, [0, D - 1], [0, 1]);
  const z = loupe.z0 + (loupe.z1 - loupe.z0) * k;
  const filt = boiling ? `url(#${uid})` : undefined;
  const cardL = loupe.left ? 100 : 1920 - 100 - loupe.w;
  const textL = loupe.left ? 1920 - 100 - 640 : 100;
  const cardT = (1080 - loupe.h) / 2;
  // crop region (css px) is centred on (cx,cy); layout-level zoom z
  const rw = loupe.w / z, rh = loupe.h / z;
  const clampX = Math.min(1440 - rw, Math.max(0, loupe.cx - rw / 2));
  const clampY = Math.min(900 - rh, Math.max(0, loupe.cy - rh / 2));
  return (
    <Stage>
      {boiling && (
        <svg width={0} height={0} style={{ position: 'absolute' }}>
          <defs>
            <filter id={uid} x="-15%" y="-15%" width="130%" height="130%">
              <feTurbulence type="fractalNoise" baseFrequency={0.015} numOctaves={2} seed={Math.floor(f / 3)} result="n" />
              <feDisplacementMap in="SourceGraphic" in2="n" scale={8} xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </defs>
        </svg>
      )}
      <div style={{ position: 'absolute', left: textL, top: 120, width: 640, opacity: e, transform: `translateY(${(1 - e) * 24}px)`, filter: filt }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 420, lineHeight: 0.9, color: 'transparent', WebkitTextStroke: `${SW.numeral}px ${BRAND.lime}`, textShadow: `0 0 30px ${BRAND.lime}44` }}>{step}</div>
        <div style={{ marginTop: 40, fontFamily: BRAND.font, fontWeight: 900, fontSize: 70, lineHeight: 1.08, color: 'transparent', WebkitTextStroke: `${SW.label}px #fff`, letterSpacing: -1 }}>{st.label}</div>
      </div>
      <div style={{ position: 'absolute', left: cardL, top: cardT, width: loupe.w, height: loupe.h, borderRadius: 26, overflow: 'hidden', background: '#0b0b0b', opacity: e, transform: `translateY(${(1 - e) * 30}px)` }}>
        <Crop file={stepFile(step)} x={clampX} y={clampY} w={rw} h={rh} s={z} />
      </div>
      <div style={{ position: 'absolute', left: cardL - 16, top: cardT - 16, width: loupe.w + 32, height: loupe.h + 32, borderRadius: 38, border: `4px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}66`, boxSizing: 'border-box', opacity: e, filter: filt }} />
    </Stage>
  );
};
