// montage-rhythm-moves, form B wright-triple-cut, ported from demos/rhythm/montage-rhythm-moves/WrightTripleCut.tsx (1920x1080, 1:1).
// Kept: f0-24 wide hold; three 10 f close-ups hard-cut (25/35/45), each "still 4 f, action 3 f (window 4-7, outCubic), still 3 f"; the third close-up is a rotateX flip (inOutCubic, 0 -> -90 / 90 -> 0, perspective 1200);
// f55 whip back to the wide: 6 f translateX 900 -> 0 (poly(5) out), 3 echo copies (.35/.18) while t<4, result tile glow 57-84 and pop 57-64 (1 -> 1.07 -> 1), true still from f84 to the end (>= 60 f).
// Changed: surface = the real final step screenshot (Recent brands): close-ups are crops of its three brand tiles on a dark stage card (cursor press / slide-in + rim / flip), the lit result tile gets a lime glow + "Result" tag.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, BRAND, Crop, Framed, IMG_X, IMG_Y, LIME, Shot, type R4 } from './common';

const FILE = 'recent-brands';
const T1: R4 = [322, 636, 279, 70];
const T2: R4 = [614, 636, 279, 70];
const T3: R4 = [906, 636, 279, 70];
const T4: R4 = [906, 718, 279, 70];
const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const SC = 1.9;

const Stage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: '#0b0e14', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ width: 1400, height: 800, background: BG, border: `4px solid ${LIME}55`, borderRadius: 28, boxShadow: `0 0 60px ${LIME}18`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{children}</div>
  </AbsoluteFill>
);

export const ResultPill: React.FC<{ o: number }> = ({ o }) => (
  <div style={{ position: 'absolute', left: IMG_X, top: 14, opacity: o, transform: `translateY(${(1 - o) * 10}px)`, padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${LIME}`, boxShadow: `0 0 28px ${LIME}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>
);

export const ResultReel: React.FC<{ D: number }> = ({ D }) => {
  void D;
  const f = useCurrentFrame();
  const pillO = interpolate(f, [0, 8], [0, 1], CL);
  const wide = (x: number, op: number, key: string, glow = 0, pop = 1) => (
    <div key={key} style={{ position: 'absolute', inset: 0, transform: `translateX(${x}px)`, opacity: op }}>
      <Framed file={FILE} />
      {glow > 0 ? (
        <div style={{ position: 'absolute', left: IMG_X + T1[0] - 6, top: IMG_Y + T1[1] - 6, width: T1[2] + 12, height: T1[3] + 12, borderRadius: 30, border: `5px solid ${LIME}`, boxShadow: `0 0 ${60 * glow}px ${LIME}, 0 0 ${24 * glow}px ${LIME}`, opacity: glow, transform: `scale(${pop})`, background: `rgba(217,255,0,${0.1 * glow})` }} />
      ) : null}
      {glow > 0 ? <div style={{ position: 'absolute', left: IMG_X + T1[0] - 6, top: IMG_Y + T1[1] - 74, opacity: glow, transform: `scale(${pop})`, transformOrigin: '0 100%', padding: '8px 24px', borderRadius: 999, background: LIME, color: BG, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34 }}>Result</div> : null}
    </div>
  );
  if (f < 25) {
    return <AbsoluteFill style={{ background: BG }}>{wide(0, 1, 'w')}<ResultPill o={pillO} /></AbsoluteFill>;
  }
  if (f < 35) {
    const t = f - 25;
    const p = interpolate(t, [4, 7], [0, 1], { easing: Easing.out(Easing.cubic), ...CL });
    const press = 8 * p;
    return (
      <Stage>
        <div style={{ position: 'relative', transform: `translateY(${press}px)` }}>
          <Crop file={FILE} r={T1} scale={SC} style={{ borderRadius: 40, boxShadow: p > 0.5 ? `0 0 0 4px ${LIME}, 0 0 50px ${LIME}77` : 'inset 0 0 0 1px rgba(255,255,255,.12)', filter: p > 0.5 ? 'brightness(0.75)' : undefined }} />
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 96, height: 96, marginLeft: -48, marginTop: -48, borderRadius: 48, background: '#fff', border: '8px solid #05070b', boxSizing: 'border-box', transform: `scale(${1 - 0.3 * p})`, boxShadow: '0 4px 14px rgba(0,0,0,.4)' }} />
        </div>
      </Stage>
    );
  }
  if (f < 45) {
    const t = f - 35;
    const p = interpolate(t, [4, 7], [0, 1], { easing: Easing.out(Easing.cubic), ...CL });
    return (
      <Stage>
        <div style={{ transform: `translateX(${(1 - p) * -120}px)`, opacity: 0.35 + 0.65 * p }}>
          <Crop file={FILE} r={T2} scale={SC} style={{ borderRadius: 40, boxShadow: `0 0 0 ${4 * p}px ${LIME}, 0 0 ${50 * p}px ${LIME}77` }} />
        </div>
      </Stage>
    );
  }
  if (f < 55) {
    const t = f - 45;
    const p = interpolate(t, [4, 7], [0, 1], { easing: Easing.inOut(Easing.cubic), ...CL });
    const show = p >= 0.5;
    const angle = show ? (1 - p) * 2 * 90 : -p * 2 * 90;
    return (
      <Stage>
        <div style={{ perspective: 1200 }}>
          <div style={{ transform: `rotateX(${angle}deg)`, backfaceVisibility: 'hidden' }}>
            <Crop file={FILE} r={show ? T4 : T3} scale={SC} style={{ borderRadius: 40 }} />
          </div>
        </div>
      </Stage>
    );
  }
  const t = f - 55;
  const whipX = t >= 6 ? 0 : interpolate(t, [0, 6], [900, 0], { easing: Easing.out(Easing.poly(5)), ...CL });
  const speeding = t < 4;
  const glow = interpolate(f, [57, 84], [0, 1], CL);
  const pop = f >= 64 ? 1 : interpolate(f, [57, 60, 64], [1, 1.07, 1], { easing: Easing.out(Easing.cubic), ...CL });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {speeding && wide(whipX + 220, 0.18, 'e2')}
      {speeding && wide(whipX + 110, 0.35, 'e1')}
      {wide(whipX, 1, 'm', glow, pop)}
      <ResultPill o={1} />
    </AbsoluteFill>
  );
};
void Shot;
