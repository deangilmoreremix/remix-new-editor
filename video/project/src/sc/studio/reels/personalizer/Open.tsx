// icon-field-colorize (opening), port of demos/opening/icon-field-colorize/IconFieldColorize.tsx.
// Kept: 17x10 field, CELL 110, ICON 44, half-cell row offset, mulberry32(20260718), 10 appear batches (4 f apart + <=3 f jitter, 8 f fade,
// 0.55->1.07->1 pop), 4 colour waves, 3 f flip with 1.22x sine pop, 16 solid icon shapes, grey -> colour is a travelling wave never a hard flip.
// Changed (other form than the Character reel): the waves sweep RIGHT -> LEFT by column (cols 0.85 f + row tilt 0.3 f + <=1.5 f jitter) so the end state is four
// VERTICAL bands, palette emerald / lime / white / sky; waves start at 56/64/72/80 so the name holds still well over 30 f.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, seg } from '../../../Motion';
import { studioById } from '../../data';
import type { StudioSfx } from '../../StudioFilm';

const mulberry32 = (a: number) => () => {
  let t = (a += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const H = BRAND.bg;
const SHAPES: ((c: string) => React.ReactNode)[] = [
  (c) => <path fill={c} d="M12 21s-7.5-4.7-9.6-9C.9 8.7 2.7 5 6.2 5c2 0 3.3 1 4 2.1h3.6C14.5 6 15.8 5 17.8 5c3.5 0 5.3 3.7 3.8 7-2.1 4.3-9.6 9-9.6 9z" transform="scale(0.92) translate(1,0)" />,
  (c) => <path fill={c} d="M12 2l2.7 6.3 6.8.5-5.2 4.4 1.6 6.6L12 16.2 6.1 19.8l1.6-6.6L2.5 8.8l6.8-.5z" />,
  (c) => <path fill={c} d="M13 2L4 14h6l-1 8 9-12h-6z" />,
  (c) => <circle fill={c} cx="12" cy="12" r="9" />,
  (c) => <path fill={c} d="M9 3v12.3A3.5 3.5 0 1 0 11 18V7h7v6.3A3.5 3.5 0 1 0 20 16V3z" transform="scale(0.85) translate(1.5,1.5)" />,
  (c) => <path fill={c} d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2z" transform="scale(0.85) translate(2,2)" />,
  (c) => <><rect fill={c} x="3" y="6" width="18" height="13" rx="2.5" /><circle fill={H} cx="12" cy="12.5" r="3.6" /><rect fill={c} x="8" y="3.5" width="8" height="4" rx="1.5" /></>,
  (c) => <path fill={c} d="M6.5 19a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 17.8 8.7 4.2 4.2 0 0 1 17.5 19z" />,
  (c) => <path fill={c} d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z" transform="scale(0.9) translate(1.2,0.5)" />,
  (c) => <path fill={c} d="M3.5 10L12 3l8.5 7V21h-6v-6h-5v6h-6z" />,
  (c) => <><rect fill={c} x="3" y="8" width="18" height="4" rx="1" /><rect fill={c} x="5" y="12" width="14" height="9" rx="1" /><rect fill={H} x="10.9" y="8" width="2.2" height="13" /></>,
  (c) => <path fill={c} d="M9.4 20.6l-1 1.9 7.2-.1 4.9-8.5-2.2.1-2 3.4L13 4.5h-2.1L7.6 17.3z" transform="scale(0.9) translate(1,1)" />,
  (c) => <path fill={c} d="M20.3 6.7L9.6 17.4l-5.9-5.9 2.1-2.1 3.8 3.8 8.6-8.6z" />,
  (c) => <path fill={c} d="M21.5 15.5L14 12V5.5a2 2 0 1 0-4 0V12l-7.5 3.5v2l7.5-2v4l-2.5 2v1.5l4.5-1 4.5 1V21.5l-2.5-2v-4l7.5 2z" transform="scale(0.85) translate(1.8,1.8)" />,
  (c) => <><circle fill={c} cx="12" cy="12" r="4" /><path fill={c} d="M12 1.5l1.4 3.6h-2.8zM12 22.5l-1.4-3.6h2.8zM1.5 12l3.6-1.4v2.8zM22.5 12l-3.6 1.4v-2.8zM4.6 4.6l3.5 1.5-2 2zM19.4 19.4l-3.5-1.5 2-2zM19.4 4.6l-1.5 3.5-2-2zM4.6 19.4l1.5-3.5 2 2z" /></>,
  (c) => <path fill={c} d="M20 4C10 4 4.5 9 4 15.7 3.9 17.5 4 20 4 20s2.7-.2 4.4-.3C15 19.2 20 13.5 20 4zM6.8 17.2C10 11 15 8 15 8s-5.5 1.5-8.8 8z" />,
];
const COLS = 17, ROWS = 10, CELL = 110, ICON = 44;
const GRAYS = ['#6b7078', '#585d66', '#7d838c', '#4c515a'];
// each wave starts at its column and sweeps leftwards, so the end state is four vertical bands (right band = first wave's colour is overwritten by later waves)
const WAVES = [
  { color: '#00e676', fromCol: 16, start: 56 },
  { color: '#d9ff00', fromCol: 12, start: 64 },
  { color: '#ffffff', fromCol: 8, start: 72 },
  { color: '#38bdf8', fromCol: 4, start: 80 },
];
export const openSfx = (): StudioSfx[] => [{ at: 54, src: 'sweep-fast', vol: 0.4 }, { at: 84, src: 'hit-weak', vol: 0.35 }];

export const Open: React.FC = () => {
  const frame = useCurrentFrame();
  const rand = mulberry32(20260718);
  const icons: React.ReactNode[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const r1 = rand(), r2 = rand(), r3 = rand();
      const batch = Math.floor(r1 * 10);
      const t0 = 4 + batch * 4 + r2 * 3;
      const ap = interpolate(frame, [t0, t0 + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
      if (ap <= 0) continue;
      const easeOut = 1 - Math.pow(1 - ap, 3);
      const appearScale = ap < 1 ? 0.55 + easeOut * 0.52 - Math.max(0, ap - 0.72) * 0.25 : 1;
      let color = GRAYS[Math.floor(r2 * GRAYS.length)];
      let flipPhase = 0;
      for (const w of WAVES) {
        if (c > w.fromCol) continue;
        const arrive = w.start + (w.fromCol - c) * 0.85 + r * 0.3 + r3 * 1.5;
        const p = interpolate(frame, [arrive, arrive + 3], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        if (p > 0) { color = w.color; flipPhase = p; }
      }
      const flipPop = flipPhase > 0 && flipPhase < 1 ? 1 + Math.sin(flipPhase * Math.PI) * 0.22 : 1;
      const shape = SHAPES[Math.floor(r3 * SHAPES.length) % SHAPES.length];
      icons.push(
        <div key={`${r}-${c}`} style={{ position: 'absolute', left: 48 + c * CELL + (r % 2) * 26, top: 26 + r * CELL, width: ICON, height: ICON, opacity: ap, transform: `scale(${appearScale * flipPop})` }}>
          <svg viewBox="0 0 24 24" width={ICON} height={ICON}>{shape(color)}</svg>
        </div>,
      );
    }
  }
  const nm = seg(frame, 78, 90, E.outCubic);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      {icons}
      <AbsoluteFill style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: nm }}>
        <div style={{ position: 'absolute', width: 1800, height: 420, borderRadius: 210, background: 'radial-gradient(closest-side,rgba(5,7,11,1),rgba(5,7,11,1) 72%,rgba(5,7,11,0))' }} />
        <div style={{ position: 'relative', fontFamily: BRAND.font, fontWeight: 900, fontSize: 176, letterSpacing: 2, color: '#fff', transform: `scale(${0.96 + 0.04 * nm})`, textShadow: `0 0 40px ${BRAND.lime}66` }}>{studioById('personalizer').name}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
