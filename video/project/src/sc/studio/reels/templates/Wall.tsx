// wall-reveal-moves (ui-entrance). A = bento-light-up (chapter 5), B = grid-wave-flip (chapter 6).
// Kept from A: hold 20 f, FIRST 20, GAP 12 f, lit-stroke 8 f (pathLength 100 dashoffset), content back-out (0.3,1.4,0.5,1) 8 f after
// stroke half-way, dark state opacity 0.18 + 20px, stroke anneal to 0.4, seeded sine jitter on glow, push 1 -> 1.04 over 96..121 with
// bezier(0.33,0,0.2,1), true stillness afterwards. Kept from B: shared perspective 1200 on the wall, HOLD 20, delay=(row+col)*6 f,
// FLIP 14 f bezier(0.35,0,0.25,1), grey back + pre-rotated front both backface hidden, last tile overshoots to 190 and settles
// 8 f, 4px highlight line at the thinnest moment (not rotating with the tile), lift shadow. Changed: amber -> lime, grey wall -> near-black,
// cells are real screenshot crops; B tiles the screenshot 3x3 so the finished wall reassembles it (small gap), then a slow push to the
// highlighted panel once the wave is done.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { Cover, Cr, Pill, R, clamp, stepLabel } from './common';
import { BRAND } from '../../../beat';

const LIME = BRAND.lime;

const CELL_W = 560, CELL_H = 386, GUT = 36;
const LEFT = (1920 - (CELL_W * 3 + GUT * 2)) / 2;
const TOP = (1080 - (CELL_H * 2 + GUT)) / 2 + 30;
const FIRST = 20, GAP = 12;

const Cell: React.FC<{ i: number; f: number; file: string; r: R }> = ({ i, f, file, r }) => {
  const start = FIRST + i * GAP;
  const x = LEFT + (i % 3) * (CELL_W + GUT), y = TOP + Math.floor(i / 3) * (CELL_H + GUT);
  const draw = interpolate(f, [start, start + 8], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const strokeFade = interpolate(f, [start + 12, start + 26], [1, 0.4], { ...clamp, easing: Easing.out(Easing.quad) });
  const lit = interpolate(f, [start + 6, start + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const rise = interpolate(f, [start + 6, start + 14], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 1.4, 0.5, 1) });
  const ty = 20 * (1 - rise);
  const jitter = Math.abs((Math.sin(i * 127.3) * 43758.5453) % 1);
  const glow = lit * (1 - lit) * 4 * (14 + jitter * 6);
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: CELL_W, height: CELL_H }}>
      <div style={{ opacity: 0.18 + 0.82 * lit, transform: `translateY(${ty}px)`, boxShadow: lit > 0.5 ? `0 0 ${glow}px ${LIME}${Math.round(255 * 0.35 * lit * (1 - lit) * 4).toString(16).padStart(2, '0')}` : 'none', borderRadius: 14 }}>
        <Cover file={file} r={r} w={CELL_W} h={CELL_H} radius={14} />
      </div>
      {draw > 0 && (
        <svg width={CELL_W} height={CELL_H} viewBox={`0 0 ${CELL_W} ${CELL_H}`} style={{ position: 'absolute', left: 0, top: ty, overflow: 'visible' }}>
          <rect x={2} y={2} width={CELL_W - 4} height={CELL_H - 4} rx={14} fill="none" stroke={LIME} strokeWidth={4} pathLength={100} strokeDasharray={100} strokeDashoffset={100 * (1 - draw)} opacity={strokeFade} style={{ filter: `drop-shadow(0 0 ${6 + jitter * 4}px ${LIME})` }} />
        </svg>
      )}
    </div>
  );
};

export const Bento: React.FC<{ n: number; file: string; crops: R[] }> = ({ n, file, crops }) => {
  const f = useCurrentFrame();
  const push = interpolate(f, [96, 121], [1, 1.04], { ...clamp, easing: Easing.bezier(0.33, 0, 0.2, 1) });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push})`, transformOrigin: '960px 540px' }}>
        {crops.map((r, i) => <Cell key={i} i={i} f={f} file={file} r={r} />)}
      </div>
      <Pill n={n} label={stepLabel(n)} f={f} />
    </AbsoluteFill>
  );
};
export const BENTO5: R[] = [[420, 230, 1120, 713], [420, 480, 1120, 963], [1150, 60, 1850, 543], [0, 500, 700, 983], [420, 767, 1120, 1250], [1150, 380, 1850, 863]];

// ---- B ----
const COLS = 3, ROWS = 3, GP = 0, HOLD = 20, STAGGER = 6, FLIP = 14;
const TW = 480, TH = 300;
const flipEase = Easing.bezier(0.35, 0, 0.25, 1);
const angleAt = (f: number, row: number, col: number) => {
  const delay = HOLD + (row + col) * STAGGER;
  if (!(row === ROWS - 1 && col === COLS - 1)) return interpolate(f, [delay, delay + FLIP], [0, 180], { ...clamp, easing: flipEase });
  return interpolate(f, [delay, delay + FLIP], [0, 190], { ...clamp, easing: flipEase }) + interpolate(f, [delay + FLIP, delay + FLIP + 8], [0, -10], { ...clamp, easing: Easing.out(Easing.cubic) });
};

export const Flip: React.FC<{ n: number; file: string; origin: [number, number] }> = ({ n, file, origin }) => {
  const f = useCurrentFrame();
  const WW = COLS * TW + (COLS - 1) * GP, WH = ROWS * TH + (ROWS - 1) * GP;
  const push = 1 + 0.18 * interpolate(f, [78, 128], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: (1920 - WW) / 2, top: (1080 - WH) / 2 + 22, width: WW, height: WH, transform: `scale(${push})`, transformOrigin: `${origin[0]}px ${origin[1]}px` }}>
        <div style={{ width: WW, height: WH, perspective: 1200, perspectiveOrigin: '50% 50%', display: 'grid', gridTemplateColumns: `repeat(${COLS}, ${TW}px)`, gridTemplateRows: `repeat(${ROWS}, ${TH}px)`, gap: GP }}>
          {Array.from({ length: ROWS * COLS }).map((_, i) => {
            const row = Math.floor(i / COLS), col = i % COLS;
            const a = angleAt(f, row, col);
            const glow = Math.max(0, 1 - Math.abs(a - 90) / 45);
            const glowTop = interpolate(a, [45, 135], [8, 92], clamp);
            const lift = Math.sin(Math.min(Math.max(a, 0), 180) * (Math.PI / 180));
            const tile: R = [col * (2000 / 3), row * (1250 / 3), (col + 1) * (2000 / 3), (row + 1) * (1250 / 3)];
            return (
              <div key={i} style={{ width: TW, height: TH, position: 'relative' }}>
                <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transform: `rotateX(${a}deg)`, boxShadow: `0 ${4 + lift * 22}px ${10 + lift * 40}px ${LIME}${Math.round(lift * 40).toString(16).padStart(2, '0')}`, borderRadius: 10 }}>
                  <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', background: '#10141b', border: '2px solid #232a35', borderRadius: 10, boxSizing: 'border-box', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                    <div style={{ width: 44, height: 44, borderRadius: 22, background: LIME, opacity: 0.35 }} />
                  </div>
                  <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateX(180deg)', borderRadius: 10, overflow: 'hidden' }}>
                    <Cr file={file} r={tile} s={0.72} />
                  </div>
                </div>
                {glow > 0.01 && <div style={{ position: 'absolute', left: '4%', width: '92%', top: `${glowTop}%`, height: 4, borderRadius: 2, background: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.95) 50%, rgba(255,255,255,0) 100%)', boxShadow: '0 0 14px rgba(255,255,255,0.8)', opacity: glow, pointerEvents: 'none' }} />}
              </div>
            );
          })}
        </div>
      </div>
      <Pill n={n} label={stepLabel(n)} f={f} top={4} scale={0.74} />
    </AbsoluteFill>
  );
};
