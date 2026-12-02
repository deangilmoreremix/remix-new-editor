// OPEN: split-flap-title (typography). Airport flip board spelling the studio name, two rows so the tuned 118x156 cells stay full size.
// Kept (all from SplitFlapFlip.tsx): cell 118x156 / perspective 420 / radius 10 / 4px hinge #141412, flap #262624 ink #f4f4f2, 3 flips per cell
// (2 garble -> 1 garble -> target), one flip = 5f with Easing.in(quad) gravity (upper leaf 0 -> -90 dark 1 -> .55, lower leaf 90 -> 0 .55 -> 1),
// stagger 4f left -> right, START 22 (>= 20f of settled garble first), click = 6px sink -> -1.5 overshoot -> 0 over local 15..22f,
// seed-sine garble hash (no Math.random), gap 12, space 52.
// Changed: Inter 900 (brand) instead of Helvetica 800; two rows (LIP SYNC / STUDIO) because 13 cells on one row overflow 1920 at full size;
// background is a dimmed crop of the real app banner (the two portraits) instead of the demo's fake dashboard; lime neon edge on the board.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, Crop, LIME, STUDIO_NAME, cl } from './common';

const ROWS = ['LIP SYNC', 'STUDIO'];
const CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&';
const START = 22, STAGGER = 4, FLIP = 5, NFLIP = 3, CELL_W = 118, CELL_H = 156;
const FLAP_BG = '#262624', FLAP_INK = '#f4f4f2';
const NCELLS = ROWS.join('').replace(/ /g, '').length;
export const OPEN_LAST_LAND = START + (NCELLS - 1) * STAGGER + NFLIP * FLIP + 7; // frame the last cell has fully clicked home
export const openSfx = (): StudioSfx[] => [
  { at: START, src: 'keyboard', vol: 0.28, dur: OPEN_LAST_LAND - START + 6 },
  { at: OPEN_LAST_LAND - 8, src: 'hit-weak', vol: 0.45 },
];

const rnd = (a: number) => { const x = Math.sin(a * 127.3) * 43758.5453; return x - Math.floor(x); };
const garble = (i: number, k: number) => CHARSET[Math.floor(rnd(i * 7.13 + k * 3.71 + 1) * CHARSET.length)];
const F = `${BRAND.font}`;

const Half: React.FC<{ ch: string; part: 'top' | 'bottom' }> = ({ ch, part }) => (
  <div style={{ position: 'absolute', left: 0, top: part === 'top' ? 0 : CELL_H / 2, width: CELL_W, height: CELL_H / 2, overflow: 'hidden', background: FLAP_BG, borderRadius: part === 'top' ? '10px 10px 0 0' : '0 0 10px 10px' }}>
    <div style={{ position: 'absolute', left: 0, top: part === 'top' ? 0 : -CELL_H / 2, width: CELL_W, height: CELL_H, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: F, fontWeight: 900, fontSize: 100, color: FLAP_INK }}>{ch}</div>
  </div>
);

const FlapCell: React.FC<{ target: string; i: number; frame: number }> = ({ target, i, frame }) => {
  const seq = [garble(i, 0), garble(i, 1), garble(i, 2), target];
  const local = frame - (START + i * STAGGER);
  const done = local >= NFLIP * FLIP;
  const clickY = done ? interpolate(local, [15, 17, 19, 22], [0, 6, -1.5, 0], { ...cl, easing: Easing.out(Easing.quad) }) : 0;
  let topCh = seq[0], bottomCh = seq[0];
  let flap: React.ReactNode = null;
  if (done) { topCh = target; bottomCh = target; }
  else if (local > 0) {
    const k = Math.min(NFLIP - 1, Math.floor(local / FLIP));
    const from = seq[k], to = seq[k + 1];
    const p = Easing.in(Easing.quad)((local - k * FLIP) / FLIP);
    topCh = to; bottomCh = from;
    if (p < 0.5) {
      const deg = p * 2 * 90;
      flap = <div style={{ position: 'absolute', inset: 0, transform: `rotateX(${-deg}deg)`, transformOrigin: `center ${CELL_H / 2}px`, backfaceVisibility: 'hidden', filter: `brightness(${1 - p * 2 * 0.45})`, zIndex: 2 }}><Half ch={from} part="top" /></div>;
    } else {
      const deg = 90 - (p - 0.5) * 2 * 90;
      flap = <div style={{ position: 'absolute', inset: 0, transform: `rotateX(${deg}deg)`, transformOrigin: `center ${CELL_H / 2}px`, backfaceVisibility: 'hidden', filter: `brightness(${0.55 + (p - 0.5) * 2 * 0.45})`, zIndex: 2 }}><Half ch={to} part="bottom" /></div>;
    }
  }
  return (
    <div style={{ position: 'relative', width: CELL_W, height: CELL_H, transform: `translateY(${clickY}px)`, perspective: 420, borderRadius: 10, boxShadow: '0 6px 18px rgba(0,0,0,0.3)' }}>
      <Half ch={topCh} part="top" /><Half ch={bottomCh} part="bottom" />{flap}
      <div style={{ position: 'absolute', left: 0, top: CELL_H / 2 - 2, width: CELL_W, height: 4, background: '#141412', zIndex: 3 }} />
    </div>
  );
};

export const OpenTitle: React.FC = () => {
  const frame = useCurrentFrame();
  const bgIn = interpolate(frame, [0, 14], [0, 1], cl);
  const glow = interpolate(frame, [OPEN_LAST_LAND - 6, OPEN_LAST_LAND + 10], [0, 1], cl);
  let idx = 0;
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      {/* the two real portraits of the app banner, dimmed and desaturated so the board owns the frame */}
      <div style={{ position: 'absolute', right: 0, top: 0, opacity: 0.3 * bgIn, filter: 'saturate(0.8)', WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, #000 45%)', maskImage: 'linear-gradient(90deg, transparent 0%, #000 45%)' }}>
        <Crop file="overview" x={780} y={70} w={640} h={215} scale={1.9} />
      </div>
      <div style={{ position: 'absolute', left: 0, bottom: 0, opacity: 0.3 * bgIn, filter: 'saturate(0.8)', WebkitMaskImage: 'linear-gradient(270deg, transparent 0%, #000 45%)', maskImage: 'linear-gradient(270deg, transparent 0%, #000 45%)' }}>
        <Crop file="overview" x={780} y={70} w={640} h={215} scale={1.9} style={{ transform: 'scaleX(-1)' }} />
      </div>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 26 }}>
        <div style={{ padding: 34, borderRadius: 28, background: 'rgba(5,7,11,0.78)', boxShadow: `0 0 0 2px ${LIME}${Math.round(255 * (0.25 + 0.75 * glow)).toString(16).padStart(2, '0')}, 0 0 ${60 * glow}px ${LIME}66`, display: 'flex', flexDirection: 'column', gap: 26, alignItems: 'center' }}>
          {ROWS.map((row, r) => (
            <div key={r} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              {row.split('').map((ch, k) => {
                if (ch === ' ') return <div key={k} style={{ width: 52 }} />;
                const i = idx++;
                return <FlapCell key={k} target={ch} i={i} frame={frame} />;
              })}
            </div>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
export { STUDIO_NAME };
