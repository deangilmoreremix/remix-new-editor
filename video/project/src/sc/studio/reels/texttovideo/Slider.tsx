// before-after-slider-scrub (data) ported from demos/data/before-after-slider-scrub/BeforeAfterSliderScrub.tsx. Kept (all tuned): bar rests at 8% for 14 f, fling 14->26 (12 f) 8%->76% out-cubic, bounce 26->38 76%->70% inOut-cubic,
// pause to f56 (18 f), slow scrub 56->104 (48 f, ~1/5 the fling speed) inOut-quad, handle squish = 1 + min(v/8,1)*.18 from the per-frame speed, the after layer is revealed by clip-path that follows the bar exactly,
// true stillness from f104 to the end of the shot (>= 40 f). before/after are both REAL screenshots with the same layout and camera (the neighbouring step: the same app state with the lime highlight elsewhere).
// DIFFERENT FORM from the first reels (full-frame vertical bar over the whole screenshot): here the slider works on a cropped region of the screenshot inside a lime neon frame, tilted in 3D, and the
// leading edge / axis changes per chapter (right-to-left, bottom-up, left-to-right); bar and handle are lime. Scrub end stop is per chapter so the lime highlight ends on the revealed side.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, CL, Crop, LIME, Pill, Rect, cropSize } from './common';

const T0 = 14, FLING = 26, BOUNCE = 38, HOLD = 56, SCRUB = 104;
export const Slider: React.FC<{
  n: number; before: string; after: string; region: Rect; k: number;
  axis: 'x' | 'y'; fromEnd?: boolean; end: number; rx?: number; ry?: number; cy?: number;
}> = ({ n, before, after, region, k, axis, fromEnd = false, end, rx = 0, ry = 0, cy = 565 }) => {
  const f = useCurrentFrame();
  const posAt = (g: number): number => {
    if (g < FLING) return interpolate(g, [T0, FLING], [8, 76], { easing: Easing.out(Easing.cubic), ...CL });
    if (g < BOUNCE) return interpolate(g, [FLING, BOUNCE], [76, 70], { easing: Easing.inOut(Easing.cubic), ...CL });
    if (g < HOLD) return 70;
    return interpolate(g, [HOLD, SCRUB], [70, end], { easing: Easing.inOut(Easing.quad), ...CL });
  };
  const p = posAt(f);
  const v = Math.abs(posAt(f) - posAt(f - 1));
  const squish = 1 + Math.min(v / 8, 1) * 0.18;
  const [w, h] = cropSize(region, k);
  const L = axis === 'x' ? w : h;
  const barPos = (fromEnd ? 100 - p : p) / 100 * L; // bar position along the axis
  const clip = axis === 'x'
    ? (fromEnd ? `inset(0 0 0 ${barPos}px)` : `inset(0 ${w - barPos}px 0 0)`)
    : (fromEnd ? `inset(${barPos}px 0 0 0)` : `inset(0 0 ${h - barPos}px 0)`);
  const enter = interpolate(f, [0, 12], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: (1920 - w) / 2, top: cy - h / 2, width: w, height: h, opacity: enter, transform: `perspective(2000px) rotateY(${ry * enter}deg) rotateX(${rx * enter}deg) translateY(${(1 - enter) * 30}px)`, borderRadius: 22, boxShadow: `0 0 0 3px ${LIME}, 0 0 38px ${LIME}66, 0 40px 90px rgba(0,0,0,.7)` }}>
        <Crop file={before} r={region} k={k} radius={22} style={{ position: 'absolute', left: 0, top: 0 }} />
        <div style={{ position: 'absolute', inset: 0, clipPath: clip, borderRadius: 22, overflow: 'hidden' }}>
          <Crop file={after} r={region} k={k} radius={22} />
        </div>
        {axis === 'x' ? (
          <>
            <div style={{ position: 'absolute', left: barPos - 3, top: 0, width: 6, height: h, background: LIME, boxShadow: `0 0 18px ${LIME}cc` }} />
            <div style={{ position: 'absolute', left: barPos - 40, top: h / 2 - 40, width: 80, height: 80, borderRadius: 24, background: LIME, boxShadow: `0 0 26px ${LIME}88`, transform: `scaleX(${squish})`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <div style={{ borderTop: '10px solid transparent', borderBottom: '10px solid transparent', borderRight: `14px solid ${BG}` }} />
              <div style={{ borderTop: '10px solid transparent', borderBottom: '10px solid transparent', borderLeft: `14px solid ${BG}` }} />
            </div>
          </>
        ) : (
          <>
            <div style={{ position: 'absolute', top: barPos - 3, left: 0, height: 6, width: w, background: LIME, boxShadow: `0 0 18px ${LIME}cc` }} />
            <div style={{ position: 'absolute', top: barPos - 40, left: w / 2 - 40, width: 80, height: 80, borderRadius: 24, background: LIME, boxShadow: `0 0 26px ${LIME}88`, transform: `scaleY(${squish})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <div style={{ borderLeft: '10px solid transparent', borderRight: '10px solid transparent', borderBottom: `14px solid ${BG}` }} />
              <div style={{ borderLeft: '10px solid transparent', borderRight: '10px solid transparent', borderTop: `14px solid ${BG}` }} />
            </div>
          </>
        )}
      </div>
      <Pill n={n} op={interpolate(f, [4, 14], [0, 1], CL)} />
    </AbsoluteFill>
  );
};
