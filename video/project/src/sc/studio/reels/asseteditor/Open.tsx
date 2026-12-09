// title-demote-to-label, variant B (text-selection highlight sweeps in, then retreats). Kept: reveal 12f blur 12->0 outCubic, selection on 14-24 / off 32-40,
// DEMOTE = 44..64 single inOut(cubic) tween scale 1->0.3 + (960,480)->label pos with the same curve, translate(-(1-dem)*50%,-50%) centring correction,
// transform-origin left centre, content GROW = DEMOTE+12, blocks staggered 0.16t with width 0.35->1 + 28px rise + fade, title hold >=18f before demote.
// Changed: the grey skeleton blocks are 5 real slices of the overview screenshot; label ends left of the content; selection tint = lime 35%; Inter 900.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, clamp, ease, stepFile } from './common';
import { StepPill } from '../../StudioFilm';
import { stepLabel } from './common';

const SC = 0.94, BANDS = 5, GAPB = 10;
const CW = 1440 * SC, LEFT = (1920 - CW) / 2, TOP = 172;
export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const SEL_ON = 14, SEL_OFF = 32, DEMOTE = 44, DEND = DEMOTE + 20, GROW = DEMOTE + 12;
  const rev = ease(f, 0, 12);
  const dem = interpolate(f, [DEMOTE, DEND], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const scale = interpolate(dem, [0, 1], [1, 0.3]);
  const x = interpolate(dem, [0, 1], [960, LEFT]);
  const y = interpolate(dem, [0, 1], [480, 108]);
  const on = ease(f, SEL_ON, SEL_ON + 10, Easing.out(Easing.quad));
  const off = ease(f, SEL_OFF, SEL_OFF + 8, Easing.in(Easing.quad));
  const selLeft = off * 100, selW = Math.max(0, on * 100 - selLeft);
  const growT = interpolate(f, [GROW, GROW + 40], [0, 1], clamp);
  const bandH = 900 / BANDS;
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <div style={{ position: 'absolute', left: LEFT, top: TOP, display: 'flex', flexDirection: 'column', gap: GAPB }}>
        {Array.from({ length: BANDS }, (_, i) => {
          const bt = interpolate(growT, [i * 0.16, i * 0.16 + 0.3], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
          return (
            <div key={i} style={{ opacity: bt, transform: `translateY(${(1 - bt) * 28}px)`, clipPath: `inset(0 ${(1 - (0.35 + 0.65 * bt)) * 100}% 0 0 round 14px)` }}>
              <Crop file={stepFile(1)} x={0} y={i * bandH} w={1440} h={bandH} ow={CW} radius={14} />
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: x, top: y, transform: `translate(${-(1 - dem) * 50}%, -50%) scale(${scale})`, transformOrigin: 'left center', opacity: rev, filter: `blur(${(1 - rev) * 12}px)` }}>
        <div style={{ position: 'relative', fontFamily: BRAND.font, fontWeight: 900, fontSize: 150, color: '#fff', letterSpacing: -3, whiteSpace: 'nowrap', padding: '10px 18px' }}>
          {selW > 0 && <div style={{ position: 'absolute', left: `${selLeft}%`, top: 8, width: `${selW}%`, height: 'calc(100% - 16px)', background: 'rgba(217,255,0,0.35)', borderRadius: 8 }} />}
          <span style={{ position: 'relative' }}>Asset Editor</span>
        </div>
      </div>
      <div style={{ position: 'absolute', right: 60, top: 48, opacity: ease(f, 70, 80) }}><StepPill n={1} label={stepLabel(1)} /></div>
    </AbsoluteFill>
  );
};
