// fui-hud-moves: A line-unfold-panel (demos/effects/fui-hud-moves/LineUnfoldPanel.tsx) and
// B reticle-lock-on (ReticleLockOn.tsx). Timelines kept frame for frame (only the empty lead-in is shortened, see notes).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { GuideImg } from '../../StudioFilm';
import { BG, CL, ID, IMG_X, IMG_Y, LIME, Pill, stepLabel } from './common';

const W = 1440, H = 900;

/** A: 3px line pulls out (5f, out poly4), opens to the panel (9f, out cubic), content fades in; CRT-style exit (7f flatten, 6f to a dot, 4f out). */
export const LineUnfold: React.FC<{ step: number; D: number; out0: number }> = ({ step, D, out0 }) => {
  void D;
  const f = useCurrentFrame();
  const T0 = 8, LINE_END = T0 + 5, UNFOLD_END = LINE_END + 9, CONTENT_END = UNFOLD_END + 8;
  const OUT0 = out0, COLLAPSE_END = OUT0 + 7, SHRINK_END = COLLAPSE_END + 6, OFF = SHRINK_END + 4;
  const inSX = interpolate(f, [T0, LINE_END], [0.004, 1], { easing: Easing.out(Easing.poly(4)), ...CL });
  const inSY = interpolate(f, [LINE_END, UNFOLD_END], [3 / H, 1], { easing: Easing.out(Easing.cubic), ...CL });
  const contentOp = interpolate(f, [UNFOLD_END - 3, CONTENT_END], [0, 1], { easing: Easing.out(Easing.quad), ...CL });
  const outSY = interpolate(f, [OUT0, COLLAPSE_END], [1, 3 / H], { easing: Easing.in(Easing.cubic), ...CL });
  const outSX = interpolate(f, [COLLAPSE_END, SHRINK_END], [1, 0.004], { easing: Easing.in(Easing.poly(4)), ...CL });
  const contentOutOp = interpolate(f, [OUT0 - 4, OUT0 + 2], [1, 0], CL);
  const sx = f < OUT0 ? inSX : outSX;
  const sy = f < OUT0 ? inSY : outSY;
  const dotOp = interpolate(f, [SHRINK_END, OFF], [1, 0], { easing: Easing.in(Easing.quad), ...CL });
  const alive = f >= T0 && f < OFF;
  const isPanel = sy > 0.15;
  const cover = 1 - Math.min(contentOp, contentOutOp);
  return (
    <AbsoluteFill style={{ background: BG }}>
      {alive && (
        <div style={{ position: 'absolute', left: IMG_X, top: IMG_Y, width: W, height: H, transform: `scaleX(${sx}) scaleY(${sy})`, transformOrigin: '50% 50%', opacity: dotOp }}>
          {isPanel ? (
            <div style={{ position: 'absolute', inset: 0, borderRadius: 22, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}, 0 0 60px rgba(217,255,0,0.3)` }}>
              <GuideImg studio={ID} file="command-box-ai-chat" />
              <div style={{ position: 'absolute', inset: 0, background: BG, opacity: cover }} />
            </div>
          ) : (
            <div style={{ width: '100%', height: '100%', background: '#f6ffb0', boxShadow: `0 0 60px ${LIME}, 0 0 120px rgba(217,255,0,0.6)`, borderRadius: 2 }} />
          )}
        </div>
      )}
      <Pill step={step} f={f} a={UNFOLD_END} b={CONTENT_END} c={OUT0 - 4} d={OUT0 + 2} />
    </AbsoluteFill>
  );
};

/** B: four L corners fly in from off-screen (10f out cubic), shrink 2.2x -> 1.06 -> 0.94 -> 1 (overshoot = the bite), target flashes 0.55 -> 0.28, label pops. */
export const ReticleLock: React.FC<{ step: number; file: string; target: { x: number; y: number; w: number; h: number } }> = ({ step, file, target }) => {
  const f = useCurrentFrame();
  const FLY_IN = 10, FLY_END = 20, LOCK_END = 42, LABEL_END = 52;
  const PAD = 14, ARM = 56, THICK = 10;
  const TX = IMG_X + target.x, TY = IMG_Y + target.y;
  const TCX = TX + target.w / 2, TCY = TY + target.h / 2;
  const flyT = interpolate(f, [FLY_IN, FLY_END], [0, 1], { easing: Easing.out(Easing.cubic), ...CL });
  const flyDX = (1 - flyT) * 1100, flyDY = (1 - flyT) * 620;
  const shrink = interpolate(f, [FLY_END, LOCK_END - 8, LOCK_END - 3, LOCK_END], [2.2, 1.06, 0.94, 1], { easing: Easing.inOut(Easing.cubic), ...CL });
  const hw = (target.w / 2 + PAD) * shrink, hh = (target.h / 2 + PAD) * shrink;
  const glow = interpolate(f, [LOCK_END, LOCK_END + 3, LOCK_END + 10], [0, 0.55, 0.28], CL);
  const labelT = interpolate(f, [LOCK_END + 2, LABEL_END], [0, 1], { easing: Easing.out(Easing.back(1.8)), ...CL });
  const show = f >= FLY_IN, locked = f >= LOCK_END;
  const imgIn = interpolate(f, [0, 6], [0, 1], CL);
  const corners = [
    { x: TCX - hw, y: TCY - hh, sx: 1, sy: 1 }, { x: TCX + hw, y: TCY - hh, sx: -1, sy: 1 },
    { x: TCX - hw, y: TCY + hh, sx: 1, sy: -1 }, { x: TCX + hw, y: TCY + hh, sx: -1, sy: -1 },
  ];
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: IMG_X, top: IMG_Y, width: W, height: H, borderRadius: 22, overflow: 'hidden', opacity: imgIn, boxShadow: '0 0 0 2px rgba(217,255,0,0.4)' }}>
        <GuideImg studio={ID} file={file} />
      </div>
      {locked && <div style={{ position: 'absolute', left: TX, top: TY, width: target.w, height: target.h, borderRadius: 14, background: '#fff', opacity: glow, mixBlendMode: 'soft-light' }} />}
      {show && (
        <div style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${flyDX}px, ${flyDY}px)` }}>
          {corners.map((c, i) => (
            <div key={i} style={{ position: 'absolute', left: c.x, top: c.y, transform: `scale(${c.sx}, ${c.sy})`, transformOrigin: '0 0', filter: `drop-shadow(0 0 10px ${LIME})` }}>
              <div style={{ position: 'absolute', left: 0, top: 0, width: ARM, height: THICK, background: LIME }} />
              <div style={{ position: 'absolute', left: 0, top: 0, width: THICK, height: ARM, background: LIME }} />
            </div>
          ))}
          {f >= LOCK_END + 2 && (
            <div style={{ position: 'absolute', left: TCX + hw + 18, top: TCY - hh - 6, transform: `scale(${labelT})`, transformOrigin: '0 50%', background: LIME, color: '#05070b', fontFamily: 'Inter, system-ui, sans-serif', fontWeight: 900, fontSize: 26, padding: '10px 18px', borderRadius: 8, whiteSpace: 'nowrap', opacity: Math.min(1, labelT * 1.5) }}>
              {stepLabel(step)}
            </div>
          )}
        </div>
      )}
      <Pill step={step} f={f} a={0} b={8} />
    </AbsoluteFill>
  );
};
