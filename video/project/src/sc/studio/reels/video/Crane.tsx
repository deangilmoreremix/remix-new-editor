// crane-rise-reveal (opening) on the real "overview" screenshot. Demo kept: transform-origin 0 0, translate = centre - focus*scale,
// one Easing.out(quad) p drives scale AND focus, hold 20f / move 100f (20..120) / still >=30f, per-row pulse fired when the camera's top
// edge (visTop = fy - 540/s) crosses a row top. Changed: world = screenshot (1728x1080), S0 3.2 -> 1.6 (texture is 2880 px wide: 3.2x would be blurry),
// rows = the screenshot's real bands, pulse = lime wash (dark UI: darkening is invisible, lightening reads).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { ChapterPill, ST } from './common';

const HOLD = 20, MOVE_END = 120, S0 = 1.6;
const ease = Easing.out(Easing.quad);
const K = 1080 / 1250; // displayed(2000x1250) y -> world y
const IMG_L = 96, IMG_W = 1728;
const ROWS = [[110, 390], [415, 668], [715, 948], [975, 1250]].map(([a, b]) => ({ top: a * K, h: (b - a) * K }));
const ROW_L = IMG_L + 128 * 0.864, ROW_W = (1966 - 128) * 0.864;
const F0 = { x: 700, y: 740 }, F1 = { x: 960, y: 540 };

const camAt = (frame: number) => {
  const p = Math.min(1, Math.max(0, (frame - HOLD) / (MOVE_END - HOLD)));
  const e = ease(p);
  const s = S0 + (1 - S0) * e;
  const fx = F0.x + (F1.x - F0.x) * e, fy = F0.y + (F1.y - F0.y) * e;
  return { s, tx: 960 - fx * s, ty: 540 - fy * s, visTop: fy - 540 / s };
};
const triggers = ROWS.map((r) => {
  for (let f = HOLD; f <= MOVE_END; f++) if (camAt(f).visTop <= r.top + 1) return f;
  return MOVE_END;
});

export const Crane: React.FC = () => {
  const frame = useCurrentFrame();
  const { s, tx, ty } = camAt(frame);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: 1920, height: 1080, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
        <GuideImg studio={ST} file="overview" style={{ position: 'absolute', left: IMG_L, top: 0, width: IMG_W, height: 1080 }} />
        {triggers.map((t, i) => {
          const op = interpolate(frame, [t, t + 4, t + 22], [0, 0.22, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          if (op <= 0.001) return null;
          return <div key={i} style={{ position: 'absolute', left: ROW_L, top: ROWS[i].top, width: ROW_W, height: ROWS[i].h - 12, borderRadius: 26, background: BRAND.lime, opacity: op * 0.5, boxShadow: `0 0 0 2px ${BRAND.lime}` }} />;
        })}
      </div>
      <ChapterPill n={1} at={MOVE_END - 4} left={230} top={8} />
    </AbsoluteFill>
  );
};
