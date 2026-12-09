// platform-hinge-rise (ui-entrance, FRESH). Kept (PlatformHingeRise.tsx), all in frames: platform scaleX .012->1 over 15f cubic-bezier(.16,1,.3,1); context circle 12-32 (scale .88->1, rise 18px, opacity);
// two subjects 14-30 with cubic-bezier(.4,0,.2,1), rise 112/90 design px (kept as 1.55x / 1.52x of subject height), rotate -18/+18, transform-origin pinned on the ADJACENT bottom corners (left: 100% 100%, right: 0 100%);
// damped 3-half-wave wobble 30-46 (left 1.5deg, right -1.2deg delayed 1f, amplitude*(1-p)^2); subjects clipped by the platform top edge; conclusion tray 52-74 rise 96 design px, opacity .45 in the first 18% then 1;
// 30f+ of stillness. Subjects are deliberately asymmetric (different size/height/shade).
// Changed: shapes are lime/dark, SUBJECTS are real screenshot crops, the tray carries the step pill; the whole timeline is offset by OFF frames so the platform lands near beat 1; geometry scaled to 1920x1080.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, Crop, LIME, NAME, STEPS, cl } from './common';
import { StepPill } from '../../StudioFilm';

export type CropSpec = { x: number; y: number; w: number; h: number; k: number };
const bez = (f: number, a: number, b: number, from = 0, to = 1, e = Easing.bezier(0.16, 1, 0.3, 1)) => interpolate(f, [a, Math.max(a + 1, b)], [from, to], { ...cl, easing: e });
const hingeE = Easing.bezier(0.4, 0, 0.2, 1);
const wob = (f: number, s: number, d: number, a: number) => (f <= s || f >= s + d ? 0 : a * Math.sin(((f - s) / d) * Math.PI * 3) * Math.pow(1 - (f - s) / d, 2));

const PLAT_TOP = 742;
const Subject: React.FC<{ file: string; c: CropSpec; left: number; progress: number; wobble: number; side: 'l' | 'r'; shade: string }> = ({ file, c, left, progress, wobble, side, shade }) => {
  const w = c.w * c.k, h = c.h * c.k;
  const rise = (side === 'l' ? 1.55 : 1.52) * h, rot0 = side === 'l' ? -18 : 18;
  return (
    <div style={{ position: 'absolute', left, top: PLAT_TOP - h, width: w, height: h, clipPath: 'polygon(3% 4%,97% 0,100% 100%,0 100%)', background: shade, transformOrigin: side === 'l' ? '100% 100%' : '0% 100%', transform: `translateY(${interpolate(progress, [0, 1], [rise, 0])}px) rotate(${interpolate(progress, [0, 1], [rot0, 0]) + wobble}deg)` }}>
      <Crop file={file} {...c} />
    </div>
  );
};

export const Hinge: React.FC<{ step: number; L: CropSpec; R: CropSpec }> = ({ step, L, R }) => {
  const f0 = useCurrentFrame();
  const OFF = 8;
  const f = f0 - OFF;
  const file = STEPS[step - 1].file;
  const plat = bez(f, 0, 15, 0.012, 1);
  const ctx = bez(f, 12, 32);
  const lp = bez(f, 14, 30, 0, 1, hingeE), rp = lp;
  const conc = bez(f, 52, 74);
  const lw = wob(f, 30, 16, 1.5), rw = wob(f, 31, 16, -1.2);
  const drift = 1 + 0.012 * Math.min(1, Math.max(0, (f - 104) / 60));
  const lw_ = L.w * L.k;
  return (
    <div style={{ position: 'absolute', inset: 0, background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${drift})`, transformOrigin: '50% 60%' }}>
        {/* context circle (low-energy backdrop) */}
        <div style={{ position: 'absolute', left: 960 - 430, top: 60, width: 860, height: 860, borderRadius: '50%', opacity: ctx, transform: `translateY(${18 * (1 - ctx) * 4}px) scale(${0.88 + 0.12 * ctx})`, background: 'radial-gradient(circle at 50% 40%, rgba(217,255,0,0.16), rgba(217,255,0,0.04) 60%, rgba(217,255,0,0) 72%)', boxShadow: 'inset 0 0 0 2px rgba(217,255,0,0.22)', display: 'grid', placeItems: 'start center', paddingTop: 52, fontFamily: 'Inter, system-ui, sans-serif', fontWeight: 900, fontSize: 34, letterSpacing: 2, color: 'rgba(217,255,0,0.55)' }}>{NAME}</div>
        {/* platform */}
        <div style={{ position: 'absolute', left: 300, top: PLAT_TOP, width: 1320, height: 68, clipPath: 'polygon(4% 0,96% 0,100% 100%,0 100%)', background: `linear-gradient(${LIME} 0 5px, #1b212b 5px)`, transform: `scaleX(${plat})` }} />
        {/* subjects, clipped by the platform top edge */}
        <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 0 ${1080 - PLAT_TOP}px 0)` }}>
          <Subject file={file} c={L} left={954 - lw_} progress={lp} wobble={lw} side="l" shade="#2a3038" />
          <Subject file={file} c={R} left={978} progress={rp} wobble={rw} side="r" shade="#3a414b" />
        </div>
        {/* conclusion tray */}
        <div style={{ position: 'absolute', left: 240, top: 818, width: 1440, height: 320, opacity: interpolate(conc, [0, 0.18, 1], [0, 0.45, 1], cl), transform: `translateY(${(1 - conc) * 96 * 4 * 0.6}px)` }}>
          <div style={{ position: 'absolute', inset: 0, clipPath: 'polygon(16% 0,84% 0,100% 100%,0 100%)', background: 'rgba(217,255,0,0.55)' }} />
          <div style={{ position: 'absolute', left: 0, right: 0, top: 4, bottom: 0, clipPath: 'polygon(16% 0,84% 0,100% 100%,0 100%)', background: '#121720' }} />
          <div style={{ position: 'absolute', left: 0, right: 0, top: 34, display: 'flex', justifyContent: 'center' }}><StepPill n={step} label={STEPS[step - 1].label} /></div>
        </div>
      </div>
    </div>
  );
};
