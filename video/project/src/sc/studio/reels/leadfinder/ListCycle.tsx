// beat-step-list-theme-cycle (fresh protagonist). Demo kept: fixed centre pill, the world (list) steps up one row per beat, snap(t)=1-(1-x)^3.2 in the
// first 6 f of each beat then 12 f still, ONE clock drives list offset + pill/bg rgb cross-mix + squash 1.12->0.97->1, same-lightness dark bg/pill
// pairs, selected = full white / others dim (jump by integer beat, colour by fractional), 30 f pre-roll, >= 30 f final hold, top/bottom feather
// follows bgColor live. Adapted: the list is a real crop of the app's own list (rows = real pixels), beat length = one musical beat (14.757 f),
// dim/bright achieved with two copies of the crop (the bright copy is clipped inside the pill). Pill height follows the real row heights.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Shot, STU, stepFile } from './common';
import { StepPill } from '../../StudioFilm';

export type Row = { c: number; h: number }; // css centre y and height of a row in the 1440x900 shot
export type ListSpec = { x0: number; x1: number; y0: number; y1: number; rows: Row[]; z: number; pillPad?: number };

const BEAT_LEN = 14.757;
const FIRST = 29.5; // pre-roll 2 beats
const THEMES = [
  { pill: '#3b4a0a', bg: '#12160a' },
  { pill: '#1f6b42', bg: '#0c1812' },
  { pill: '#4b3aa0', bg: '#15112b' },
  { pill: '#8f2f45', bg: '#1c0e15' },
  { pill: '#1f4f98', bg: '#0c1526' },
];
const snap = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3.2);
const mix = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)); const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
};

export const ListCycle: React.FC<{ step: number; spec: ListSpec; beats: number; themeOffset?: number; ctxPos?: 'left' | 'right' }> = ({ step, spec, beats, themeOffset = 0 }) => {
  const f = useCurrentFrame();
  const raw = (f - FIRST) / BEAT_LEN;
  const beat = Math.min(beats, Math.max(0, Math.floor(raw) + 1));
  const tIn = beat === 0 ? 1 : snap((f - (FIRST + (beat - 1) * BEAT_LEN)) / 6);
  const stepF = beat === 0 ? 0 : beat - 1 + tIn; // 0..beats-1 continuous
  const th = (i: number) => THEMES[(i + themeOffset) % THEMES.length];
  const prev = th(Math.max(0, beat - 1)), now = th(beat);
  const mt = beat === 0 ? 1 : tIn;
  const pillC = mix(prev.pill, now.pill, mt), bgC = mix(prev.bg, now.bg, mt);
  const pop = beat === 0 ? 1 : (tIn < 0.6 ? 1.12 + (0.97 - 1.12) * (tIn / 0.6) : 0.97 + (1 - 0.97) * ((tIn - 0.6) / 0.4));
  const i0 = Math.min(spec.rows.length - 1, Math.floor(stepF)), i1 = Math.min(spec.rows.length - 1, i0 + 1), fr = stepF - Math.floor(stepF);
  const cY = spec.rows[i0].c + (spec.rows[i1].c - spec.rows[i0].c) * fr;
  const rH = spec.rows[i0].h + (spec.rows[i1].h - spec.rows[i0].h) * fr;
  const z = spec.z, pad = spec.pillPad ?? 10;
  // right-hand viewport
  const VW = (spec.x1 - spec.x0) * z + 60, VH = 840, VL = 1920 - 70 - VW, VT = 120;
  const pillH = rH * z + pad * 2, pillW = VW;
  const entry = Math.min(1, f / 12); const eo = 1 - Math.pow(1 - entry, 3);
  // list layer: rows clipped to [y0,y1]; origin so that css y=cY sits at viewport centre
  const layer = (clipTop: number, clipH: number, offsetY: number) => (
    <div style={{ position: 'absolute', left: 30, top: offsetY, width: (spec.x1 - spec.x0) * z, height: (spec.y1 - spec.y0) * z, overflow: 'hidden' }}>
      <div style={{ zoom: z, width: spec.x1 - spec.x0, height: spec.y1 - spec.y0, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: -spec.x0, top: -spec.y0 }}><Shot file={stepFile(step)} /></div>
      </div>
    </div>
  );
  const listTop = VH / 2 - (cY - spec.y0) * z; // top of the clipped list inside the viewport
  const ctxS = 0.58;
  return (
    <AbsoluteFill style={{ background: bgC, fontFamily: BRAND.font, overflow: 'hidden' }}>
      {/* context: the full real screenshot, small, with its lime highlight */}
      <div style={{ position: 'absolute', left: 70, top: 270, width: 1440 * ctxS, height: 900 * ctxS, borderRadius: 20, overflow: 'hidden', border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, opacity: eo, transform: `translateY(${(1 - eo) * 24}px)` }}>
        <div style={{ zoom: ctxS, width: 1440, height: 900 }}><Shot file={stepFile(step)} /></div>
      </div>
      <div style={{ position: 'absolute', left: 70, top: 120, opacity: eo }}><StepPill n={step} label={STU.steps[step - 1].label} /></div>
      {/* list viewport */}
      <div style={{ position: 'absolute', left: VL, top: VT, width: VW, height: VH, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: VW / 2 - pillW / 2, top: VH / 2 - pillH / 2, width: pillW, height: pillH, borderRadius: Math.min(pillH / 2, 40), background: pillC, transform: `scale(${pop})`, boxShadow: '0 14px 40px rgba(0,0,0,.35)', outline: `3px solid ${BRAND.lime}`, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: -(VW / 2 - pillW / 2), top: -(VH / 2 - pillH / 2) }}>
            <div style={{ position: 'absolute', left: 0, top: listTop, width: VW, mixBlendMode: 'lighten', filter: 'brightness(1.9) contrast(1.15)' }}>{layer(0, 0, 0)}</div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: 0, top: listTop, width: VW, opacity: 0.36, mixBlendMode: 'lighten', clipPath: undefined }}>{layer(0, 0, 0)}</div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 230, background: `linear-gradient(${bgC}, transparent)` }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 230, background: `linear-gradient(transparent, ${bgC})` }} />
      </div>
    </AbsoluteFill>
  );
};
