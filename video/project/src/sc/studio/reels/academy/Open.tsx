// OPEN: split-flap-title (typography). Airport flip board spelling the studio name.
// Kept (all from SplitFlapFlip.tsx): cell 118x156, perspective 420, radius 10, 4px hinge #141412, flap #262624, 3 flips per cell (2 garbled + target, first state garbled and visible
// as the >= 20f establishing still), flip 5f with Easing.in(quad) gravity, upper leaf 0 -> -90 with brightness 1 -> .55 then lower leaf 90 -> 0 .55 -> 1, stagger 4f left to right,
// settle click 6px down -> -1.5 over-shoot -> 0 (local 15 -> 22f, out-quad), garble = seeded sine hash (no Math.random), blank space 52px, gap 12.
// Changed: the board is 3 short rows (SMART / VIDEO / ACADEMY, rows start 6f apart) instead of 1-2 long ones; settled glyphs turn lime (brand) while garble stays #f4f4f2;
// the dimmed backdrop is the real (patched) track hub screenshot at .3 opacity / .8 saturation like the demo's dimmed fake dashboard. Last row settles by f95, still >= 30f before the seam.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Shot, clamp } from './common';
import { SeamA, SeamSpec, shoveA } from './Seam';

const CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&';
const START = 22, STAGGER = 4, FLIP = 5, NFLIP = 3, CELL_W = 118, CELL_H = 156, ROW_DELAY = 6;
const rnd = (a: number) => { const x = Math.sin(a * 127.3) * 43758.5453; return x - Math.floor(x); };
const garble = (i: number, k: number) => CHARSET[Math.floor(rnd(i * 7.13 + k * 3.71 + 1) * CHARSET.length)];
const FLAP_BG = '#262624', FLAP_INK = '#f4f4f2';

const Half: React.FC<{ ch: string; part: 'top' | 'bottom'; ink: string }> = ({ ch, part, ink }) => (
  <div style={{ position: 'absolute', left: 0, top: part === 'top' ? 0 : CELL_H / 2, width: CELL_W, height: CELL_H / 2, overflow: 'hidden', background: FLAP_BG, borderRadius: part === 'top' ? '10px 10px 0 0' : '0 0 10px 10px' }}>
    <div style={{ position: 'absolute', left: 0, top: part === 'top' ? 0 : -CELL_H / 2, width: CELL_W, height: CELL_H, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 100, color: ink }}>{ch}</div>
  </div>
);

const Cell: React.FC<{ target: string; i: number; row: number; frame: number }> = ({ target, i, row, frame }) => {
  const seq = [garble(i + row * 11, 0), garble(i + row * 11, 1), garble(i + row * 11, 2), target];
  const local = frame - (START + row * ROW_DELAY + i * STAGGER);
  const done = local >= NFLIP * FLIP;
  const clickY = done ? interpolate(local, [15, 17, 19, 22], [0, 6, -1.5, 0], { easing: Easing.out(Easing.quad), ...clamp }) : 0;
  let topCh = seq[0], bottomCh = seq[0], ink = FLAP_INK;
  let flap: React.ReactNode = null;
  if (done) { topCh = target; bottomCh = target; ink = BRAND.lime; }
  else if (local > 0) {
    const k = Math.min(NFLIP - 1, Math.floor(local / FLIP));
    const from = seq[k], to = seq[k + 1];
    const p = Easing.in(Easing.quad)((local - k * FLIP) / FLIP);
    topCh = to; bottomCh = from;
    if (k === NFLIP - 1 && p >= 0.5) ink = BRAND.lime;
    const common: React.CSSProperties = { position: 'absolute', inset: 0, transformOrigin: `center ${CELL_H / 2}px`, backfaceVisibility: 'hidden', zIndex: 2 };
    flap = p < 0.5
      ? <div style={{ ...common, transform: `rotateX(${-p * 2 * 90}deg)`, filter: `brightness(${1 - p * 2 * 0.45})` }}><Half ch={from} part="top" ink={FLAP_INK} /></div>
      : <div style={{ ...common, transform: `rotateX(${90 - (p - 0.5) * 2 * 90}deg)`, filter: `brightness(${0.55 + (p - 0.5) * 2 * 0.45})` }}><Half ch={to} part="bottom" ink={k === NFLIP - 1 ? BRAND.lime : FLAP_INK} /></div>;
  }
  return (
    <div style={{ position: 'relative', width: CELL_W, height: CELL_H, transform: `translateY(${clickY}px)`, perspective: 420, borderRadius: 10, boxShadow: '0 6px 18px rgba(0,0,0,0.3)' }}>
      <Half ch={topCh} part="top" ink={ink} /><Half ch={bottomCh} part="bottom" ink={ink} />
      {flap}
      <div style={{ position: 'absolute', left: 0, top: CELL_H / 2 - 2, width: CELL_W, height: 4, background: '#141412', zIndex: 3 }} />
    </div>
  );
};

export const Open: React.FC<{ D: number; seamOut: SeamSpec }> = ({ D, seamOut }) => {
  const f = useCurrentFrame();
  const rows = NAME_ROWS;
  const gOut = f - D + 0.5;
  const shove = seamOut?.kind === 'A' && gOut > -7 ? shoveA(gOut, seamOut.dir) : 0;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translateX(${shove}px)` }}>
        <div style={{ position: 'absolute', left: 240, top: 90, opacity: 0.3, filter: 'saturate(0.8)' }}><Shot file="hub-all-tracks" k={1} /></div>
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 14 }}>
          {rows.map((word, r) => (
            <div key={r} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              {word.split('').map((ch, i) => <Cell key={i} target={ch} i={i} row={r} frame={f} />)}
            </div>
          ))}
        </AbsoluteFill>
      </AbsoluteFill>
      {seamOut?.kind === 'A' ? <SeamA g={gOut} dir={seamOut.dir} file={seamOut.file} /> : null}
    </AbsoluteFill>
  );
};
const NAME_ROWS = ['SMART', 'VIDEO', 'ACADEMY'];
