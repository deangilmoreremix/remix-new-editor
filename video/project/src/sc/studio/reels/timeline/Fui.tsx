// fui-hud-moves, form NOT used the same way as before: (1) multi-panel line-unfold (A applied to three real crops that rebuild the frame, staggered),
// (2) reticle lock-on (B) that locks one target, then RE-LOCKS a second one (one reticle, two different targets),
// (3) line-unfold (A) of a zoomed popup crop over a dimmed real frame.
// Kept: A = scaleX 0.004 -> 1 out poly4 in 5f, then scaleY 3px -> full out cubic in 9f, content fades in 8f (starts 3f before unfold ends, out quad),
// white glow bar 60px while line/dot, panel stage switched by sy > 0.15, outline 2px + glow; B = 4 L corners (ARM 56, THICK 10) fly in 10f out cubic from >= 1000px,
// shrink 2.2 -> 1.06 -> 0.94 -> 1 (inOut cubic) with the overshoot, lock frame target glow 0 -> .55 -> settle, badge pops back(1.8) with the glow; <= 2 locks per film.
// Changed: surfaces = real timeline screenshots, lime outline/corners (BRAND.lime), glow settle .28 -> .14 (white wash on a dark UI), the pop badge is the step number
// (allowed copy) instead of a text tag, no exit phase (the chapter cuts on a beat), second lock = morph of the same reticle with its own overshoot (12f travel).
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, Crop, FILL, Grid, K, SX, SY, Shot, F, sx, sy } from './common';

const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

type PanelSpec = { rect: [number, number, number, number]; k: number; T0: number; x: number; y: number };

/** One line-unfold panel (demo LineUnfoldPanel timings, offset by T0). */
const Unfold: React.FC<{ file: string; rect: [number, number, number, number]; k: number; x: number; y: number; T0: number }> = ({ file, rect, k, x, y, T0 }) => {
  const f = useCurrentFrame();
  const [rx, ry, rw, rh] = rect;
  const W = rw * k, H = rh * k;
  const LINE_END = T0 + 5, UNFOLD_END = LINE_END + 9, CONTENT_END = UNFOLD_END + 8;
  const sX = interpolate(f, [T0, LINE_END], [0.004, 1], { easing: Easing.out(Easing.poly(4)), ...clamp });
  const sY = interpolate(f, [LINE_END, UNFOLD_END], [3 / H, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const co = interpolate(f, [UNFOLD_END - 3, CONTENT_END], [0, 1], { easing: Easing.out(Easing.quad), ...clamp });
  if (f < T0) return null;
  const isPanel = sY > 0.15;
  const outline = 1 - interpolate(f, [CONTENT_END, CONTENT_END + 8], [0, 1], clamp);
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: W, height: H, transform: `scaleX(${sX}) scaleY(${sY})`, transformOrigin: '50% 50%' }}>
      {isPanel ? (
        <>
          <div style={{ position: 'absolute', inset: 0, background: '#0b0e13', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 40px ${BRAND.lime}44`, opacity: 0.4 + 0.6 * outline }} />
          <div style={{ position: 'absolute', inset: 0, opacity: co, overflow: 'hidden' }}><Crop file={file} x={rx} y={ry} w={rw} h={rh} k={k} /></div>
        </>
      ) : <div style={{ width: '100%', height: '100%', background: '#fff', boxShadow: `0 0 60px rgba(255,255,255,.9), 0 0 90px ${BRAND.lime}`, borderRadius: 2 }} />}
    </div>
  );
};

/** Step 3: three crops of the Edit tab unfold one after another and rebuild the screenshot. */
export const PanelsUnfold: React.FC<{ n: number; file: string }> = ({ n, file }) => {
  const R: PanelSpec[] = [
    { rect: [0, 0, 630, 900], k: K, T0: 6, x: sx(0), y: sy(0) },
    { rect: [630, 0, 810, 540], k: K, T0: 16, x: sx(630), y: sy(0) },
    { rect: [630, 540, 810, 360], k: K, T0: 26, x: sx(630), y: sy(540) },
  ];
  return (
    <div style={FILL}>
      <Grid />
      {R.map((p, i) => <Unfold key={i} file={file} {...p} />)}
      <ChapterPill n={n} at={8} />
    </div>
  );
};

const ARM = 56, THICK = 10, PAD = 14;
type Tgt = { x: number; y: number; w: number; h: number };
const FLY_IN = 14, FLY_END = 24, LOCK1 = 46, MOVE0 = 74, LOCK2 = 94;

/** Step 5: one reticle, two different locks (the selected clip, then the inspector panel). Targets in css px of the screenshot. */
export const ReticleRelock: React.FC<{ n: number; file: string; t1: Tgt; t2: Tgt }> = ({ n, file, t1, t2 }) => {
  const f = useCurrentFrame();
  const g = (t: Tgt) => ({ x: sx(t.x), y: sy(t.y), w: t.w * K, h: t.h * K });
  const a = g(t1), b = g(t2);
  const mv = interpolate(f, [MOVE0, MOVE0 + 12], [0, 1], { easing: Easing.inOut(Easing.cubic), ...clamp });
  const cx = (a.x + a.w / 2) * (1 - mv) + (b.x + b.w / 2) * mv;
  const cy = (a.y + a.h / 2) * (1 - mv) + (b.y + b.h / 2) * mv;
  const bw = a.w * (1 - mv) + b.w * mv, bh = a.h * (1 - mv) + b.h * mv;
  const flyT = interpolate(f, [FLY_IN, FLY_END], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const s1 = interpolate(f, [FLY_END, LOCK1 - 8, LOCK1 - 3, LOCK1], [2.2, 1.06, 0.94, 1], { easing: Easing.inOut(Easing.cubic), ...clamp });
  // second lock: reticle opens a little during the travel, then snaps back with the same overshoot
  const s2 = interpolate(f, [MOVE0, MOVE0 + 6, LOCK2 - 8, LOCK2 - 3, LOCK2], [1, 1.5, 1.06, 0.94, 1], { easing: Easing.inOut(Easing.cubic), ...clamp });
  const shrink = f < MOVE0 ? s1 : s2;
  const hw = (bw / 2 + PAD) * shrink, hh = (bh / 2 + PAD) * shrink;
  const glow1 = interpolate(f, [LOCK1, LOCK1 + 3, LOCK1 + 10, MOVE0, MOVE0 + 6], [0, 0.55, 0.14, 0.14, 0], clamp);
  const glow2 = interpolate(f, [LOCK2, LOCK2 + 3, LOCK2 + 10], [0, 0.55, 0.14], clamp);
  const badge = (at: number) => interpolate(f, [at + 2, at + 12], [0, 1], { easing: Easing.out(Easing.back(1.8)), ...clamp });
  const corners = [{ x: cx - hw, y: cy - hh, sx: 1, sy: 1 }, { x: cx + hw, y: cy - hh, sx: -1, sy: 1 }, { x: cx - hw, y: cy + hh, sx: 1, sy: -1 }, { x: cx + hw, y: cy + hh, sx: -1, sy: -1 }];
  const glowBox = (t: { x: number; y: number; w: number; h: number }, o: number) => (f >= LOCK1 && o > 0 ? <div style={{ position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h, borderRadius: 10, background: '#fff', opacity: o, mixBlendMode: 'overlay', pointerEvents: 'none' }} /> : null);
  const bn = f < MOVE0 ? badge(LOCK1) : 0;
  const bn2 = f >= LOCK2 ? badge(LOCK2) : 0;
  const pop = (o: number, left: number, top: number) => o > 0 ? (
    <div style={{ position: 'absolute', left, top, width: 56, height: 56, borderRadius: 28, background: BRAND.lime, color: '#05070b', display: 'grid', placeItems: 'center', font: `900 32px ${BRAND.font}`, transform: `scale(${o})`, opacity: Math.min(1, o * 1.5), boxShadow: `0 0 30px ${BRAND.lime}88` }}>{n}</div>
  ) : null;
  return (
    <div style={FILL}>
      <Grid />
      <div style={{ position: 'absolute', left: SX, top: SY, borderRadius: 14, overflow: 'hidden' }}><Shot file={file} k={K} /></div>
      {glowBox(a, glow1)}
      {glowBox(b, glow2)}
      {f >= FLY_IN && (
        <div style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${(1 - flyT) * 1100}px, ${(1 - flyT) * 620}px)` }}>
          {corners.map((c, i) => (
            <div key={i} style={{ position: 'absolute', left: c.x, top: c.y, transform: `scale(${c.sx}, ${c.sy})`, transformOrigin: '0 0', filter: `drop-shadow(0 0 8px ${BRAND.lime}cc)` }}>
              <div style={{ position: 'absolute', left: 0, top: 0, width: ARM, height: THICK, background: BRAND.lime }} />
              <div style={{ position: 'absolute', left: 0, top: 0, width: THICK, height: ARM, background: BRAND.lime }} />
            </div>
          ))}
          {pop(bn, Math.min(1840, cx + hw + 14), cy - hh - 28)}
          {pop(bn2, Math.min(1840, cx - hw - 70), cy - hh + 10)}
        </div>
      )}
      <ChapterPill n={n} at={4} />
    </div>
  );
};

/** Step 7: a zoomed crop of the popup unfolds from a line over the dimmed real frame. */
export const PopupUnfold: React.FC<{ n: number; file: string; rect: [number, number, number, number]; k: number }> = ({ n, file, rect, k }) => {
  const f = useCurrentFrame();
  const [rx, ry, rw, rh] = rect;
  const W = rw * k, H = rh * k;
  const T0 = 14;
  const dim = interpolate(f, [0, 12], [1, 0.3], clamp);
  return (
    <div style={FILL}>
      <Grid />
      <div style={{ position: 'absolute', left: SX, top: SY, borderRadius: 14, overflow: 'hidden', filter: `brightness(${dim})` }}><Shot file={file} k={K} /></div>
      <Unfold file={file} rect={[rx, ry, rw, rh]} k={k} x={(1920 - W) / 2 + 40} y={(1080 - H) / 2 + 40} T0={T0} />
      <ChapterPill n={n} at={4} />
    </div>
  );
};
void F;
