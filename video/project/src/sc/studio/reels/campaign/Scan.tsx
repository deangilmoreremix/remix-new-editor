// scanline-assemble-flyin (effects) ported from demos/effects/scanline-assemble-flyin/ScanlineAssembleFlyin.tsx (fresh protagonist of this reel).
// Kept (tuned, demo t = frame/138): empty dark grid base (24 design px, rgba(255,255,255,.025), layer opacity .5); scan line t .05 -> .72 linear, fade in .03-.08, out .72-.77;
// trigger ft = .05 + ((y+30)/330)*.67 - .02 (the 0.02 head start), min gap .045 between pieces; fly seg(ft, ft+.15) with outBack overshoot; ghost blur (1-a) * 2.2 design px, cleared (filter none)
// above a > .97; landing flash = ring at inset -3 (design px), up at ft+.11 -> +.15, down by +.26 (kept as a sibling of the piece, never clipped); counter reads 0n/0N until t .80, then the step pill replaces it.
// Changed: the 7 placeholder components are the real screenshot cut into 9-10 rectangles (they tile the screen, so the landed page IS the screenshot); design grid 480x270 -> 1920x1080 (x4 for
// every distance/blur/trail), scan travel y -30..300 -> -120..1200 over the 1080 px page; the 'up' variant runs the same timeline bottom -> top (gradient trail flipped with it).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { Crop, K, OX, Pill, R4 } from './common';

export type Piece = { r: R4; from: [number, number]; rot: number };
const DEMO_D = 138, PH = 1080, MONO = "'SF Mono',Menlo,Consolas,monospace";

export const Scan: React.FC<{ n: number; file: string; pieces: Piece[]; dir?: 'down' | 'up' }> = ({ n, file, pieces, dir = 'down' }) => {
  const f = useCurrentFrame();
  const t = f / DEMO_D; // tuned timeline; the shot is longer and simply holds the finished page
  const plan = (() => {
    const ps = pieces.map((p, i) => {
      const h = Math.min((p.r[3] - p.r[1]) * K, 240);
      const pos = dir === 'down' ? p.r[1] * K + h / 2 : PH - (p.r[3] * K - h / 2);
      return { ...p, i, pos, ft: 0 };
    }).sort((a, b) => a.pos - b.pos);
    let prev = -1;
    for (const p of ps) { p.ft = Math.max(0.05 + ((p.pos + 120) / 1320) * 0.67 - 0.02, prev + 0.045); prev = p.ft; }
    return ps;
  })();
  const lyDown = lerp(seg(t, 0.05, 0.72), -120, 1200);
  const ly = dir === 'down' ? lyDown : PH - lyDown;
  const lineOpacity = seg(t, 0.03, 0.08) * (1 - seg(t, 0.72, 0.77));
  const placed = plan.reduce((a, p) => a + (seg(t, p.ft, p.ft + 0.15, E.outBack) >= 0.99 ? 1 : 0), 0);
  const done = seg(t, 0.8, 0.86);
  const two = (x: number) => String(x).padStart(2, '0');
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg,#0a0c10,#06080c)', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.5, background: 'repeating-linear-gradient(0deg,transparent 0 94px,rgba(255,255,255,.04) 94px 96px),repeating-linear-gradient(90deg,transparent 0 94px,rgba(255,255,255,.04) 94px 96px)' }} />
      {plan.map((p) => {
        const a = seg(t, p.ft, p.ft + 0.15, E.outBack);
        const speed = a > 0 && a < 0.97 ? 1 - a : 0;
        const w = (p.r[2] - p.r[0]) * K, h = (p.r[3] - p.r[1]) * K;
        return (
          <div key={p.i} style={{ position: 'absolute', left: OX + p.r[0] * K, top: p.r[1] * K, width: w, height: h, opacity: t >= p.ft ? Math.min(1, seg(t, p.ft, p.ft + 0.06) * 1.4) : 0, transform: `translate(${lerp(a, p.from[0], 0)}px,${lerp(a, p.from[1], 0)}px) rotate(${lerp(a, p.rot, 0)}deg)`, filter: speed > 0.03 ? `blur(${speed * 8.8}px)` : 'none' }}>
            <Crop file={file} r={p.r} />
            <div style={{ position: 'absolute', inset: -8, border: `3px solid rgba(217,255,0,.9)`, borderRadius: 14, opacity: seg(t, p.ft + 0.11, p.ft + 0.15) * (1 - seg(t, p.ft + 0.15, p.ft + 0.26)), pointerEvents: 'none' }} />
          </div>
        );
      })}
      {/* scan line: gradient trail (above the line when going down, below when going up) + bright core */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 160, transform: `translateY(${dir === 'down' ? ly - 160 : ly}px)`, opacity: lineOpacity, background: dir === 'down' ? 'linear-gradient(180deg,transparent,rgba(217,255,0,.12) 55%,rgba(217,255,0,.03) 96%,transparent)' : 'linear-gradient(0deg,transparent,rgba(217,255,0,.12) 55%,rgba(217,255,0,.03) 96%,transparent)' }}>
        <div style={{ position: 'absolute', [dir === 'down' ? 'bottom' : 'top']: 0, left: 0, width: '100%', height: 6, background: 'rgba(244,255,200,.92)', boxShadow: `0 0 28px ${BRAND.lime}, 0 0 72px rgba(217,255,0,.35)` } as React.CSSProperties} />
      </div>
      <div style={{ position: 'absolute', left: '50%', top: 30, transform: 'translateX(-50%)', font: `700 30px ${MONO}`, letterSpacing: 8, color: BRAND.lime, opacity: seg(t, 0.02, 0.07) * (1 - done), zIndex: 60, textShadow: '0 0 14px #000' }}>
        {two(placed)} / {two(plan.length)}
      </div>
      <Pill n={n} op={done} y={(1 - done) * -10} />
    </AbsoluteFill>
  );
};

// ---- piece tables (rects in 1440x900 CSS px of each screenshot; every table tiles the page) ----
const SB = 68, TB = 56; // sidebar width, top bar height
export const GOAL_PIECES: Piece[] = [
  { r: [0, 0, 1440, TB], from: [0, -280], rot: 0 },
  { r: [0, TB, SB, 900], from: [-640, 60], rot: -2 },
  { r: [SB, TB, 1440, 104], from: [300, -200], rot: 2 },
  { r: [SB, 104, 750, 250], from: [-700, -100], rot: -4 },
  { r: [750, 104, 1440, 250], from: [640, -120], rot: 5 },
  { r: [SB, 250, 752, 455], from: [-520, 260], rot: -4 },
  { r: [752, 250, 1440, 455], from: [560, 200], rot: 5 },
  { r: [SB, 455, 1440, 520], from: [-80, 320], rot: 3 },
  { r: [SB, 520, 1440, 900], from: [0, 300], rot: 0 },
];
// same tiling, mirrored vectors, for the 'up' pass
export const DIRECTION_PIECES: Piece[] = GOAL_PIECES.map((p) => ({ ...p, from: [-p.from[0], p.from[1] > 0 ? p.from[1] : -p.from[1] * 0.4 + 120], rot: -p.rot }));
export const SELECT_PIECES: Piece[] = [
  { r: [0, 0, 1440, TB], from: [0, -280], rot: 0 },
  { r: [0, TB, SB, 900], from: [-640, -60], rot: 2 },
  { r: [SB, TB, 752, 300], from: [-560, -120], rot: -5 },
  { r: [752, TB, 1440, 300], from: [600, -160], rot: 4 },
  { r: [SB, 300, 1440, 372], from: [-300, 160], rot: -2 },
  { r: [SB, 372, 1440, 444], from: [420, 200], rot: 3 },
  { r: [SB, 444, 1440, 636], from: [-640, 220], rot: -4 },
  { r: [SB, 636, 1440, 828], from: [640, 260], rot: 4 },
  { r: [SB, 828, 1440, 900], from: [0, 300], rot: 0 },
];
export const ASSETS_PIECES: Piece[] = [
  { r: [0, 0, 1440, TB], from: [0, -280], rot: 0 },
  { r: [0, TB, SB, 900], from: [-640, 120], rot: -3 },
  { r: [SB, TB, 1070, 232], from: [-620, -140], rot: -4 },
  { r: [1070, TB, 1440, 232], from: [560, -200], rot: 5 },
  { r: [SB, 232, 1440, 440], from: [640, 120], rot: 3 },
  { r: [SB, 440, 995, 508], from: [-520, 200], rot: -3 },
  { r: [995, 440, 1440, 508], from: [520, 120], rot: 6 },
  { r: [SB, 508, 1440, 596], from: [-300, 260], rot: -2 },
  { r: [SB, 596, 1440, 676], from: [300, 300], rot: 2 },
  { r: [SB, 676, 1440, 900], from: [0, 320], rot: 0 },
];
