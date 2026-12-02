// line-boil (typography). Ported from demos/effects/line-boil: SVG filter feTurbulence(fractalNoise, 0.015, 2 oct,
// seed = floor(f/3)) + feDisplacementMap scale 8 on the title + outline layer only; the filter/defs are mounted ONLY
// during the boil window (conditional mount) so the end is truly still. Host = step title + neon frame (never the page).
import React, { useId } from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Shot, ShotSlot, Stage, Title, STU, SHOT_L, SHOT_T, TITLE_POS } from './common';

export const BoilChapter: React.FC<{ step: number; on: number; off: number; push?: { cx: number; cy: number; to: number } }> = ({ step, on, off, push }) => {
  const f = useCurrentFrame();
  const uid = `boil-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const st = STU.steps[step - 1];
  const boiling = f >= on && f < off;
  const seed = Math.floor(f / 3);
  const inOp = interpolate(f, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  const inS = interpolate(f, [0, 12], [1.03, 1], { extrapolateRight: 'clamp' });
  const pz = push ? 1 + (push.to - 1) * interpolate(f, [on, off], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;
  return (
    <Stage>
      {boiling && (
        <svg width={0} height={0} style={{ position: 'absolute' }}>
          <defs>
            <filter id={uid} x="-15%" y="-15%" width="130%" height="130%">
              <feTurbulence type="fractalNoise" baseFrequency={0.015} numOctaves={2} seed={seed} result="noise" />
              <feDisplacementMap in="SourceGraphic" in2="noise" scale={8} xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </defs>
        </svg>
      )}
      <div style={{ position: 'absolute', inset: 0, opacity: inOp, transform: `scale(${inS * pz})`, transformOrigin: push ? `${push.cx}px ${push.cy}px` : 'center center' }}>
        <ShotSlot><Shot file={st.file} /></ShotSlot>
        <div style={{ position: 'absolute', left: SHOT_L - 14, top: SHOT_T - 14, width: 1440 + 28, height: 900 + 28, borderRadius: 30, border: `4px solid ${BRAND.lime}`, boxShadow: `0 0 26px ${BRAND.lime}66`, boxSizing: 'border-box', filter: boiling ? `url(#${uid})` : undefined }} />
      </div>
      <div style={{ ...TITLE_POS, top: 14, opacity: inOp, filter: boiling ? `url(#${uid})` : undefined }}><Title n={step} label={st.label} size={46} /></div>
    </Stage>
  );
};
