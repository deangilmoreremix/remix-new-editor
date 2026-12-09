// collab-cursor-moves, form "cast-carry" (steps 2-6). Kept (tuned) from the cast-ensemble式 B: 5 named cursors staggered 0/5/9/13/17f, spring(damping 15, stiffness 90, mass .9) fly-in,
// badge 12f later with 10px rise, dual-frequency sine drift (0.055/0.021 rad/f x +-46/30px, 0.047/0.017 y, per-cursor phase), settle ramp 26f/10f, gather at 92f (26f inOut-cubic) with drift kept at 25%,
// never fully still; the 5th cursor is the "cameo" actor. Colour = identity for the whole reel (chip 1 lime, 2 blue, 3 green, 4 orange, 5 purple).
// Changed (different form from the first reels, which drifted cursors over a finished screenshot): every cursor CARRIES a real slice of the step screenshot (sidebar + 4 bands or 4 columns, flush edges)
// and drops it into its slot, so the cast builds the screen; the tiles lock when their spring lands (their lime hairline fades 20f later) and only the cursors keep drifting. The cameo cursor ends on the
// lime-highlighted control and presses it (ripple) instead of typing; gather points ring that control. Name chips are empty colour chips (no invented names). Camera: slow 5% push to the control after gather.
import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, Shot, STEPS, c01, eIO } from './common';

const COL = [BRAND.lime, '#4C8DF6', '#2FBF71', '#F2994A', '#C084FC'];
const K = 1.2, OX = 96;
const Cur: React.FC<{ x: number; y: number; color: string; badge: number }> = ({ x, y, color, badge }) => (
  <div style={{ position: 'absolute', left: x, top: y, transform: 'scale(1.7)', transformOrigin: '0 0', zIndex: 20 }}>
    <svg width={30} height={44} viewBox="0 0 13.5 20" style={{ display: 'block', overflow: 'visible', filter: 'drop-shadow(0 2px 6px rgba(0,0,0,.6))' }}>
      <path d="M0.5 0.5 L0.5 17.2 L4.7 13.4 L7.3 19.5 L10 18.3 L7.4 12.3 L13 12.3 Z" fill={color} stroke={color === BRAND.lime ? '#05070b' : '#fff'} strokeWidth={1.1} strokeLinejoin="round" />
    </svg>
    <div style={{ position: 'absolute', left: 24, top: 40, width: 56, height: 17, borderRadius: 7, background: color, opacity: badge, transform: `translateY(${(1 - badge) * 10}px)` }} />
  </div>
);

type Tile = [number, number, number, number]; // css x,y,w,h
const BANDS: Tile[] = [[0, 0, 135, 900], [135, 0, 1305, 225], [135, 225, 1305, 225], [135, 450, 1305, 225], [135, 675, 1305, 225]];
const COLS_T: Tile[] = [[0, 0, 135, 900], [135, 0, 326, 900], [461, 0, 326, 900], [787, 0, 326, 900], [1113, 0, 327, 900]];
const FROM: [number, number][] = [[-1500, -300], [1500, -260], [-1400, 500], [1500, 560], [0, -1200]];
const PH = [0, 1.7, 3.1, 4.4, 5.6], DEL = [0, 5, 9, 13, 17];

export type CastCfg = { n: number; split: 'bands' | 'cols'; point: [number, number]; flip?: boolean; ring: [number, number][] };

export const Cast: React.FC<{ cfg: CastCfg }> = ({ cfg }) => {
  const f = useCurrentFrame();
  const file = STEPS[cfg.n - 1].file;
  const tiles = cfg.split === 'bands' ? BANDS : COLS_T;
  const [px, py] = cfg.point;
  const gT = eIO(c01((f - 92) / 26));
  const rip = c01((f - 100) / 18);
  const push = 1 + 0.05 * eIO(c01((f - 96) / 60));
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push})`, transformOrigin: `${px}px ${py}px` }}>
        {tiles.map(([x, y, w, h], i) => {
          const d = DEL[cfg.flip ? 4 - i : i];
          const s = spring({ frame: f - d, fps: 30, config: { damping: 15, stiffness: 90, mass: 0.9 } });
          const fx = (cfg.flip ? -1 : 1) * FROM[i][0], fy = FROM[i][1];
          const left = OX + x * K + fx * (1 - s), top = y * K + fy * (1 - s);
          const lock = c01((f - d - 30) / 20);
          return (
            <div key={i} style={{ position: 'absolute', left, top, width: w * K + 1, height: h * K + 1, overflow: 'hidden', transform: `rotate(${(1 - s) * (i % 2 ? 7 : -7)}deg)`, opacity: Math.min(1, s * 4), outline: `2px solid rgba(217,255,0,${0.55 * (1 - lock)})`, outlineOffset: -2, boxShadow: lock < 1 ? '0 18px 40px rgba(0,0,0,.6)' : 'none' }}>
              <Shot file={file} k={K} style={{ position: 'absolute', left: -x * K, top: -y * K }} />
            </div>
          );
        })}
        {tiles.map(([x, y], i) => {
          const d = DEL[cfg.flip ? 4 - i : i];
          const s = spring({ frame: f - d, fps: 30, config: { damping: 15, stiffness: 90, mass: 0.9 } });
          const fx = (cfg.flip ? -1 : 1) * FROM[i][0], fy = FROM[i][1];
          let cx = OX + x * K + fx * (1 - s) + 44 + i * 30, cy = y * K + fy * (1 - s) + 60 + (i % 2) * 40;
          const settled = c01((f - d - 26) / 10);
          const dX = Math.sin(f * 0.055 + PH[i]) * 46 + Math.sin(f * 0.021 + PH[i] * 2) * 30;
          const dY = Math.cos(f * 0.047 + PH[i] * 1.3) * 38 + Math.cos(f * 0.017 + PH[i]) * 24;
          cx += dX * settled * (1 - gT * 0.55); cy += dY * settled * (1 - gT * 0.55);
          const g = i === 4 ? [px, py] : cfg.ring[i];
          const keep = i === 4 ? 0 : 0.25;
          cx += (g[0] + dX * keep - cx) * gT; cy += (g[1] + dY * keep - cy) * gT;
          return <Cur key={i} x={cx} y={cy} color={COL[i]} badge={c01((f - d - 12) / 12)} />;
        })}
        {f >= 100 && f < 118 ? <div style={{ position: 'absolute', left: px - 44 * rip, top: py - 44 * rip, width: 88 * rip, height: 88 * rip, borderRadius: 999, border: `4px solid ${BRAND.lime}`, opacity: 1 - rip, zIndex: 19 }} /> : null}
      </div>
      <ChapterPill n={cfg.n} />
    </AbsoluteFill>
  );
};
