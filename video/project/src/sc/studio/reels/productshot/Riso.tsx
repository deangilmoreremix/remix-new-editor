// riso-print-hits (effects, REUSED in a different form). The first reels ran A on the full page and B as a whole-page pump. Here:
//  Stamp  = A (RisoMisregistrationHit) on small real crops "stamped" over a dimmed full page, one or two stamps, from alternating sides;
//  Loupe  = B (RisoBeatPump) where every beat HARD-CUTS the loupe to a new crop of the same screenshot while page+loupe pump and the plates split with escalating amplitude.
// Kept: A: 8f Easing.in(cubic) slam-in, plates split on the hit frame, offset = A*cos(2pi*t/18)*exp(-t/60) with A=(16,7)px reversed on the 2 plates, hard-cut re-register at SNAP, 4f scale 1.03->1 pulse, then true stillness.
//       B: scale = 1 + .08*exp(-t/3) (full on the hit frame, 14f window), plates AMP 4/7/11/16 (here 5/8/12/18) * cos(2pi*t/6) * exp(-t/3) over 12f then exact 0, beat dots, >= 24f hold after the last beat.
// Changed: dark skin (plates: lime-tinted ghost + real crop blended with `lighten`), crops instead of the page, dimmed page as backdrop, hit frames on whole beats.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../../beat';
import { BG, ChapterPill, Crop, LIME, STEPS, Shot, cl, neon } from './common';

const GHOST = 'grayscale(1) sepia(1) hue-rotate(38deg) saturate(3.2) brightness(1.15)';
export type CropAt = { x: number; y: number; w: number; h: number; k: number };

const Backdrop: React.FC<{ file: string; dim?: number }> = ({ file, dim = 0.3 }) => (
  <div style={{ position: 'absolute', left: 96, top: 0, filter: `brightness(${dim})` }}><Shot file={file} k={1.2} /></div>
);

const Plates: React.FC<{ file: string; c: CropAt; dx: number; dy: number; split: boolean; r?: number }> = ({ file, c, dx, dy, split, r = 14 }) => {
  const w = c.w * c.k, h = c.h * c.k;
  const base: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: w, height: h };
  return (
    <div style={{ position: 'relative', width: w, height: h }}>
      {!split && <div style={{ ...base, boxShadow: neon(0.45), borderRadius: r, overflow: 'hidden' }}><Crop file={file} {...c} /></div>}
      {split && (
        <>
          <div style={{ ...base, transform: `translate(${-dx}px,${dy}px)`, filter: GHOST, opacity: 0.9, borderRadius: r, overflow: 'hidden' }}><Crop file={file} {...c} /></div>
          <div style={{ ...base, transform: `translate(${dx}px,${-dy}px)`, mixBlendMode: 'lighten', borderRadius: r, overflow: 'hidden', boxShadow: `0 0 0 4px ${LIME}` }}><Crop file={file} {...c} /></div>
        </>
      )}
    </div>
  );
};

export type Stamp = { c: CropAt; cx: number; cy: number; from: 'l' | 'r'; hit: number };
export const RisoStamp: React.FC<{ step: number; stamps: Stamp[] }> = ({ step, stamps }) => {
  const f = useCurrentFrame();
  const file = STEPS[step - 1].file;
  const fadeIn = interpolate(f, [0, 8], [0, 1], cl);
  return (
    <div style={{ position: 'absolute', inset: 0, background: BG, overflow: 'hidden' }}>
      <div style={{ opacity: fadeIn }}><Backdrop file={file} /></div>
      {stamps.map((s, i) => {
        const HIT = s.hit, SNAP = HIT + 44;
        const split = f >= HIT && f < SNAP;
        const slide = interpolate(f, [HIT - 8, HIT], [s.from === 'l' ? -1500 : 1500, 0], { easing: Easing.in(Easing.cubic), ...cl });
        const t = f - HIT;
        const m = split ? Math.cos((2 * Math.PI * t) / 18) * Math.exp(-t / 60) : 0;
        const pulse = f >= SNAP && f < SNAP + 4 ? 1 + 0.03 * (1 - (f - SNAP) / 4) : 1;
        const w = s.c.w * s.c.k, h = s.c.h * s.c.k;
        return (
          <div key={i} style={{ position: 'absolute', left: s.cx - w / 2, top: s.cy - h / 2, transform: `translateX(${f < HIT ? slide : 0}px) scale(${pulse})`, opacity: f < HIT - 8 ? 0 : 1 }}>
            <Plates file={file} c={s.c} dx={16 * m} dy={7 * m} split={split} />
          </div>
        );
      })}
      <ChapterPill n={step} at={stamps[0].hit} />
    </div>
  );
};

const AMP = [5, 8, 12, 18];
export const RisoLoupe: React.FC<{ step: number; crops: CropAt[]; beats: number[]; cx?: number; cy?: number }> = ({ step, crops, beats, cx = 960, cy = 540 }) => {
  const f = useCurrentFrame();
  const file = STEPS[step - 1].file;
  const HITS = beats.map((b) => beatF(b));
  let bi = -1;
  HITS.forEach((h, i) => { if (f >= h) bi = i; });
  const t = bi >= 0 ? f - HITS[bi] : Infinity;
  const pump = t < 14 ? 1 + 0.08 * Math.exp(-t / 3) : 1;
  const split = t < 12;
  const m = split ? Math.cos((2 * Math.PI * t) / 6) * Math.exp(-t / 3) : 0;
  const dx = bi >= 0 ? AMP[bi] * m : 0, dy = dx * 0.45;
  const c = crops[Math.max(0, bi)];
  const w = c.w * c.k, h = c.h * c.k;
  const inOp = interpolate(f, [0, 10], [0, 1], cl);
  return (
    <div style={{ position: 'absolute', inset: 0, background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${pump})`, transformOrigin: '50% 50%', opacity: inOp }}>
        <Backdrop file={file} />
        <div style={{ position: 'absolute', left: cx - w / 2, top: cy - h / 2 }}><Plates file={file} c={c} dx={dx} dy={dy} split={split && bi >= 0} /></div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 1000, display: 'flex', justifyContent: 'center', gap: 60 }}>
          {HITS.map((hh, i) => {
            const dt = f - hh, on = dt >= 0, s = on && dt < 8 ? 1 + 0.8 * (1 - dt / 8) : 1;
            return <div key={i} style={{ width: 22, height: 22, borderRadius: 11, background: on ? LIME : 'rgba(255,255,255,0.18)', transform: `scale(${s})` }} />;
          })}
        </div>
      </div>
      <ChapterPill n={step} at={4} />
    </div>
  );
};
