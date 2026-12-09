// light-play-moves D halation-bloom (variant: the glow carrier is a real screenshot crop, not text). Kept: crash-zoom 2.4 -> .94 over f8-15 in-quad (+ opacity 3f), 2f rebound to 1,
// halation layer mounted at the impact frame (blur 22px + brightness 1.8), scale 1->1.3 in 6f out-cubic, opacity 1 -> .35 linear over 20f, then .35 -> .22 over 15f (out-quad) as the resting glow,
// diffusion/decay decoupled, dark surface only. Added after f56: a very slow 1->1.035 push so the long hold is not dead.
import React from 'react';
import { useCurrentFrame, interpolate, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, Crop, Rect, TopPill, clamp, stepFile, stepLabel } from './common';

const ZOOM_START = 8, IMPACT = 15, REBOUND_END = 17, POP_END = IMPACT + 6, FALL_END = POP_END + 20, SETTLE_END = FALL_END + 15;

export const Bloom: React.FC<{ n: number; R: Rect; k: number; dy?: number }> = ({ n, R, k, dy = 0 }) => {
  const f = useCurrentFrame();
  const zoomIn = interpolate(f, [ZOOM_START, IMPACT], [2.4, 0.94], { easing: Easing.in(Easing.quad), ...clamp });
  const rebound = interpolate(f, [IMPACT, REBOUND_END], [0.94, 1], { easing: Easing.out(Easing.quad), ...clamp });
  const push = interpolate(f, [SETTLE_END, SETTLE_END + 120], [1, 1.035], clamp);
  const sc = (f < IMPACT ? zoomIn : rebound) * push;
  const op = interpolate(f, [ZOOM_START, ZOOM_START + 3], [0, 1], clamp);
  const bScale = interpolate(f, [IMPACT, POP_END], [1, 1.3], { easing: Easing.out(Easing.cubic), ...clamp });
  const bFall = interpolate(f, [POP_END, FALL_END], [1, 0.35], clamp);
  const bSettle = interpolate(f, [FALL_END, SETTLE_END], [0.35, 0.22], { easing: Easing.out(Easing.quad), ...clamp });
  const bOp = f < FALL_END ? bFall : bSettle;
  const W = R.w * k, H = R.h * k;
  const box: React.CSSProperties = { position: 'absolute', left: (1920 - W) / 2, top: (1080 - H) / 2 + dy, width: W, height: H };
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <Backdrop file={stepFile(n)} op={0.28} />
      <TopPill n={n} label={stepLabel(n)} />
      {f >= IMPACT && (
        <div style={{ ...box, transform: `scale(${bScale * push})`, opacity: bOp, filter: 'blur(22px) brightness(1.8)' }}>
          <Crop file={stepFile(n)} R={R} k={k} radius={30} />
        </div>
      )}
      <div style={{ ...box, transform: `scale(${sc})`, opacity: op }}>
        <Crop file={stepFile(n)} R={R} k={k} radius={30} style={{ boxShadow: '0 30px 80px rgba(0,0,0,0.6)' }} />
      </div>
    </div>
  );
};
