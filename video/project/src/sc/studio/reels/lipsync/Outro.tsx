// CLOSE: line-carry-transition (transition). One lime line carries the whole close: the progress bar under the result card fills, runs out
// of the card, the camera pans 1920px following it, and on the way the line turns right angles and draws the frame of the brand card; no cut.
// Kept (LineCarryTransition.tsx): 3840px world as the camera, translateX over 34..94f = 1920px Easing.inOut(cubic) (32 px/f peak class),
// ONE polyline evolved with dasharray/dashoffset, 6px line, round pen dot r 11, drawn = out-cubic 0..24f -> 560, linear 24..34f -> 1100,
// then drawn = 1100 + cam during the pan (pen locked right of centre, the card's key constraint), hard right angles (no rounding),
// closure 94f onward, content fades in only after the frame closes, pen dot dissolves then is unmounted, >= 32f of true stillness.
// Changed: lime line on the dark brand base (demo ink on paper); card A is a real crop of the result screenshot; frame B is 1160x420
// (demo 560x330) so the wordmark fits, so the closing stretch is 24f (94..118) instead of 18f and the world's corner is at x 2300;
// scene text = studio name, tagline, site only.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, Crop, LIME, STUDIO_NAME, cl, hex } from './common';

export const outroSfx = (): StudioSfx[] => [
  { at: 4, src: 'transition-soft', vol: 0.25 }, { at: 30, src: 'sweep-short', vol: 0.3 }, { at: 112, src: 'click-camera', vol: 0.32 }, { at: 120, src: 'sparkle', vol: 0.25, dur: 40 },
];
const BY = 756, FX = 2300, FW = 1160, FH = 420, FT = BY - FH, FR = FX + FW;
const SEGS: [number, number, number, number, number][] = [
  [400, BY, FX, BY, FX - 400], [FX, BY, FX, FT, FH], [FX, FT, FR, FT, FW], [FR, FT, FR, BY, FH], [FR, BY, FX, BY, FW],
];
const PATH = `M 400 ${BY} L ${FX} ${BY} L ${FX} ${FT} L ${FR} ${FT} L ${FR} ${BY} L ${FX} ${BY}`;
const TOTAL = SEGS.reduce((a, s) => a + s[4], 0);
const tipAt = (drawn: number): [number, number] => {
  let d = Math.max(0, Math.min(drawn, TOTAL));
  for (const [x1, y1, x2, y2, len] of SEGS) { if (d <= len) { const t = d / len; return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]; } d -= len; }
  return [FX, BY];
};
const CLOSE0 = 94, CLOSE1 = 118;

export const LineCarry: React.FC = () => {
  const f = useCurrentFrame();
  const cam = interpolate(f, [34, 94], [0, 1920], { easing: Easing.inOut(Easing.cubic), ...cl });
  let drawn: number;
  if (f < 24) drawn = interpolate(f, [0, 24], [0, 560], { easing: Easing.out(Easing.cubic), ...cl });
  else if (f < 34) drawn = interpolate(f, [24, 34], [560, 1100], cl);
  else if (f < CLOSE0) drawn = 1100 + cam;
  else drawn = interpolate(f, [CLOSE0, CLOSE1], [3020, TOTAL], { easing: Easing.out(Easing.cubic), ...cl });
  const contentO = interpolate(f, [CLOSE1, CLOSE1 + 12], [0, 1], cl);
  const tipOn = f < CLOSE1 + 6;
  const tipO = interpolate(f, [CLOSE1, CLOSE1 + 6], [1, 0], cl);
  const [tx, ty] = tipAt(drawn);
  const cardO = interpolate(f, [0, 8], [0, 1], cl);
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: 3840, height: 1080, transform: `translateX(${-cam}px)` }}>
        <div style={{ position: 'absolute', left: 1920, top: 0, width: 1920, height: 1080, background: '#080b11' }} />
        {/* scene A: the real result screenshot crop + the bar's track */}
        <div style={{ position: 'absolute', left: 400, top: 413, opacity: cardO, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}55, 0 24px 60px rgba(0,0,0,.6)` }}>
          <Crop file="result-actions" x={275} y={175} w={955} h={541} scale={560 / 955} />
        </div>
        <div style={{ position: 'absolute', left: 400, top: BY - 3, width: 560, height: 6, borderRadius: 3, background: '#1a2230', opacity: cardO }} />
        <svg width={3840} height={1080} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', filter: `drop-shadow(0 0 10px ${LIME}${hex(0.5)})` }}>
          <path d={PATH} fill="none" stroke={LIME} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={TOTAL} strokeDashoffset={TOTAL - drawn} />
          {tipOn && <circle cx={tx} cy={ty} r={11} fill={LIME} opacity={tipO} />}
        </svg>
        {/* scene B: brand card drawn by the line */}
        <div style={{ position: 'absolute', left: FX, top: FT, width: FW, height: FH, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: contentO, transform: `translateY(${(1 - contentO) * 10}px)` }}>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 124, color: '#fff', letterSpacing: -3, lineHeight: 1 }}>{STUDIO_NAME}</div>
          <div style={{ marginTop: 22, fontFamily: BRAND.font, fontWeight: 900, fontSize: 36, color: 'rgba(255,255,255,0.72)' }}>Every creative tool, one place.</div>
          <div style={{ marginTop: 18, fontFamily: BRAND.font, fontWeight: 900, fontSize: 44, color: LIME }}>smartvid.app</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
