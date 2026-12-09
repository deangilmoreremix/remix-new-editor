// svg-shape-morph (demos/ui-entrance/svg-shape-morph/SvgShapeMorph.tsx), fresh protagonist.
// Kept exactly: N=140 polar samples, BASE 76, centre (240,138) in the 480x270 design space (x4 here), rA/rB formulas, per-point radius lerp,
// A->B window .08-.42 and B->A .58-.92 (E.inOutCubic) on a 156f timeline, breath 1+.045(sin(m1 pi)+sin(m2 pi)), rot sin(2 pi t)*4deg,
// hue 185->305 driving stroke hsl(h,90%,66%), glow drop-shadow, fill hsla(h,80%,58%,.14). Dropped the 'morphTo()' caption (a demo placeholder).
// Changed: the morphing contour is a CSS clip-path window onto a real screenshot crop (same contour drawn as the stroke), faint full screenshot behind.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { ChapterPill, Shot } from './common';

const S = 4, CX = 240 * S, CY = 138 * S, N = 140, BASE = 76;
const rA = (th: number) => BASE * (1 + 0.3 * Math.cos(th * 3) + 0.05 * Math.sin(th * 7 + 0.8));
const rB = (th: number) => BASE * (1 + 0.26 * Math.sin(th * 5 + 1.2) + 0.06 * Math.cos(th * 2));
const RA: number[] = [], RB: number[] = [];
for (let i = 0; i < N; i++) { const th = (i / N) * Math.PI * 2; RA.push(rA(th)); RB.push(rB(th)); }
const build = (m: number) => {
  let d = '';
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2, r = lerp(m, RA[i], RB[i]) * S;
    d += (i ? 'L' : 'M') + (CX + Math.cos(th) * r).toFixed(1) + ',' + (CY + Math.sin(th) * r).toFixed(1);
  }
  return d + 'Z';
};
export const MORPH_FRAMES = 156;

export const Morph: React.FC<{ file: string; n: number; cx: number; cy: number; k: number }> = ({ file, n, cx, cy, k }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / (MORPH_FRAMES - 1));
  const m1 = seg(t, 0.08, 0.42, E.inOutCubic), m2 = seg(t, 0.58, 0.92, E.inOutCubic), m = m1 - m2;
  const d = build(m), hue = lerp(m, 185, 305);
  const breath = 1 + 0.045 * (Math.sin(m1 * Math.PI) + Math.sin(m2 * Math.PI));
  const rot = Math.sin(t * Math.PI * 2) * 4;
  const tf = `scale(${breath}) rotate(${rot}deg)`;
  const fade = seg(t, 0, 0.07, E.outCubic);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 960 - 720 * 1.25, top: 552 - 450 * 1.25, opacity: 0.17 * fade }}><Shot file={file} k={1.25} /></div>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 51%, hsla(${hue},80%,40%,0.22) 0%, rgba(5,7,11,0) 62%)` }} />
      <AbsoluteFill style={{ transformOrigin: `${CX}px ${CY}px`, transform: tf, opacity: fade }}>
        <div style={{ position: 'absolute', inset: 0, clipPath: `path('${d}')` }}>
          <div style={{ position: 'absolute', left: CX - cx * k, top: CY - cy * k }}><Shot file={file} k={k} /></div>
        </div>
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
          <path d={d} fill={`hsla(${hue},80%,58%,.1)`} style={{ mixBlendMode: 'screen' }} />
          <path d={d} fill="none" strokeWidth={2 * S} strokeLinejoin="round" stroke={`hsl(${hue},90%,66%)`} style={{ filter: `drop-shadow(0 0 ${8 * S}px hsla(${hue},90%,60%,.4))` }} />
        </svg>
      </AbsoluteFill>
      <ChapterPill n={n} />
    </AbsoluteFill>
  );
};
