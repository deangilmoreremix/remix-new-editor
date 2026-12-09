// research-card-stack-scroll. Kept (all tuned, logical canvas 420x250 -> x4.32): PER=12f per card, entry 6f outCubic starting at e=-6 (translateY -40->0, scale .94->1),
// 1.6f y-squash x0.97, drift 30 logical px/beat down + XOFF 9 sideways, depth = min(1, drift/90) -> blur 0..4 + brightness 1..0.75, recycle window drift>96 fades over 48,
// card 296x96 r11, one focus card, background grid moving at the same 30px/beat (mod 24), shadow, 1px border.
// Changed: surface is dark (#05070b) with a faint lime grid; every card is a REAL 3.08:1 crop of the step screenshot (the last, hero card holds the lime-highlighted control);
// the stack freezes at the hero's landing (demo is not still at the end) and the hero pushes in 8% (layout size, sharp); left bar = lime on every 4th card;
// mirror flips the drift axis.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Crop, Pill, ease } from './common';

const S = 4.32, PER = 12, GAP = 30, XOFF = 9, CW = 296 * S, CH = 96 * S, CRW = 720, CRH = (720 * 96) / 296;
export type Pt = [number, number];

export const Stack: React.FC<{ n: number; file: string; crops: Pt[]; mirror?: boolean }> = ({ n, file, crops, mirror }) => {
  const f = useCurrentFrame();
  const N = crops.length, fland = (N - 1) * PER;
  const ff = Math.min(f, fland + 4);
  const p2 = seg(f, fland + 6, fland + 34, E.inOutCubic);
  const sgn = mirror ? -1 : 1;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: -120, bottom: -120, backgroundImage: 'linear-gradient(rgba(217,255,0,.07) 1px,transparent 1px)', backgroundSize: `100% ${24 * S}px`, transform: `translateY(${((ff / PER) * GAP * S) % (24 * S)}px)` }} />
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(70% 70% at 50% 50%,transparent 40%,rgba(5,7,11,.85))' }} />
      {crops.map(([cx, cy], i) => {
        const e = ff - i * PER;
        const p = seg(Math.max(0, Math.min(1, (e + 6) / 6)), 0, 1, E.outCubic);
        const drift = (Math.max(0, e) / PER) * GAP;
        const squash = e >= 0 && e < 1.6 ? 0.97 : 1;
        const hero = i === N - 1;
        const k = hero ? 1 + 0.08 * p2 : 1;
        const w = CW * k, h = CH * k;
        const y = (lerp(p, -40, 0) + drift) * S - (hero ? drift * S * p2 : 0);
        const x = ((Math.max(0, e) / PER) * XOFF * S) * sgn * (hero ? 1 - p2 : 1);
        const depth = Math.min(1, drift / (GAP * 3));
        const opacity = (e < -6 ? 0 : Math.min(1, (e + 6) / 2) * (1 - Math.max(0, (drift - GAP * 3.2) / (GAP * 1.6)))) * (hero ? 1 : 1 - 0.45 * p2);
        return (
          <div key={i} style={{ position: 'absolute', left: 960 - w / 2, top: 540 - h / 2 - 14 * S, width: w, height: h, zIndex: i, opacity, borderRadius: 11 * S, overflow: 'hidden', background: '#101216', border: `${hero ? 3 : 1}px solid ${hero ? BRAND.lime : 'rgba(217,255,0,.28)'}`, boxSizing: 'border-box', boxShadow: hero ? `0 18px 60px rgba(0,0,0,.6), 0 0 ${40 * p2}px rgba(217,255,0,.35)` : '0 14px 34px rgba(0,0,0,.5)', transform: `translate(${x}px,${y}px) scale(${lerp(p, 0.94, 1)},${lerp(p, 0.94, 1) * squash})`, filter: `blur(${(depth * 4 * S * 0.5).toFixed(2)}px) brightness(${(1 - depth * 0.25).toFixed(3)})` }}>
            <Crop file={file} x={cx} y={cy} w={CRW} h={CRH} ow={w} oh={h} />
            <div style={{ position: 'absolute', left: 0, top: 0, width: 3 * S, height: '100%', background: i % 4 === 1 || hero ? BRAND.lime : 'transparent' }} />
          </div>
        );
      })}
      <Pill n={n} f={f} />
    </AbsoluteFill>
  );
};

// crop origins (css px); the last one carries the lime highlight (checked against the highlight rects of each screenshot)
export const UPLOAD: Pt[] = [[0, 0], [0, 200], [120, 300], [250, 420], [0, 430], [430, 200], [720, 330], [900, 120], [346, 38]];
export const TABS: Pt[] = [[0, 300], [0, 0], [200, 200], [100, 420], [300, 520], [430, 120], [720, 330], [720, 520], [720, 60]];
export const SIZE: Pt[] = [[300, 60], [0, 120], [0, 330], [200, 430], [560, 330], [720, 150], [720, 600], [720, 250], [720, 360]];
export const SWAP: Pt[] = [[720, 60], [720, 290], [720, 520], [300, 280], [0, 420], [0, 150], [560, 430], [250, 500], [120, 38]];
