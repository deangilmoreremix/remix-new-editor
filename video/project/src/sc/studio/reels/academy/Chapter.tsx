// One process chapter: smear-multiples (reused card) in a DIFFERENT form from Edit Studio's, hosting the hidden-cut seams at both ends.
// smear kept (all from SmearMultiples.tsx): body = one pure function of the frame, 12f inOut-cubic move with a 3% over-shoot of the travel then a 6f out-cubic settle;
// ghost k renders the body at (f - k*2): 4 full sharp copies, opacity .45/.30/.18/.09, no blur/stretch; speed gate v = |pos(f)-pos(f-1)| over [25,60] px/f; 3f converge
// (ghost delay x (1-cv), opacity out) just before landing; true stillness after the settle (>= 30f here).
// Changed vs the demo AND vs Edit's version: the move is DIAGONAL (screen centre of the real crop -> a corner-ward landing, 460-780 px), the crop starts exactly at its own
// native place on the full real screenshot (no lift to a slot, no dashed slots) and grows 1.1 -> ks along the move; the screenshot behind it blurs and dims as a focus pull.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, Crop, K, OX, OY, Rect, Shot, clamp } from './common';
import { SeamA, SeamC, SeamSpec, leakFilter, shoveA } from './Seam';

const MOVE0 = 38, MOVE1 = 50, SETTLE = 56;
const GHOST = [0.45, 0.3, 0.18, 0.09];

export type ChapterSpec = { n: number; file: string; card: Rect; ks: number; land: [number, number]; seamIn: SeamSpec; seamOut: SeamSpec };

export const Chapter: React.FC<{ spec: ChapterSpec; D: number }> = ({ spec, D }) => {
  const f = useCurrentFrame();
  const { file, card, ks, land, seamIn, seamOut } = spec;
  const sx = OX + (card.x + card.w / 2) * K, sy = OY + (card.y + card.h / 2) * K;
  const dist = Math.hypot(land[0] - sx, land[1] - sy);
  const u = (g: number) => (g < MOVE1
    ? interpolate(g, [MOVE0, MOVE1], [0, 1.03], { easing: Easing.inOut(Easing.cubic), ...clamp })
    : interpolate(g, [MOVE1, SETTLE], [1.03, 1], { easing: Easing.out(Easing.cubic), ...clamp }));
  const placed = (g: number) => { const uu = u(g); const s = K + (ks - K) * Math.min(1, uu); return { cx: sx + (land[0] - sx) * uu, cy: sy + (land[1] - sy) * uu, s }; };
  const speed = Math.abs(u(f) - u(f - 1)) * dist;
  const gate = interpolate(speed, [25, 60], [0, 1], clamp);
  const cv = interpolate(f, [MOVE1 - 2, MOVE1 + 1], [0, 1], { easing: Easing.out(Easing.quad), ...clamp });
  const convFade = f >= MOVE1 - 2 ? 1 - cv : 0;
  const focus = interpolate(f, [MOVE0 - 18, MOVE0 - 4], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const glow = interpolate(f, [MOVE0 - 24, MOVE0 - 12], [0, 1], clamp);

  const card$ = (g: number, extra?: React.CSSProperties) => {
    const p = placed(g);
    return (
      <div style={{ position: 'absolute', left: p.cx - (card.w * p.s) / 2, top: p.cy - (card.h * p.s) / 2, borderRadius: 20, boxShadow: `0 0 0 ${3 * glow}px ${BRAND.lime}, 0 0 ${36 * glow}px ${BRAND.lime}66, 0 20px 50px rgba(0,0,0,${0.55 * focus})`, ...extra }}>
        <Crop file={file} r={card} k={p.s} />
      </div>
    );
  };

  const gIn = f + 0.5, gOut = f - D + 0.5;
  const leakIn = seamIn?.kind === 'C' ? f : null, leakOut = seamOut?.kind === 'C' ? f - D : null;
  const shove = seamOut?.kind === 'A' && gOut > -7 ? shoveA(gOut, seamOut.dir) : seamIn?.kind === 'A' && gIn < 14 ? shoveA(gIn, seamIn.dir) : 0;
  const leakG = leakIn != null ? leakIn : leakOut != null && leakOut > -27 ? leakOut : null;

  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translateX(${shove}px)`, filter: leakG != null ? leakFilter(leakG) : undefined }}>
        <div style={{ position: 'absolute', left: OX, top: OY, filter: `brightness(${1 - 0.75 * focus}) blur(${focus * 6}px)` }}><Shot file={file} k={K} /></div>
        {f >= MOVE0 ? GHOST.map((op, i) => {
          const o = op * Math.max(gate, convFade);
          return o > 0.001 ? <div key={i} style={{ opacity: o }}>{card$(f - (i + 1) * 2 * (1 - cv), { boxShadow: 'none' })}</div> : null;
        }) : null}
        {card$(f)}
      </AbsoluteFill>
      <ChapterPill n={spec.n} />
      {seamIn?.kind === 'A' ? <SeamA g={gIn} dir={seamIn.dir} file={seamIn.file} /> : null}
      {seamOut?.kind === 'A' ? <SeamA g={gOut} dir={seamOut.dir} file={seamOut.file} /> : null}
      {leakG != null ? <SeamC g={leakG} /> : null}
    </AbsoluteFill>
  );
};
