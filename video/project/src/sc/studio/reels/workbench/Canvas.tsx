// canvas-materialize-moves,式 A panel-to-canvas (row -> card) on the real step frames. Kept (tuned): pre-select pops at 12/22/32 (spring damping 10 / stiffness 260),
// press at 46, take-offs staggered 54/60/66, flight spring(damping 16, stiffness 60, 34f) on a quadratic bezier whose midpoint lifts 170px, row 10px radius -> card 18px,
// rowOp dies by u~0.45 and cardOp rises after it (never both), landing tilt of +-2 deg (-2 / 1.5 / 2), source slot collapses to a dashed outline (never a full copy).
// Changed: panel rows / canvas cards = crops of the real screenshot (real clips / thumbnails / buttons) flying onto the real preview canvas; grey placeholder rows,
// checkbox ticks -> lime ring pops; cursor = lime arrow. Card form adds a plain dark foot (no text).
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Pill, Shot, Stage, clamp, stepFile, TRACK, PANEL, LIB } from './common';
import { Easing } from 'remotion';

type Fly = { sx: number; sy: number; sw: number; sh: number; k: number; tx: number; ty: number; rot: number; slotW?: number; c?: string };
const CHECK = [12, 22, 32], BUTTON = 46, FLY = [54, 60, 66], FOOT = 26;
const SETS: Record<number, { fly: Fly[]; slot: string; from: [number, number] }> = {
  1: { slot: TRACK, from: [700, 520], fly: [
    { sx: 346, sy: 708, sw: 124, sh: 48, k: 1.7, tx: 492, ty: 322, rot: -2 },
    { sx: 319, sy: 765, sw: 142, sh: 46, k: 1.6, tx: 716, ty: 398, rot: 1.5, slotW: 351 },
    { sx: 671, sy: 765, sw: 150, sh: 46, k: 1.6, tx: 486, ty: 468, rot: 2, slotW: 251 }] },
  2: { slot: PANEL, from: [700, 520], fly: [
    { sx: 78, sy: 370, sw: 97, sh: 91, k: 1.5, tx: 492, ty: 330, rot: -2, c: LIB },
    { sx: 184, sy: 370, sw: 97, sh: 91, k: 1.5, tx: 652, ty: 352, rot: 1.5, c: LIB },
    { sx: 78, sy: 469, sw: 97, sh: 76, k: 1.5, tx: 806, ty: 340, rot: 2, c: LIB }] },
  3: { slot: PANEL, from: [700, 520], fly: [
    { sx: 78, sy: 342, sw: 203, sh: 103, k: 1.3, tx: 490, ty: 322, rot: -2, c: LIB },
    { sx: 618, sy: 237, sw: 92, sh: 36, k: 2.0, tx: 768, ty: 338, rot: 1.5 },
    { sx: 358, sy: 639, sw: 82, sh: 36, k: 2.0, tx: 768, ty: 448, rot: 2 }] },
};

const Flyer: React.FC<{ n: number; i: number; f: number; file: string }> = ({ n, i, f, file }) => {
  const d = SETS[n].fly[i];
  const t0 = FLY[i];
  if (f < t0) return null;
  const u = spring({ frame: f - t0, fps: 30, config: { damping: 16, stiffness: 60 }, durationInFrames: 34 });
  const cw = d.sw * d.k, ch = d.sh * d.k + FOOT;
  const mx = (d.sx + d.tx) / 2, my = Math.min(d.sy, d.ty) - 170;
  const x = (1 - u) * (1 - u) * d.sx + 2 * (1 - u) * u * mx + u * u * d.tx;
  const y = (1 - u) * (1 - u) * d.sy + 2 * (1 - u) * u * my + u * u * d.ty;
  const w = d.sw + (cw - d.sw) * u, h = d.sh + (ch - d.sh) * u;
  const rowOp = Math.max(0, 1 - u * 2.2), cardOp = Math.max(0, Math.min(1, (u - 0.45) / 0.55));
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: 10 + 8 * u, overflow: 'hidden', transform: `rotate(${d.rot * u}deg)`, background: PANEL, border: `2px solid ${BRAND.lime}`, boxSizing: 'border-box', boxShadow: `0 ${10 + 14 * u}px ${24 + 20 * u}px rgba(0,0,0,.55), 0 0 ${10 + 16 * u}px ${BRAND.lime}66`, zIndex: 10 + i }}>
      <div style={{ position: 'absolute', inset: 0, opacity: rowOp, overflow: 'hidden' }}><div style={{ position: 'absolute', left: -d.sx - 2, top: -d.sy - 2 }}><Shot file={file} /></div></div>
      <div style={{ position: 'absolute', inset: 0, opacity: cardOp, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: cw, height: d.sh * d.k, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, transformOrigin: '0 0', transform: `scale(${d.k}) translate(${-d.sx}px, ${-d.sy}px)` }}><Shot file={file} /></div>
        </div>
        <div style={{ position: 'absolute', left: 12, bottom: 9, width: '38%', height: 6, borderRadius: 3, background: BRAND.lime, opacity: 0.85 }} />
      </div>
    </div>
  );
};

export const Canvas: React.FC<{ n: number }> = ({ n }) => {
  const f = useCurrentFrame();
  const set = SETS[n];
  const file = stepFile(n);
  const z = interpolate(f, [0, 60, 130], [1, 1, 1.06], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const press = interpolate(f, [BUTTON, BUTTON + 3, BUTTON + 8], [1, 0.78, 1], clamp);
  // cursor visits the three rows (12/22/32), then moves to the canvas and presses (46)
  const pts: [number, number][] = [set.from, ...set.fly.map((d) => [d.sx + d.sw / 2, d.sy + d.sh / 2] as [number, number]), [716, 440]];
  const times = [0, ...CHECK, BUTTON - 4];
  const cx = interpolate(f, times.concat(1000).slice(0, 5), pts.map((p) => p[0]).slice(0, 5), { ...clamp, easing: Easing.inOut(Easing.quad) });
  const cy = interpolate(f, times.slice(0, 5), pts.map((p) => p[1]).slice(0, 5), { ...clamp, easing: Easing.inOut(Easing.quad) });
  const curOp = interpolate(f, [60, 74], [1, 0], clamp);
  return (
    <AbsoluteFill>
      <Stage file={file} cam={{ cx: 720, cy: 450, z }}>
        {set.fly.map((d, i) => {
          const pop = spring({ frame: f - CHECK[i], fps: 30, config: { damping: 10, stiffness: 260 } });
          const flown = f >= FLY[i];
          return (
            <React.Fragment key={i}>
              {flown ? <div style={{ position: 'absolute', left: d.sx - 2, top: d.sy - 2, width: (d.slotW ?? d.sw) + 4, height: d.sh + 4, background: d.c ?? set.slot, border: `2px dashed ${BRAND.lime}66`, borderRadius: 10, boxSizing: 'border-box' }} /> : null}
              {f >= CHECK[i] && !flown ? <div style={{ position: 'absolute', left: d.sx - 4, top: d.sy - 4, width: d.sw + 8, height: d.sh + 8, border: `3px solid ${BRAND.lime}`, borderRadius: 10, boxSizing: 'border-box', boxShadow: `0 0 14px ${BRAND.lime}`, transform: `scale(${0.8 + 0.2 * Math.min(pop, 1.15)})` }} /> : null}
            </React.Fragment>
          );
        })}
        {set.fly.map((_, i) => <Flyer key={i} n={n} i={i} f={f} file={file} />)}
        <svg width={34} height={38} viewBox="0 0 20 22" style={{ position: 'absolute', left: cx, top: cy, transform: `scale(${press})`, transformOrigin: '2px 1px', opacity: curOp, zIndex: 40, overflow: 'visible' }}>
          <path d="M2 1 L2 17 L6.5 13.2 L9.4 20 L12.4 18.7 L9.5 12 L15 11.6 Z" fill={BRAND.lime} stroke="#05070b" strokeWidth="1.4" />
        </svg>
      </Stage>
      <Pill n={n} f={f} />
    </AbsoluteFill>
  );
};
