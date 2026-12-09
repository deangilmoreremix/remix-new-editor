// brace-expand (typography) ported from demos/typography/brace-expand/BraceExpand.tsx (design 480x270 -> 1920x1080 = x4).
// Kept (all tuned): braces hard-cut on at t>=0.07 at 44px-equivalent, outBack open over t 0.13-0.34, sc = lerp(ex, 0.6, 1) shared by braces and text,
// x = HALF*ex*sc, clip width = max(0, 2x - 34*4) bound strictly to the brace gap, letterSpacing 1 -> 2.6 (x4) over t 0.42-0.62 inOutQuad, abs-positioned
// children on a zero-size centre anchor (no flex). Timeline 114f.
// Changed: title = studio name; HALF 148 -> 160 (x4 = 640) and font 38 -> 29 (x4 = 116) because "Image to Image" is longer than the demo's placeholder
// (the card's own pitfall); real dimmed screenshot behind instead of a flat fill.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { Backdrop, NAME, stepFile } from './common';

const S = 4, HALF = 160 * S;
const FONT = BRAND.font;

const Brace: React.FC<{ ch: string; x: number; sc: number; on: number }> = ({ ch, x, sc, on }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, fontWeight: 900, fontSize: 44 * S, fontFamily: FONT, color: BRAND.lime, textShadow: `0 0 40px ${BRAND.lime}88`, transform: `translate(-50%,-50%) translateX(${x}px) scale(${sc})`, opacity: on }}>{ch}</div>
);

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 114);
  const on = t >= 0.07 ? 1 : 0;
  const ex = seg(t, 0.13, 0.34, E.outBack);
  const sc = lerp(ex, 0.6, 1);
  const x = HALF * ex * sc;
  const ls = lerp(seg(t, 0.42, 0.62, E.inOutQuad), 1, 2.6) * S;
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <Backdrop file={stepFile(1)} op={interpolate(f, [0, 40], [0, 0.22], { extrapolateRight: 'clamp' })} />
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }}>
        <div style={{ position: 'absolute', left: 0, top: 0, transform: 'translate(-50%,-50%)', overflow: 'hidden', height: 60 * S, display: 'flex', alignItems: 'center', justifyContent: 'center', width: Math.max(0, x * 2 - 34 * S), opacity: on }}>
          <div style={{ fontWeight: 900, fontSize: 29 * S, fontFamily: FONT, color: '#fff', whiteSpace: 'nowrap', letterSpacing: `${ls}px`, transform: `scale(${sc})` }}>{NAME}</div>
        </div>
        <Brace ch="{" x={-x} sc={sc} on={on} />
        <Brace ch="}" x={x} sc={sc} on={on} />
      </div>
    </AbsoluteFill>
  );
};
