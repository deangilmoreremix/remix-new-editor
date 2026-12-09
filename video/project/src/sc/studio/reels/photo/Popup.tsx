// paper-craft-moves B popup-book-rise. Kept verbatim: scene rotateX 75deg (persp 2600, origin 50% 30%), scene origin 50% 62%, translateY -40, HOLD 14, STAGGER 7, RISE 34f,
// spring damping 11 / stiffness 130 / mass .9 to rotateX -90 (overshoot ~-95), origin bottom edge, backface hidden, root shadow not attached to the card (height 104->14, alpha .26->.1),
// far row first then near row, settle then 75->68deg in-out cubic over 25f. Changed: the "page" is the real preset screenshot (dimmed) and the 8 paper cards are real
// halves of its 4 preset rows (unit rects below), enlarged to k=1.15 so they read.
import React from 'react';
import { useCurrentFrame, interpolate, spring, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { ID, TopPill, UH, UW, clamp, stepFile, stepLabel } from './common';

const FPS = 30, HOLD = 14, STAGGER = 7, RISE = 34;
const SETTLE = HOLD + 5 * STAGGER + RISE, REST = SETTLE + 25;
const K = 1.35, OX = 960 - 1048 * K; // unit -> stage px
const ROWS = [[592, 735], [745, 875], [890, 1020]]; // general, beauty, fashion rows (units)
const PLATE_Y = [130, 475, 820]; // spread on the page so every standing wall stays visible
const COLS = [[528, 1048], [1052, 1568]];

const Card: React.FC<{ i: number; frame: number; file: string }> = ({ i, frame, file }) => {
  const row = Math.floor(i / 2), col = i % 2;
  const [y0, y1] = ROWS[row], [x0, x1] = COLS[col];
  const left = OX + x0 * K, top = PLATE_Y[row], w = (x1 - x0) * K, h = (y1 - y0) * K;
  const s = spring({ frame: frame - (HOLD + i * STAGGER), fps: FPS, config: { damping: 11, stiffness: 130, mass: 0.9 }, durationInFrames: RISE, durationRestThreshold: 0.0001 });
  const rx = interpolate(s, [0, 1], [0, -90]);
  const lie = Math.max(1 - Math.min(Math.abs(rx) / 90, 1), 0);
  return (
    <div style={{ position: 'absolute', left, top, width: w, height: h, transformStyle: 'preserve-3d' }}>
      <div style={{ position: 'absolute', left: 6, right: 6, bottom: -4, height: 14 + 90 * lie, background: `rgba(0,0,0,${0.1 + 0.16 * lie})`, borderRadius: 12, filter: 'blur(10px)' }} />
      <div style={{ position: 'absolute', inset: 0, transform: `rotateX(${rx}deg)`, transformOrigin: '50% 100%', backfaceVisibility: 'hidden', overflow: 'hidden', borderRadius: 18, border: `2px solid ${BRAND.lime}66`, background: '#050505', boxSizing: 'border-box' }}>
        <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -x0 * K - 2, top: -y0 * K - 2, width: UW * K, height: UH * K, maxWidth: 'none' }} />
      </div>
    </div>
  );
};

export const Popup: React.FC<{ n: number }> = ({ n }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  const sceneRx = interpolate(f, [SETTLE, REST], [75, 68], { easing: Easing.inOut(Easing.cubic), ...clamp });
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b0d12', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: 2600, perspectiveOrigin: '50% 30%' }}>
        <div style={{ position: 'absolute', inset: 0, transform: `translateY(-40px) rotateX(${sceneRx}deg)`, transformOrigin: '50% 62%', transformStyle: 'preserve-3d' }}>
          <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden', boxShadow: '0 40px 80px rgba(0,0,0,0.6)' }}>
          </div>
          {Array.from({ length: 6 }).map((_, i) => <Card key={i} i={i} frame={f} file={file} />)}
        </div>
      </div>
      <TopPill n={n} label={stepLabel(n)} />
    </div>
  );
};
