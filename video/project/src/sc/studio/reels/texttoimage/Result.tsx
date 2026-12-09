// RESULT: scan-bracket-sweep (effects). A real result clip pops to the centre, four L brackets drop in staggered, a lime scan line with a trailing gradient
// sweeps it 5 times (ping-pong, inOutSine per pass with a 12% rest at each end), the card itself never moves.
// Kept from demo: pop scale .86->1 (t 0..0.11 outCubic) with opacity dp*3, bracket stagger .022 / .055 each, 8px inward travel, band fade .16-.20 in / .93-.99 out
// (here .9-.96 so the end is still >= 15f), PASSES 5, 12% rest per pass, trail dir flipped with gradient together, band clipped to the card's rounded rect.
// Changed: the doc is a playing result clip (16:9, 1056x594) over the dimmed final step screenshot; line/brackets lime; sizes x3.5 for 1080p (line 6px, trail 200px,
// bracket arm 110px, 6px, offset -24); sweep window .17-.90 of the shot.
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import type { StudioSfx } from '../../StudioFilm';
import { ResultClip } from '../../StudioFilm';
import { Crop, LIME, ResultPill, Stage, clamp01 } from './common';

const DW = 1056, DH = 594, ARM = 110, TRAIL = 200, PASSES = 5;
const inOutSin = (x: number) => 0.5 - Math.cos(Math.PI * clamp01(x)) / 2;
const CORNERS: { pos: React.CSSProperties; dx: number; dy: number }[] = (() => {
  const B = `6px solid ${LIME}`;
  return [
    { pos: { left: -24, top: -24, borderLeft: B, borderTop: B }, dx: 1, dy: 1 },
    { pos: { right: -24, top: -24, borderRight: B, borderTop: B }, dx: -1, dy: 1 },
    { pos: { right: -24, bottom: -24, borderRight: B, borderBottom: B }, dx: -1, dy: -1 },
    { pos: { left: -24, bottom: -24, borderLeft: B, borderBottom: B }, dx: 1, dy: -1 },
  ];
})();

export const resultSfx = (): StudioSfx[] => [{ at: 4, src: 'sparkle', vol: 0.25 }, { at: 14, src: 'click-camera', vol: 0.25 }];

export const Result: React.FC<{ clip: string; file: string; bgX: number; bgY: number }> = ({ clip, file, bgX, bgY }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = f / (durationInFrames - 1);
  const dp = seg(t, 0, 0.11, E.outCubic);
  const sp = seg(t, 0.17, 0.9, E.linear);
  const raw = sp * PASSES;
  const pi = Math.min(PASSES - 1, Math.floor(raw));
  const local = clamp01((raw - pi) / 0.88);
  const dir = pi % 2 === 0 ? 1 : -1;
  const prog = inOutSin(local);
  const y = (dir > 0 ? prog : 1 - prog) * DH;
  const clipOp = seg(t, 0.16, 0.2) * (1 - seg(t, 0.9, 0.96));
  return (
    <Stage>
      <div style={{ position: 'absolute', left: 0, top: 0, opacity: 0.28 }}>
        <Crop file={file} x={bgX} y={bgY} w={1200} scale={1.6} style={{ width: 1920, height: 1080 }} />
      </div>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(60% 60% at 50% 55%, rgba(5,7,11,0.2), rgba(5,7,11,0.85))' }} />
      <div style={{ position: 'absolute', left: (1920 - DW) / 2, top: 330, width: DW, height: DH }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 20, overflow: 'hidden', transform: `scale(${lerp(dp, 0.86, 1)})`, opacity: clamp01(dp * 3), boxShadow: `0 0 60px rgba(0,0,0,0.6)` }}>
          <ResultClip name={clip} style={{ width: DW, height: DH }} />
        </div>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 20, overflow: 'hidden', pointerEvents: 'none', opacity: clipOp }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0, transform: `translateY(${y.toFixed(2)}px)` }}>
            <div style={{ position: 'absolute', left: 0, right: 0, height: TRAIL, top: dir > 0 ? -TRAIL : 6, background: dir > 0 ? 'linear-gradient(180deg,rgba(217,255,0,0),rgba(217,255,0,.42))' : 'linear-gradient(180deg,rgba(217,255,0,.42),rgba(217,255,0,0))' }} />
            <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 6, background: LIME, boxShadow: `0 0 24px ${LIME}` }} />
          </div>
        </div>
        {CORNERS.map((c, k) => {
          const p = seg(t, 0.08 + k * 0.022, 0.08 + k * 0.022 + 0.055, E.outCubic);
          return <div key={k} style={{ position: 'absolute', width: ARM, height: ARM, boxSizing: 'content-box', opacity: p, transform: `translate(${(1 - p) * 28 * c.dx}px,${(1 - p) * 28 * c.dy}px)`, ...c.pos }} />;
        })}
      </div>
      <ResultPill />
    </Stage>
  );
};
