// tear-streak-transitions A glitch-displace. Ported from demos/transition/tear-streak-transitions/GlitchDisplace:
// 16 horizontal strips (outer clip + inner full page counter-translated), per-strip translateX = h(i*31+f*7)*2-1 * 70px * env,
// env = min(out-cubic rise over 3f, linear decay over the last 6f), +-12px dark/inverted ghosts (0.35/0.28), page A -> B hard cut
// 13f into the 17f tear, strips/ghosts/filters unmounted afterwards (truly still). Page = the real result screenshot + a result clip.
import React from 'react';
import { Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip, StepPill } from '../../StudioFilm';
import { Shot, STU } from './common';

const T0 = 105; // tear start; hard cut at T0+13 = 118 = beat 8; ends T0+17
const CUT = T0 + 13;
const STRIPS = 16, STRIP_H = 1080 / STRIPS, AMP = 70;
const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };

const Page: React.FC<{ which: 'A' | 'B' }> = ({ which }) => {
  const clip = which === 'A' ? STU.results[0] : STU.results[1];
  const sq = which === 'B';
  const w = 680, hh = sq ? 680 : 382;
  const top = sq ? 275 : 365;
  const body = (
    <div style={{ position: 'absolute', left: 1190, top, width: w, height: hh, borderRadius: 20, overflow: 'hidden', border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 40px ${BRAND.lime}55`, boxSizing: 'border-box' }}>
      <ResultClip name={clip} style={{ width: '100%', height: '100%' }} />
    </div>
  );
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(1300px 760px at 50% 58%, #0c1409 0%, ${BRAND.bg} 72%)` }} />
      <div style={{ position: 'absolute', left: 48, top: 240, zoom: 0.78 }}><Shot file={STU.steps[6].file} /></div>
      <div style={{ position: 'absolute', left: 48, top: 40 }}><StepPill n={7} label={STU.steps[6].label} /></div>
      <div style={{ position: 'absolute', left: 1190, top: top - 62, fontFamily: BRAND.font, fontWeight: 900, fontSize: 38, color: BRAND.lime }}>Result</div>
      {sq ? <Sequence from={CUT}>{body}</Sequence> : body}
    </div>
  );
};

export const ResultReel: React.FC = () => {
  const f = useCurrentFrame();
  const tearing = f >= T0 && f < T0 + 17;
  const which: 'A' | 'B' = f >= CUT ? 'B' : 'A';
  if (!tearing) return <Page which={which} />;
  const rise = interpolate(f, [T0, T0 + 3], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const decay = interpolate(f, [T0 + 11, T0 + 17], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const env = Math.min(rise, decay);
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0 }}><Page which={which} /></div>
      <div style={{ position: 'absolute', inset: 0, transform: 'translateX(12px)', opacity: 0.35 * env, filter: 'brightness(0.45)' }}><Page which={which} /></div>
      <div style={{ position: 'absolute', inset: 0, transform: 'translateX(-12px)', opacity: 0.28 * env, filter: 'invert(1)' }}><Page which={which} /></div>
      {Array.from({ length: STRIPS }).map((_, i) => {
        const dx = (h(i * 31 + f * 7) * 2 - 1) * AMP * env;
        return (
          <div key={i} style={{ position: 'absolute', top: i * STRIP_H, left: 0, width: 1920, height: STRIP_H, overflow: 'hidden' }}>
            <div style={{ width: 1920, height: 1080, transform: `translate(${dx.toFixed(2)}px, ${-i * STRIP_H}px)` }}><Page which={which} /></div>
          </div>
        );
      })}
    </div>
  );
};
