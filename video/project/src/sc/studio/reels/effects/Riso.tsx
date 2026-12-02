// riso-print-hits. A = misregistration-hit (demos/effects/riso-print-hits/RisoMisregistrationHit):
//   8f Easing.in(cubic) slam-in, split on the hit frame into two plates reversed +-(16,7)px, offset = A*cos(2*pi*t/18)*exp(-t/60),
//   hard-cut re-register, 4f scale 1.03->1 pulse, then still.  (Dark skin: plates blend with `lighten` instead of multiply.)
// B = beat-pump (RisoBeatPump): per beat whole page scale 1+0.08*exp(-t/3) (full value on the hit frame, 14f window),
//   title plates split with escalating amplitude and offset = AMP*cos(2*pi*t/6)*exp(-t/3) over 12f, then exact 0; beat dots.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BEAT_INT, BRAND, FPS } from '../../../beat';
import { Shot, ShotSlot, Stage, Title, TITLE_POS } from './common';
import { STU } from './common';

const GHOST = 'grayscale(1) sepia(1) hue-rotate(38deg) saturate(3.2) brightness(1.15)';

export const RisoHit: React.FC<{ step: number }> = ({ step }) => {
  const f = useCurrentFrame();
  const st = STU.steps[step - 1];
  const ENTER = 22, HIT = 30, SNAP = 74; // HIT 30 ~ beat 2, SNAP 74 ~ beat 5
  const split = f >= HIT && f < SNAP;
  const slideX = interpolate(f, [ENTER, HIT], [1400, 0], { easing: Easing.in(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const t = f - HIT;
  const m = split ? Math.cos((2 * Math.PI * t) / 18) * Math.exp(-t / 60) : 0;
  const dx = 16 * m, dy = 7 * m;
  const pulse = f >= SNAP && f < SNAP + 4 ? 1 + 0.03 * (1 - (f - SNAP) / 4) : 1;
  const pillOp = interpolate(f, [HIT, HIT + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Stage>
      {!split && <ShotSlot style={{ transform: `translateX(${slideX}px) scale(${pulse})` }}><Shot file={st.file} /></ShotSlot>}
      {split && (
        <>
          <ShotSlot style={{ transform: `translate(${-dx}px,${dy}px)` }}><Shot file={st.file} ghost style={{ filter: GHOST, opacity: 0.9 }} /></ShotSlot>
          <ShotSlot style={{ transform: `translate(${dx}px,${-dy}px)`, mixBlendMode: 'lighten' }}><Shot file={st.file} /></ShotSlot>
        </>
      )}
      <div style={{ ...TITLE_POS, opacity: pillOp }}><Title n={step} label={st.label} /></div>
    </Stage>
  );
};

const AMP = [5, 8, 12, 18]; // single-plate start offsets, escalating
export const RisoPump: React.FC<{ step: number; hitBeats: number[] }> = ({ step, hitBeats }) => {
  const f = useCurrentFrame();
  const st = STU.steps[step - 1];
  const HITS = hitBeats.map((b) => Math.round(b * BEAT_INT * FPS));
  let bi = -1;
  HITS.forEach((h, i) => { if (f >= h) bi = i; });
  const t = bi >= 0 ? f - HITS[bi] : Infinity;
  const pump = t < 14 ? 1 + 0.08 * Math.exp(-t / 3) : 1;
  const split = t < 12;
  const m = split ? Math.cos((2 * Math.PI * t) / 6) * Math.exp(-t / 3) : 0;
  const dx = bi >= 0 ? AMP[bi] * m : 0, dy = dx * 0.45;
  const inOp = interpolate(f, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  const size = 40;
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${pump})`, transformOrigin: 'center center', opacity: inOp }}>
        <ShotSlot><Shot file={st.file} /></ShotSlot>
        <div style={{ ...TITLE_POS, top: 38 }}>
          {!split ? <Title n={step} label={st.label} size={size} /> : (
            <div style={{ position: 'relative' }}>
              <div style={{ transform: `translate(${-dx}px,${dy}px)` }}><Title n={step} label={st.label} size={size} color="#7f8f12" accent="#7f8f12" fill="rgba(5,7,11,0.9)" /></div>
              <div style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${dx}px,${-dy}px)`, mixBlendMode: 'lighten' }}><Title n={step} label={st.label} size={size} /></div>
            </div>
          )}
        </div>
        <div style={{ position: 'absolute', right: SHOT_R, top: 64, display: 'flex', gap: 34 }}>
          {HITS.map((h, i) => {
            const dt = f - h, on = dt >= 0;
            const s = on && dt < 8 ? 1 + 0.8 * (1 - dt / 8) : 1;
            return <div key={i} style={{ width: 26, height: 26, borderRadius: 13, background: on ? BRAND.lime : '#1d2610', transform: `scale(${s})` }} />;
          })}
        </div>
      </div>
    </Stage>
  );
};
const SHOT_R = 240;
