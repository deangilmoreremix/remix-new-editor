// crane-rise-reveal (open). Kept: hold 20f / rise 100f / still 28f; ONE ease-out(quad) progress p drives scale and the aim point together
// (translate = screen centre - aim*scale); per-row pulses triggered by the exact frame the camera's visible top edge crosses a row.
// Changed: surface = the real overview screenshot; its "rows" are the sidebar items (page is mostly empty), so the pulse is a lime lift (white-on-dark: a
// dark overlay would be invisible); start scale 1.9 (texture-sharp cap) instead of 3.2 relative to a 1.2 fit; no CameraMotionBlur (package not installed).
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, CL, Cam, ChapterPill, F_OVER, Stage } from './common';

const HOLD = 20, RISE = 100;
const S0 = 1.9, S1 = 1.2, A0 = { x: 505, y: 620 }, A1 = { x: 720, y: 450 };
const ROWS = [79, 137, 191, 246, 346, 402, 457, 513, 569, 634, 734, 790, 846]; // sidebar item tops (page CSS px), item height ~56
const prog = (f: number) => interpolate(f, [HOLD, HOLD + RISE], [0, 1], { ...CL, easing: Easing.out(Easing.quad) });
const cam = (f: number) => { const p = prog(f); return { s: S0 + (S1 - S0) * p, ax: A0.x + (A1.x - A0.x) * p, ay: A0.y + (A1.y - A0.y) * p }; };
// trigger frame per row = first frame where visTop = ay - 540/s <= row top (rows above the start view get hit as the camera rises)
const TRIG = ROWS.map((top) => { for (let f = 0; f <= HOLD + RISE; f++) { const c = cam(f); if (c.ay - 540 / c.s <= top) return f; } return HOLD + RISE; });

export const Crane: React.FC = () => {
  const f = useCurrentFrame();
  const { s, ax, ay } = cam(f);
  const pulses = (
    <>
      {ROWS.map((top, i) => {
        const a = f - TRIG[i];
        const o = a < 0 ? 0 : a < 4 ? (a / 4) * 0.22 : Math.max(0, 0.22 * (1 - (a - 4) / 18));
        return o > 0 ? <div key={i} style={{ position: 'absolute', left: 0, top, width: 68, height: 56, background: BRAND.lime, opacity: o, borderRadius: 8 }} /> : null;
      })}
    </>
  );
  return (
    <Stage bg={<Backdrop t={f / 180} op={0.9} />}>
      <Cam file={F_OVER} ax={ax} ay={ay} s={s} extra={pulses} />
      <ChapterPill n={1} at={HOLD + RISE - 10} />
    </Stage>
  );
};
