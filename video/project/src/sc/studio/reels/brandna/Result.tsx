// RESULT: cloner-depth-echo (ui-entrance), ported from demos/ui-entrance/cloner-depth-echo/ClonerDepthEcho.tsx. No result clips exist for this studio, so the subject is the FINAL step screenshot (Save).
// Kept (all tuned): N 7 clones, gap Z 120 px, OBLIQUE offset dx = 64*idx / dy = -34*idx (the gate: pure translateZ is hidden behind the body), whole queue rotateY 16 deg (perspective 1600 / origin 58% 46%),
// opacity 1 -> 0.2 linear down the queue ((1 - idx/N*.8)), spread = spring(damping 14, stiffness 160, mass .8, 16 f) staggered 1.6 f per clone, merge = ONE synchronised ease-in-cubic 10 f (spread is staggered,
// merge is synchronous: asymmetric on purpose), body pops 1.08x via sin(spring*PI) (damping 11, stiffness 200, mass .7, 18 f) the moment merge ends, clones back-to-front, unmounted at opacity <= .005, dead still after.
// Changed: grey card -> the real Save screenshot (700x438 plane, lime outline); spread starts at f40 (demo 18) and the hold is 55 f (demo 25) so the 12-beat chapter is paced; the card sits still for 40 f first;
// backdrop = the dimmed, blurred real overview screenshot; a "Result" pill (allowed copy) instead of the step pill. The clone queue is a single stack (the edit reel used two stacks of clips).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import { BASE, LIME, Shot, cl } from './common';
import { BRAND } from '../../../beat';

const N = 7, GAP_Z = 120;
const SPREAD_START = 40, HOLD_END = SPREAD_START + 12 + 55, MERGE_DUR = 10;
const CW = 900, CH = 563;

const Card: React.FC = () => (
  <div style={{ width: CW, height: CH, borderRadius: 20, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}aa, 0 0 34px ${LIME}33`, background: BASE }}>
    <Shot file="save" k={CW / 1440} />
  </div>
);

export const Result: React.FC = () => {
  const f = useCurrentFrame();
  const merge = interpolate(f, [HOLD_END, HOLD_END + MERGE_DUR], [0, 1], { ...cl, easing: Easing.in(Easing.cubic) });
  const popS = spring({ frame: f - (HOLD_END + MERGE_DUR), fps: 30, config: { damping: 11, stiffness: 200, mass: 0.7 }, durationInFrames: 18 });
  const heroScale = f >= HOLD_END + MERGE_DUR ? 1 + 0.08 * Math.sin(popS * Math.PI) : 1;
  const inO = interpolate(f, [0, 10], [0, 1], cl);
  const pill = interpolate(f, [4, 12], [0, 1], cl);
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <AbsoluteFill style={{ filter: 'blur(14px) brightness(.3) saturate(.8)', transform: 'scale(1.08)' }}><Shot file="overview" k={1.4} style={{ position: 'absolute', left: -50, top: -90 }} /></AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 55% 48%, rgba(5,7,11,.1) 10%, rgba(3,4,6,.85) 90%)' }} />
      <AbsoluteFill style={{ opacity: inO, perspective: 1600, perspectiveOrigin: '58% 46%' }}>
        <div style={{ position: 'absolute', left: 960 - CW / 2 - 130, top: 540 - CH / 2 + 120, transformStyle: 'preserve-3d', transform: 'rotateY(16deg)' }}>
          {Array.from({ length: N }, (_, k) => N - k).map((idx) => {
            const spread = spring({ frame: f - SPREAD_START - (idx - 1) * 1.6, fps: 30, config: { damping: 14, stiffness: 160, mass: 0.8 }, durationInFrames: 16 });
            const p = spread * (1 - merge);
            const op = (1 - (idx / N) * 0.8) * spread * (1 - merge);
            if (op <= 0.005) return null;
            return <div key={idx} style={{ position: 'absolute', transform: `translate3d(${(64 * idx * p).toFixed(2)}px, ${(-34 * idx * p).toFixed(2)}px, ${(-GAP_Z * idx * p).toFixed(2)}px)`, opacity: op }}><Card /></div>;
          })}
          <div style={{ position: 'absolute', transform: `translateZ(0px) scale(${heroScale.toFixed(4)})` }}><Card /></div>
        </div>
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 64, top: 52, opacity: pill, transform: `translateY(${(1 - pill) * -14}px)`, display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,.82)', border: `2px solid ${LIME}`, boxShadow: `0 0 28px ${LIME}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>
    </AbsoluteFill>
  );
};
