// avatar-bracket-carousel (ui-entrance) ported from demos/ui-entrance/avatar-bracket-carousel/AvatarBracketCarousel.tsx.
// Kept (design 480x270 -> x3.05): SWITCHES 0.24/0.46/0.68 on a 156 f timeline, pos = sum of three E.spring(k,.25) windows 0.14 wide, STEP 76, avatar 58, bracket box 92 with the
// 4 corner paths + 4 stroke, distance-driven scale max(.5,1-d*.38) / opacity max(0,1-d*.62) / blur min(3,d*2.4) / translateY (k-pos)*STEP, entrance stagger 0.02+k*.03, bracket breath sin(.1 window)*.07.
// Changed: emoji avatars -> real portrait crops of the hero strip, accent blue -> lime, the "Your ___ teammates" sentence -> the real step screenshot beside the slot
// (no invented words, so no role labels); queue order differs per step; step pill added.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Crop, Pill, Sh, faceRect, stepFile } from './common';

const DEMO = 156, K = 3.05, STEP = 76 * K, BOX = 92 * K, AV = 58 * K;
const SWITCHES = [0.24, 0.46, 0.68];
const CORNERS = ['M4,26 L4,4 L26,4', 'M66,4 L88,4 L88,26', 'M88,66 L88,88 L66,88', 'M26,88 L4,88 L4,66'];
const TONES = ['#4a4d59', '#5b6070', '#6d7383', '#828796'];

export const Carousel: React.FC<{ n: number; order: number[] }> = ({ n, order }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / DEMO);
  let pos = 0, breath = 0;
  SWITCHES.forEach((s0) => { pos += seg(t, s0, s0 + 0.14, (k) => E.spring(k, 0.25)); breath += Math.sin(seg(t, s0, s0 + 0.1) * Math.PI); });
  const inK = seg(t, 0, 0.14, E.outCubic);
  const k = lerp(seg(t, 0, 0.95, E.outCubic), 0.93, 0.97);
  const cx = 1682, cy = 560;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 1330, top: 120, width: 700, height: 840, background: 'radial-gradient(closest-side,rgba(217,255,0,0.16),rgba(217,255,0,0))' }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1440 * 1.0, height: 1080, opacity: inK, transform: `translateX(${(1 - inK) * -60}px)` }}>
        <Sh file={stepFile(n)} x={36} y={150} k={k} style={{ borderRadius: 18, boxShadow: '0 20px 70px rgba(0,0,0,0.6), 0 0 0 2px rgba(255,255,255,0.08)' }} />
      </div>
      <div style={{ position: 'absolute', left: cx - BOX / 2, top: cy - BOX / 2, width: BOX, height: BOX }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }}>
          {order.map((fi, q) => {
            const d = Math.abs(q - pos);
            return (
              <div key={q} style={{ position: 'absolute', left: -AV / 2, top: -AV / 2, width: AV, height: AV, borderRadius: '50%', overflow: 'hidden', background: TONES[q], boxShadow: '0 18px 54px rgba(0,0,0,.55)', border: '3px solid rgba(255,255,255,0.14)', transform: `translateY(${(q - pos) * STEP}px) scale(${Math.max(0.5, 1 - d * 0.38)})`, opacity: Math.max(0, 1 - d * 0.62) * seg(t, 0.02 + q * 0.03, 0.12 + q * 0.03), filter: `blur(${Math.min(3, d * 2.4)}px)` }}>
                <Crop file="overview" rect={faceRect(fi)} k={AV / 88} />
              </div>
            );
          })}
        </div>
        <div style={{ position: 'absolute', inset: 0, zIndex: 3, transform: `scale(${1 + Math.min(1, breath) * 0.07})` }}>
          <svg width={BOX} height={BOX} viewBox="0 0 92 92" style={{ filter: `drop-shadow(0 0 12px ${BRAND.lime}aa)` }}>
            {CORNERS.map((d, i) => <path key={i} d={d} fill="none" stroke={BRAND.lime} strokeWidth={4} strokeLinecap="round" />)}
          </svg>
        </div>
      </div>
      <Pill n={n} op={seg(t, 0.02, 0.1)} />
    </AbsoluteFill>
  );
};
