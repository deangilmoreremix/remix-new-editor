// autolayout-gap-dial (interaction) with the two real 5 s result clips as the blocks. Kept (tuned): gap 12 -> 110 over 38f inOut-cubic (GROW 14 -> 52), hold 14f,
// return spring(damping 9, stiffness 80, mass 1.1) that overshoots below the start and settles, badge value = round(gap/2)*2, tick pulse 1 + .10|sin|,
// everything derived from ONE gap (positions re-centred, measure line = gap, badge pinned to the seam centre), selection box spring in at f2 with 8 handles,
// 62px extension lines, measure line at block bottom + 56, unequal block widths, badge/annotations fade in 8-16f.
// Changed: grey link blocks -> clip tiles (alternating the two result clips, 5 tiles); the demo's big GAP readout is dropped (no invented copy); dial runs from f16 so both clips
// (5 s) play from chapter start; ink -> lime/near-black; the faded final screenshot (export) sits behind as the result backdrop.
import React from 'react';
import { AbsoluteFill, Easing, Freeze, interpolate, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { STEPS, Shot, clamp } from './common';
import { studioById } from '../../data';

const WIDTHS = [250, 205, 290, 230, 270];
const H = 380, ROW_Y = 520, GMIN = 12, GMAX = 110, D = 16;
const GROW0 = 14 + D, GROW1 = 52 + D, HOLD = 66 + D;
const RES = studioById('workbench').results;
const POS = ['50% 50%', '50% 30%', '50% 60%', '50% 40%', '50% 55%'];

const Tile: React.FC<{ i: number; f: number }> = ({ i, f }) => (
  <Freeze frame={Math.min(f, 148)}><ResultClip name={RES[i % 2]} style={{ width: '100%', height: '100%', objectPosition: POS[i] }} /></Freeze>
);

export const Result: React.FC = () => {
  const f = useCurrentFrame();
  let gap: number;
  if (f < HOLD) gap = interpolate(f, [GROW0, GROW1], [GMIN, GMAX], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  else { const s = spring({ frame: f - HOLD, fps: 30, config: { damping: 9, stiffness: 80, mass: 1.1 } }); gap = GMAX + (GMIN - GMAX) * s; }
  const shown = Math.round(gap / 2) * 2;
  const total = WIDTHS.reduce((a, b) => a + b, 0) + gap * (WIDTHS.length - 1);
  const startX = (1920 - total) / 2;
  const xs: number[] = []; let acc = startX;
  for (const w of WIDTHS) { xs.push(acc); acc += w + gap; }
  const selIn = spring({ frame: f - 2 - D, fps: 30, config: { damping: 14, stiffness: 130 } });
  const tick = f >= GROW0 && f < HOLD + 40 ? 1 + 0.1 * Math.abs(Math.sin(f * 0.9)) : 1;
  const ann = interpolate(f, [8 + D, 16 + D], [0, 1], clamp);
  const pad = 26;
  const pillOp = interpolate(f, [4, 14], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, transformOrigin: '0 0', transform: 'translate(0,-60px) scale(1.3333)', filter: 'blur(5px)', opacity: 0.9 }}><Shot file="export-video" dim={0.22} /></div>
      <div style={{ position: 'absolute', left: startX - pad, top: ROW_Y - H / 2 - pad, width: total + pad * 2, height: H + pad * 2, border: `3px solid ${BRAND.lime}`, borderRadius: 8, opacity: selIn, boxSizing: 'border-box', boxShadow: `0 0 28px ${BRAND.lime}44` }}>
        {[[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]].map(([hx, hy], i) => (
          <div key={i} style={{ position: 'absolute', left: `${hx * 100}%`, top: `${hy * 100}%`, width: 16, height: 16, marginLeft: -8, marginTop: -8, background: '#fff', border: `3px solid ${BRAND.lime}`, borderRadius: 3, boxSizing: 'border-box' }} />
        ))}
      </div>
      {WIDTHS.map((w, i) => (
        <div key={i} style={{ position: 'absolute', left: xs[i], top: ROW_Y - H / 2, width: w, height: H, borderRadius: 18, overflow: 'hidden', border: `2px solid ${BRAND.lime}99`, boxShadow: `0 0 26px ${BRAND.lime}33, 0 12px 30px rgba(0,0,0,.5)`, boxSizing: 'border-box', background: '#000' }}><Tile i={i} f={f} /></div>
      ))}
      {xs.slice(0, -1).map((x, i) => {
        const gx = x + WIDTHS[i], cy = ROW_Y + H / 2 + 56;
        return (
          <div key={i} style={{ position: 'absolute', left: 0, top: 0, opacity: ann }}>
            <div style={{ position: 'absolute', left: gx - 1.5, top: ROW_Y + H / 2 + 6, width: 3, height: 62, background: '#fff', opacity: 0.55 }} />
            <div style={{ position: 'absolute', left: gx + gap - 1.5, top: ROW_Y + H / 2 + 6, width: 3, height: 62, background: '#fff', opacity: 0.55 }} />
            <div style={{ position: 'absolute', left: gx, top: cy - 1.5, width: gap, height: 3, background: BRAND.lime }} />
            <div style={{ position: 'absolute', left: gx + gap / 2, top: cy + 18, transform: `translateX(-50%) scale(${tick})`, padding: '5px 14px', borderRadius: 10, background: BRAND.lime, color: '#05070b', fontFamily: BRAND.font, fontWeight: 900, fontSize: 24, fontVariantNumeric: 'tabular-nums' }}>{shown}</div>
          </div>
        );
      })}
      <div style={{ position: 'absolute', top: 12, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: pillOp }}>
        <div style={{ padding: '12px 34px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>Result</div>
      </div>
    </AbsoluteFill>
  );
};
void STEPS;
