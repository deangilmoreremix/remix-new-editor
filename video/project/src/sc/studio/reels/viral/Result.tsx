// tear-streak-transitions A glitch-displace, ported from demos/transition/tear-streak-transitions/GlitchDisplace.tsx.
// Kept (tuned): 16 horizontal strips (outer clip + inner full page counter-translated), per-strip translateX = (h(i*31+f*7)*2-1)*70*env, env = min(out-cubic rise 3f, linear decay last 6f),
// +-12px ghosts (brightness .45 @ .35 / invert @ .28, scaled by env), full page underneath, hard cut A->B 13f into the 17f tear, everything unmounted afterwards (bare B, no filters),
// still >= 40f before and after.
// Changed: pages are the two portrait result clips (A = first, B = second) in a lime-outlined phone frame over the dimmed real final-step screenshot, with the Result pill; the cut
// lands exactly on beat 9 of the 18-beat shot (T0 = cut-13) and the clips keep playing through the tear instead of freezing.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { BRAND, beatF } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { RESULTS, STEPS, Shot, clamp } from './common';

const CUT = beatF(9), T0 = CUT - 13, T1 = T0 + 17;
const STRIPS = 16, SH = 1080 / STRIPS, AMP = 70;
const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };

const Page: React.FC<{ v: 'A' | 'B' }> = ({ v }) => (
  <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
    <div style={{ position: 'absolute', left: -48, top: -90, filter: 'brightness(0.32) blur(5px)' }}><Shot file={STEPS[STEPS.length - 1].file} k={1.4} /></div>
    <div style={{ position: 'absolute', left: 690, top: 60, width: 540, height: 960, borderRadius: 34, overflow: 'hidden', border: `4px solid ${BRAND.lime}`, boxShadow: `0 0 60px ${BRAND.lime}66, 0 30px 90px rgba(0,0,0,0.6)` }}>
      <ResultClip name={RESULTS[v === 'A' ? 0 : 1]} style={{ width: 540, height: 960 }} />
    </div>
    <div style={{ position: 'absolute', left: 120, top: 470, padding: '14px 34px', borderRadius: 999, background: BRAND.lime, color: '#05070b', fontFamily: BRAND.font, fontWeight: 900, fontSize: 44, boxShadow: `0 0 36px ${BRAND.lime}77` }}>Result</div>
  </AbsoluteFill>
);
export const Result: React.FC = () => {
  const f = useCurrentFrame();
  const v: 'A' | 'B' = f >= CUT ? 'B' : 'A';
  // B plays from its own start at the cut; A plays from item start
  const page = (_ff: number, vv: 'A' | 'B') => (vv === 'A' ? <Page v="A" /> : <Sequence from={CUT}><Page v="B" /></Sequence>);
  if (f < T0 || f >= T1) return page(f, v);
  const rise = interpolate(f, [T0, T0 + 3], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const decay = interpolate(f, [T1 - 6, T1], [1, 0], clamp);
  const env = Math.min(rise, decay);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill>{page(f, v)}</AbsoluteFill>
      <AbsoluteFill style={{ transform: 'translateX(12px)', opacity: 0.35 * env, filter: 'brightness(0.45)' }}>{page(f, v)}</AbsoluteFill>
      <AbsoluteFill style={{ transform: 'translateX(-12px)', opacity: 0.28 * env, filter: 'invert(1)' }}>{page(f, v)}</AbsoluteFill>
      {Array.from({ length: STRIPS }).map((_, i) => (
        <div key={i} style={{ position: 'absolute', top: i * SH, left: 0, width: 1920, height: SH, overflow: 'hidden' }}>
          <div style={{ width: 1920, height: 1080, transform: `translate(${((h(i * 31 + f * 7) * 2 - 1) * AMP * env).toFixed(2)}px, ${-i * SH}px)` }}>{page(f, v)}</div>
        </div>
      ))}
    </AbsoluteFill>
  );
};
