// CHAPTER 3 (Preview): panel-grid-moves C (comic-panel-split), mirrored form: seams lean the other way (top-left to bottom-right),
// the camera positions are three close-ups of the previewed image (headline, brush swirl, figure), and the RIGHT panel's slanted edge eats the screen
// while the figure lands centred. Kept: 12deg seams drawn as 16px ink + 10px core, 2f stagger, 3f pop (scale 1.06->1, 0.3 dark pulse),
// 18f hold push (+3 / +5.5 / +8 %), 12f out-cubic expansion, >= 36f still. Then shot-transitions C (focus handoff): A blur 0->8 + fade + drift 60,
// B refocus 8->0 starting 2f later, counter drift, 16f windows.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { LIME, Page, Pill, ShotAt, Stage, cl, oc } from './common';

const SPLIT = beatF(2), POP = 3, STAG = 2, HOLD_END = SPLIT + 25, EXP_END = HOLD_END + 12;
const BASES = [1.45, 1.45, 1.45];
const CAM: [number, number][] = [[520, 500], [1040, 400], [720, 400]]; // css px on the preview screenshot: headline, swirl, figure
export const ch3Sfx = (D: number): StudioSfx[] => [
  { at: SPLIT, src: 'click-camera', vol: 0.3 }, { at: SPLIT + 2, src: 'click-camera', vol: 0.3 }, { at: SPLIT + 4, src: 'click-camera', vol: 0.3 },
  { at: HOLD_END, src: 'sweep-short', vol: 0.3 }, { at: D - 36, src: 'air-woosh-quick', vol: 0.25 },
];

export const Ch3: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const b = beatF;
  const H0 = D - 43; // focus-handoff clock: A out 24-40, B in 26-42
  const R = f - H0;
  if (R >= 24) {
    const aOut = interpolate(R, [24, 40], [0, 1], { ...cl, easing: Easing.bezier(0.45, 0, 0.3, 1) });
    const bIn = interpolate(R, [26, 42], [0, 1], { ...cl, easing: Easing.bezier(0.3, 0, 0.2, 1) });
    return (
      <Stage>
        <div style={{ position: 'absolute', inset: 0, opacity: 1 - aOut, filter: `blur(${aOut * 8}px)`, transform: `translateX(${-aOut * 60}px)` }}><Page file="preview" /><Pill i={2} /></div>
        <div style={{ position: 'absolute', inset: 0, opacity: bIn, filter: `blur(${(1 - bIn) * 8}px)`, transform: `translateX(${(1 - bIn) * -50}px)` }}><Page file="upload" /></div>
      </Stage>
    );
  }
  if (f < SPLIT || f >= b(7)) return <Stage><Page file="preview" /><Pill i={2} /></Stage>;
  const push = interpolate(f, [SPLIT + 2 * STAG + POP, HOLD_END], [0, 1], cl);
  const ex = interpolate(f, [HOLD_END, EXP_END], [0, 1], { ...cl, easing: oc });
  const e3Top = 1180 + ex * (-240 - 1180), e3Bot = e3Top + 230;
  const panels = [
    { clip: 'polygon(0px 0px, 515px 0px, 745px 1080px, 0px 1080px)', cx: 315, k: 0, grow: 0.03, z: 1 },
    { clip: 'polygon(525px 0px, 1170px 0px, 1400px 1080px, 755px 1080px)', cx: 962, k: 1, grow: 0.055, z: 1 },
    { clip: `polygon(${e3Top}px 0px, 1920px 0px, 1920px 1080px, ${e3Bot}px 1080px)`, cx: 1607, k: 2, grow: 0.08 * (1 - ex), z: 3 },
  ];
  const seam1 = Math.min(interpolate(f, [SPLIT + STAG, SPLIT + STAG + 2], [0, 1], cl), interpolate(f, [HOLD_END, HOLD_END + 3], [1, 0], cl));
  const seam2 = Math.min(interpolate(f, [SPLIT + 2 * STAG, SPLIT + 2 * STAG + 2], [0, 1], cl), interpolate(f, [EXP_END - 4, EXP_END], [1, 0], cl));
  return (
    <Stage>
      {panels.map((p, k) => {
        const start = SPLIT + k * STAG;
        if (f < start) return null;
        const pop = interpolate(f, [start, start + POP], [0, 1], { ...cl, easing: oc });
        const pulse = 0.3 * (1 - pop);
        const tx = k === 2 ? 1607 + ex * (960 - 1607) : p.cx;
        const s = 1.2 * (BASES[k] + push * p.grow);
        return (
          <div key={k} style={{ position: 'absolute', inset: 0, zIndex: p.z, clipPath: p.clip, transform: `scale(${1.06 - 0.06 * pop})`, transformOrigin: `${p.cx}px 540px` }}>
            <Stage><ShotAt file="preview" s={s} cx={CAM[k][0]} cy={CAM[k][1]} tx={tx} ty={540} /></Stage>
            {pulse > 0.005 && <div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${pulse})` }} />}
          </div>
        );
      })}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, zIndex: 5, pointerEvents: 'none' }}>
        {seam1 > 0.005 && <g opacity={seam1}><line x1={513} y1={-10} x2={747} y2={1090} stroke="#05070b" strokeWidth={16} /><line x1={513} y1={-10} x2={747} y2={1090} stroke={LIME} strokeWidth={10} /></g>}
        {seam2 > 0.005 && <g opacity={seam2}><line x1={e3Top - 5} y1={-10} x2={e3Bot - 5} y2={1090} stroke="#05070b" strokeWidth={16} /><line x1={e3Top - 5} y1={-10} x2={e3Bot - 5} y2={1090} stroke={LIME} strokeWidth={10} /></g>}
      </svg>
      <Pill i={2} />
    </Stage>
  );
};
