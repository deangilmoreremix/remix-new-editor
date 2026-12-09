// circle-match-iris ported from demos/transition/circle-match-iris/CircleMatchIris.tsx (1920x1080, 1:1).
// Kept (tuned): ONE shared centre constant (CX,CY) for the anchor pulse, the spreading rings, the clip-path iris and the new-scene ring (concentric is the lifeline); anchor pulse 30 f (two pulses + two spreading rings 14 f apart),
// iris r 22 -> 2100 over 45 f Easing.inOut(cubic) from f30, new-scene circle r 22 -> target over 40 f inOut cubic (visible mid-expansion, ~40% progress), ring sweep from the top (rotate -90) over 45-100 f out cubic, then true stillness.
// Variant (differs from the Avatar reel): the anchor is the real green status dot of "Mike Lee / Greeted by name" in the Generate-campaign screenshot (a true circle, not a face), the screenshot is scaled 1.5x so the dot sits on the
// shared centre; the new-scene circle is the presenter clip in a circular bubble (no numbers, no chart) with a lime sweep ring, beside a crop of the real Personal links panel. The second pass is a chain: the first bubble is the
// anchor of pass 2 (pulse, then a new iris from the same centre reveals bubble 2 with the second clip). Pass 1 f0-160, pass 2 f160-end.
import React from 'react';
import { AbsoluteFill, Easing, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BG, CL, Crop, LIME, Pill, STU, Shot } from './common';

const CX = 860, CY = 540, Z = 1.5;
const DOT = [733, 666]; // css px of the status dot in generate-campaign.png
const I1 = 30, I2 = 160;
const eio = Easing.inOut(Easing.cubic);
const R = 250;

const Ring: React.FC<{ r: number; w: number; sweep: number; op?: number }> = ({ r, w, sweep, op = 1 }) => {
  const circ = 2 * Math.PI * r;
  return (
    <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, opacity: op, filter: `drop-shadow(0 0 16px ${LIME})` }}>
      <circle cx={CX} cy={CY} r={r} fill="none" stroke="rgba(217,255,0,0.2)" strokeWidth={w} />
      <circle cx={CX} cy={CY} r={r} fill="none" stroke={LIME} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${sweep * circ} ${circ}`} transform={`rotate(-90 ${CX} ${CY})`} />
    </svg>
  );
};
const Bubble: React.FC<{ r: number; clip: string; from: number; start: number }> = ({ r, clip, from, start }) => (
  <Sequence from={from}>
    <div style={{ position: 'absolute', left: CX - 300, top: CY - 300, width: 600, height: 600, clipPath: `circle(${r}px at 300px 300px)` }}>
      <OffthreadVideo src={staticFile(`results/${clip}.mp4`)} muted startFrom={start} style={{ width: 600, height: 600, objectFit: 'cover' }} />
    </div>
  </Sequence>
);
const Waves: React.FC<{ f: number; base: number; r0: number }> = ({ f, base, r0 }) => (
  <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, filter: `drop-shadow(0 0 14px ${LIME})` }}>
    {[0, 14].map((s, i) => { const p = interpolate(f, [base + s, base + s + 16], [0, 1], CL); const o = f >= base + s && f < base + s + 16 ? 0.85 * (1 - p) : 0; return <circle key={i} cx={CX} cy={CY} r={r0 + p * 70} fill="none" stroke={LIME} strokeWidth={4} opacity={o} />; })}
  </svg>
);

export const IrisReel: React.FC<{ D: number }> = ({ D }) => {
  void D;
  const f = useCurrentFrame();
  // pass 1
  const pa = Math.min(f, 30) / 30;
  const anchorR = f < 30 ? 20 * (1 + 0.45 * Math.abs(Math.sin(pa * Math.PI * 2))) : 20;
  const iris1 = interpolate(f, [I1, I1 + 45], [22, 2100], { ...CL, easing: eio });
  const r1 = interpolate(f, [I1, I1 + 40], [22, R], { ...CL, easing: eio });
  const w1 = interpolate(f, [I1, I1 + 40], [8, 16], CL);
  const sw1 = interpolate(f, [I1 + 15, I1 + 70], [0, 0.78], { ...CL, easing: Easing.out(Easing.cubic) });
  const furn1 = interpolate(f, [I1 + 30, I1 + 55], [0, 1], CL);
  // pass 2 (anchor = bubble 1)
  const pb = interpolate(f, [I2 - 30, I2], [0, 1], CL);
  const sc2 = f >= I2 - 30 && f < I2 ? 1 + 0.08 * Math.abs(Math.sin(pb * Math.PI * 2)) : 1;
  const iris2 = interpolate(f, [I2, I2 + 45], [22, 2100], { ...CL, easing: eio });
  const r2 = interpolate(f, [I2, I2 + 40], [22, R], { ...CL, easing: eio });
  const sw2 = interpolate(f, [I2 + 15, I2 + 70], [0, 0.78], { ...CL, easing: Easing.out(Easing.cubic) });
  const furn2 = interpolate(f, [I2 + 30, I2 + 55], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {/* scene A: the real Generate-campaign screenshot, its status dot is the circular anchor */}
      <div style={{ position: 'absolute', left: CX - DOT[0] * Z, top: CY - DOT[1] * Z, width: 1440, height: 900, transformOrigin: '0 0', transform: `scale(${Z})` }}><Shot file="generate-campaign" /></div>
      {f < 100 ? (
        <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, filter: `drop-shadow(0 0 14px ${LIME})` }}>
          <circle cx={CX} cy={CY} r={anchorR + 10} fill="none" stroke={LIME} strokeWidth={5} opacity={f < 34 ? 1 : 0} />
        </svg>
      ) : null}
      {f < I1 + 30 ? <Waves f={f} base={0} r0={26} /> : null}
      {/* scene B1 */}
      {f >= I1 ? (
        <div style={{ position: 'absolute', inset: 0, background: BG, clipPath: `circle(${iris1}px at ${CX}px ${CY}px)` }}>
          <div style={{ position: 'absolute', left: 1140, top: 300, opacity: furn1, transform: `translateX(${(1 - furn1) * 40}px)` }}><Crop file="generate-campaign" r={[228, 636, 1048, 230]} scale={0.72} /></div>
          <Bubble r={r1} clip="outreach-presenter" from={I1} start={0} />
        </div>
      ) : null}
      {f >= I1 ? <div style={{ position: 'absolute', inset: 0, transform: `scale(${sc2})`, transformOrigin: `${CX}px ${CY}px` }}><Ring r={r1 + 14} w={w1} sweep={sw1} /></div> : null}
      {f >= I2 - 30 && f < I2 + 22 ? <Waves f={f} base={I2 - 30} r0={R + 20} /> : null}
      {/* scene B2: second clip, bubble grows concentric inside the second iris */}
      {f >= I2 ? (
        <div style={{ position: 'absolute', inset: 0, background: BG, clipPath: `circle(${iris2}px at ${CX}px ${CY}px)` }}>
          <div style={{ position: 'absolute', left: 1140, top: 300, opacity: furn2, transform: `translateX(${(1 - furn2) * 40}px)` }}><Crop file="generate-campaign" r={[228, 350, 1048, 84]} scale={0.72} /></div>
          <Bubble r={r2} clip="outreach-presenter" from={I2} start={330} />
        </div>
      ) : null}
      {f >= I2 ? <Ring r={r2 + 14} w={interpolate(f, [I2, I2 + 40], [8, 16], CL)} sweep={sw2} /> : null}
      <Pill step={7} f={f} a={0} b={8} label="Result" />
    </AbsoluteFill>
  );
};
void STU;
