import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BG, Full, Pill, Win, stepVal } from './kit';

// color-block-step-wipe (transition): zero interpolation, every value is a hard jump (stepVal). A = a bar steps out to take over the
// whole screen (w/h on different axes), then the card pops in three hard jumps 0.55 -> 1.12 -> 1. B = a diagonal clip-path eats the
// screen in 3 hard jumps (0 -> 42 -> 106 -> 200) carrying a card that hops with the same thresholds. Hold >= 30 f once covered.
export type Card = { x: number; y: number; w: number; h: number; s: number };
export const Wipe: React.FC<{
  file: string; n: number; label: string; mode: 'A' | 'B'; color: string; base: [number, number, number]; card: Card; at: number;
  axis?: 'x' | 'y' | 'left'; fx?: boolean; fy?: boolean; rot?: number;
}> = ({ file, n, label, mode, color, base, card, at, axis = 'x', fx = false, fy = false, rot = -4 }) => {
  const f = useCurrentFrame();
  const drift = f * 0.12;
  const cw = card.w * card.s, ch = card.h * card.s;
  const Card = (
    <div style={{ width: cw, height: ch, borderRadius: 20, overflow: 'hidden', border: `5px solid ${BG}`, boxShadow: '0 24px 60px rgba(0,0,0,0.45)', boxSizing: 'content-box' }}>
      <Win file={file} x={card.x} y={card.y} s={card.s} w={cw} h={ch} />
    </div>
  );
  const bg = <AbsoluteFill style={{ background: BG }}><Full file={file} cx={base[0] + drift} cy={base[1]} s={base[2]} /></AbsoluteFill>;

  if (mode === 'A') {
    const t = f - at;
    let w: number, h: number;
    if (axis === 'x') {
      w = stepVal(t, [[0, 0], [8, 280], [16, 820], [24, 1340], [32, 1920]]);
      h = stepVal(t, [[0, 0], [8, 96], [16, 96], [24, 320], [32, 580], [44, 1080]]);
    } else if (axis === 'y') {
      w = stepVal(t, [[0, 0], [8, 96], [16, 96], [24, 320], [32, 580], [44, 1920]]);
      h = stepVal(t, [[0, 0], [8, 300], [16, 640], [24, 860], [32, 1080]]);
    } else {
      w = stepVal(t, [[0, 0], [8, 280], [16, 820], [24, 1340], [32, 1920]]);
      h = stepVal(t, [[0, 0], [8, 1080]]);
    }
    const sc = stepVal(t, [[0, 0], [52, 0.55], [58, 1.12], [63, 1]]);
    const left = axis === 'left' ? 0 : 960 - w / 2;
    return (
      <AbsoluteFill>
        {bg}
        <div style={{ position: 'absolute', left, top: 540 - h / 2, width: w, height: h, background: color }} />
        {t >= 52 ? <div style={{ position: 'absolute', left: 960 - cw / 2 - 5, top: 540 - ch / 2 - 5, transform: `scale(${sc})` }}>{Card}</div> : null}
        <Pill n={n} label={label} />
      </AbsoluteFill>
    );
  }
  const t = f - at;
  const p = stepVal(t, [[0, 0], [6, 42], [18, 106], [30, 200]]);
  const pos = stepVal(t, [[0, 0], [6, 1], [18, 2], [30, 3]]);
  const stops: [number, number][] = [[2500, 1400], [1750, 940], [1330, 740], [960, 540]];
  const [px, py] = stops[pos];
  const cx = fx ? 1920 - px : px, cy = fy ? 1080 - py : py;
  const clip = p <= 0 ? 'polygon(100% 100%, 100% 100%, 100% 100%)' : `polygon(${100 - p}% 100%, 100% ${100 - p}%, 100% 100%)`;
  return (
    <AbsoluteFill>
      {bg}
      <AbsoluteFill style={{ transform: `scale(${fx ? -1 : 1}, ${fy ? -1 : 1})` }}><AbsoluteFill style={{ background: color, clipPath: clip }} /></AbsoluteFill>
      {p > 0 ? <div style={{ position: 'absolute', left: cx - cw / 2 - 5, top: cy - ch / 2 - 5, transform: `rotate(${rot * (fx ? -1 : 1)}deg)` }}>{Card}</div> : null}
      <Pill n={n} label={label} />
    </AbsoluteFill>
  );
};
