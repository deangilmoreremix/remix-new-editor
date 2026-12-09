// outline-word-fill (opening) ported from demos/typography/outline-word-fill/OutlineWordFill.tsx (480x270 design stage, 75f tuned timeline, t = f/74).
// Kept (all tuned): shrink 3.2 -> 1 seg(.05,.19,outCubic) (10 f), born seg(.05,.14), outline 1px stroke weight 500 stroke grey 86 -> 145 over seg(.66,.73), dashed circle (dash 6 8, scale 2.8 -> 1 over
// seg(.16,.76,outCubic) 45 f, rotate t*18), horizontal dashes (dash 5 7) extend over seg(.5,.72), fill pop seg(.742,.762) (<1 frame hard cut), flash glow 16 px/.45 decaying by .86, 14 static dust.
// Changed: the studio name has two words, so the word is stacked on two lines (40 px / 500, tight line height) and the three coupled numbers are re-tuned together (circle r 88 -> 122,
// horizontal dash travel = 240 - r, font 48 -> 40); bg is brand #05070b; the hold after the pop is stretched to fill the 7 beats (still >= 45 f).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { DesignStage, E, lerp, rand, seg } from '../../../Motion';
import { NAME } from './common';

const DUST = Array.from({ length: 14 }, (_, i) => ({ size: 1 + rand(i * 7 + 2) * 1.2, opacity: 0.06 + rand(i + 55) * 0.14, left: `${rand(i + 13) * 100}%`, top: `${rand(i + 29) * 100}%` }));
const R = 122;

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 74);
  const born = seg(t, 0.05, 0.14, E.outCubic);
  const zoom = seg(t, 0.05, 0.19, E.outCubic);
  const bright = seg(t, 0.66, 0.73, E.outQuad);
  const gv = Math.round(lerp(bright, 86, 145));
  const cin = seg(t, 0.16, 0.3, E.outQuad);
  const shrink = seg(t, 0.16, 0.76, E.outCubic);
  const ext = seg(t, 0.5, 0.72, E.outCubic);
  const pop = seg(t, 0.742, 0.762);
  const flash = pop * (1 - seg(t, 0.762, 0.86, E.outQuad));
  const [w1, w2] = NAME.split(' ');
  const word = (c: React.CSSProperties) => (
    <div style={{ textAlign: 'center', ...c }}>
      <div>{w1}</div>
      <div>{w2}</div>
    </div>
  );
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <DesignStage bg={BRAND.bg}>
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
          {DUST.map(({ size, opacity, left, top }, i) => (<div key={i} style={{ position: 'absolute', width: size, height: size, borderRadius: '50%', background: '#fff', opacity, left, top }} />))}
          <svg viewBox="-240 -135 480 270" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
            <g transform={`scale(${lerp(shrink, 2.8, 1)}) rotate(${t * 18})`}>
              <circle cx={0} cy={0} r={R} fill="none" stroke="#7d838e" strokeWidth={1} strokeDasharray="6 8" opacity={cin * 0.85} />
            </g>
            <line y1={0} y2={0} x1={-240} x2={-240 + ext * (240 - R)} stroke="#7d838e" strokeWidth={1} strokeDasharray="5 7" opacity={ext} />
            <line y1={0} y2={0} x1={240} x2={240 - ext * (240 - R)} stroke="#7d838e" strokeWidth={1} strokeDasharray="5 7" opacity={ext} />
          </svg>
          <div style={{ position: 'absolute', left: '50%', top: '50%', fontFamily: BRAND.font, fontSize: 40, fontWeight: 500, letterSpacing: 0.5, lineHeight: 1.05, opacity: born, transform: `translate(-50%,-50%) scale(${lerp(zoom, 3.2, 1)})` }}>
            {word({ color: 'transparent', WebkitTextStroke: `1px rgb(${gv - 4},${gv},${gv + 8})`, opacity: 1 - pop })}
            {word({ position: 'absolute', inset: 0, color: '#fff', opacity: pop, textShadow: flash > 0.01 ? `0 0 ${flash * 16}px rgba(255,255,255,${flash * 0.45})` : 'none' })}
          </div>
        </div>
      </DesignStage>
    </AbsoluteFill>
  );
};
