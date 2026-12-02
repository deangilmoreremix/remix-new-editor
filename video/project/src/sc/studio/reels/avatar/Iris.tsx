// circle-match-iris ported from demos/transition/circle-match-iris/CircleMatchIris.tsx (1920x1080, 1:1).
// Kept: one shared centre constant (CX, CY) for the anchor pulse, the two expanding rings, the clip-path iris and the new-scene ring (concentric is the lifeline); anchor pulse 30 f
// (scale 1 + .45|sin| x2 -> here a lime ring on the real circular anchor, 1 + .15|sin|), two spreading rings 16 f apart 14 f, iris r 22 -> 2100 over 45 f inOut cubic, new-scene ring 22 -> 170 over 40 f
// inOut cubic (visible mid-expansion), sweep 0 -> .78 from the top (rotate -90) over 45-100 f out cubic, then true stillness (clip keeps playing). No numbers/words (copy rule): the ring is the whole payoff.
// Surface: A = the real Result screenshot placed so the avatar's face (a true circle) sits on (CX, CY); B = result clip 1 inside the iris. Second pass (anchor ring pulses, iris again from the same centre)
// brings result clip 2. Clip 1 plays its full 5 s (f 30-180), clip 2 plays from f 180 to the end.
import React from 'react';
import { AbsoluteFill, Easing, Freeze, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { BG, CL, LIME, Pill, Shot, STU } from './common';
import { ResultClip } from '../../StudioFilm';

const CX = 1230, CY = 400;
const I1 = 30, I2 = 180;
const IMG_LEFT = CX - 752, IMG_TOP = CY - 389;

const Ring: React.FC<{ r: number; w: number; sweep: number; op?: number }> = ({ r, w, sweep, op = 1 }) => {
  const circ = 2 * Math.PI * r;
  return (
    <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, opacity: op, filter: `drop-shadow(0 0 16px ${LIME})` }}>
      <circle cx={CX} cy={CY} r={r} fill="none" stroke="rgba(217,255,0,0.22)" strokeWidth={w} />
      <circle cx={CX} cy={CY} r={r} fill="none" stroke={LIME} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${sweep * circ} ${circ}`} transform={`rotate(-90 ${CX} ${CY})`} />
    </svg>
  );
};

export const IrisReel: React.FC<{ D: number }> = ({ D }) => {
  void D;
  const f = useCurrentFrame();
  const eio = Easing.inOut(Easing.cubic);
  // pass 1
  const pulse1 = Math.min(f, 30) / 30;
  const sc1 = f < 30 ? 1 + 0.15 * Math.abs(Math.sin(pulse1 * Math.PI * 2)) : 1;
  const waves = (base: number, r0: number) => [0, 14].map((s) => { const p = interpolate(f, [base + s, base + s + 16], [0, 1], CL); return { r: r0 + p * 90, o: f < base + s + 16 && f >= base + s ? 0.85 * (1 - p) : 0 }; });
  const iris1 = interpolate(f, [I1, I1 + 45], [22, 2100], { ...CL, easing: eio });
  const ring1R = interpolate(f, [I1, I1 + 40], [22, 170], { ...CL, easing: eio });
  const ring1W = interpolate(f, [I1, I1 + 40], [8, 16], CL);
  const sweep1 = interpolate(f, [I1 + 15, I1 + 70], [0, 0.78], { ...CL, easing: Easing.out(Easing.cubic) });
  // pass 2 (anchor = the ring)
  const pulse2 = interpolate(f, [I2 - 30, I2], [0, 1], CL);
  const sc2 = f >= I2 - 30 && f < I2 ? 1 + 0.12 * Math.abs(Math.sin(pulse2 * Math.PI * 2)) : 1;
  const iris2 = interpolate(f, [I2, I2 + 45], [22, 2100], { ...CL, easing: eio });
  const ring2R = interpolate(f, [I2, I2 + 40], [22, 170], { ...CL, easing: eio });
  const sweep2 = interpolate(f, [I2 + 15, I2 + 70], [0, 0.78], { ...CL, easing: Easing.out(Easing.cubic) });
  const ring1Fade = 1 - interpolate(f, [I2, I2 + 22], [0, 1], CL);
  const w2 = waves(I2 - 30, 170);
  const w1 = waves(0, 110);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {/* scene A: the real result screenshot, its avatar face is the circular anchor */}
      <div style={{ position: 'absolute', left: IMG_LEFT, top: IMG_TOP }}><Shot file="result-actions" /></div>
      {f < 90 ? (
        <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, filter: `drop-shadow(0 0 14px ${LIME})` }}>
          <circle cx={CX} cy={CY} r={110 * sc1} fill="none" stroke={LIME} strokeWidth={6} opacity={f < 30 ? 1 : 0} />
          {w1.map((w, i) => <circle key={i} cx={CX} cy={CY} r={w.r} fill="none" stroke={LIME} strokeWidth={4} opacity={w.o} />)}
        </svg>
      ) : null}
      {/* scene B1: result clip 1 in the iris */}
      {f >= I1 ? (
        <div style={{ position: 'absolute', inset: 0, background: BG, clipPath: `circle(${iris1}px at ${CX}px ${CY}px)` }}>
          <Sequence from={I1} durationInFrames={I2 - I1}><ResultClip name={STU.results[0]} style={{ width: 1920, height: 1080 }} /></Sequence>
          <Sequence from={I2}><Freeze frame={I2 - I1 - 1}><ResultClip name={STU.results[0]} style={{ width: 1920, height: 1080 }} /></Freeze></Sequence>
        </div>
      ) : null}
      {f >= I1 ? <div style={{ position: 'absolute', inset: 0, transform: `scale(${sc2})`, transformOrigin: `${CX}px ${CY}px` }}><Ring r={ring1R} w={ring1W} sweep={sweep1} op={ring1Fade} /></div> : null}
      {f >= I2 - 30 && f < I2 + 22 ? (
        <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, filter: `drop-shadow(0 0 14px ${LIME})` }}>
          {w2.map((w, i) => <circle key={i} cx={CX} cy={CY} r={w.r} fill="none" stroke={LIME} strokeWidth={4} opacity={w.o} />)}
        </svg>
      ) : null}
      {/* scene B2: result clip 2 in the second iris */}
      {f >= I2 ? (
        <div style={{ position: 'absolute', inset: 0, background: BG, clipPath: `circle(${iris2}px at ${CX}px ${CY}px)` }}>
          <Sequence from={I2}><ResultClip name={STU.results[1]} style={{ width: 1920, height: 1080 }} /></Sequence>
        </div>
      ) : null}
      {f >= I2 ? <Ring r={ring2R} w={interpolate(f, [I2, I2 + 40], [8, 16], CL)} sweep={sweep2} /> : null}
      <Pill step={6} f={f} a={0} b={8} left={40} top={28} />
    </AbsoluteFill>
  );
};
