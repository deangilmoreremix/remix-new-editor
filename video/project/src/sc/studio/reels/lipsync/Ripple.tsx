// STEPS 6-7: radial-ripple-phone-chips (effects). Four concentric discs breathe out of phase like water, a device sits dead centre with its
// screen content drifting at constant speed, and two chips spring-pop in beside it, one after the other, then float.
// Kept (RadialRipplePhoneChips.tsx, design space 480x270 via DesignStage, t = f/168): rings 560/440/320/210 each scale 1 +- .06 over
// 1.5 periods, neighbouring phase 1.7 rad, stacked large -> small; device radius 22 / padding 7 / drop shadow 0 24 50; content drift LINEAR
// (no ease) over t .08..~.98; chips: opacity jumps in .08, scale .8 -> 1 outBack over .12, left t0 .22, right t0 .40, then
// sin float +-3px (2 periods) blended in over t0+.12..t0+.3; chip offset 86 from centre (phone variant).
// Changed: dark brand skin (rings are near-black blues with a hairline of lime, chips have a lime outline); the "phone feed" is a real
// screenshot window (history rail for step 6, the result player for step 7) and the chips are real crops of the app's own buttons (or the
// step label), never typed text; drift is 60 design px (not 150) because the screenshot rail is shorter than the demo feed; step 7 uses a
// landscape device (the result is 16:9) with the chips parked on its corners; the shot is cut at t ~ .88 (168f timeline in 148f).
import React from 'react';
import { E, lerp, seg } from '../../../Motion';
import { DesignStage } from '../../../Motion';
import { BRAND } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { useCurrentFrame } from 'remotion';
import { BASE, Crop, LIME, Pill } from './common';

export const rippleSfx = (): StudioSfx[] => [
  { at: Math.round(0.22 * 168) - 2, src: 'sparkle-touch', vol: 0.32 }, { at: Math.round(0.4 * 168) - 2, src: 'sparkle-touch', vol: 0.26 },
];
const RCOL = ['#090c12', '#0d121b', '#121825', '#181f2f'];
const RSZ = [560, 440, 320, 210];
const RINGS = RSZ.map((size, i) => ({ size, color: RCOL[i], phase: i * 1.7 }));

type Chip = { kind: 'text'; text: string } | { kind: 'crop'; file: string; x: number; y: number; w: number; h: number; ks: number };
type Variant = {
  file: string; sx: number; sy: number; kd: number; // screen window origin (source px) and design px per source px
  dw: number; dh: number; scroll: number; // screen size in design px; drift in design px (applied to source y)
  push: number; // slow push-in on the screen (landscape variant), 1 = none
  chipL: Chip; chipR: Chip; posL: React.CSSProperties; posR: React.CSSProperties;
};
const GEN = { kind: 'crop', file: 'overview', x: 1296, y: 530, w: 96, h: 46, ks: 0.5 } as const;
export const VARIANTS: Variant[] = [
  { file: 'pending-job-recovery-and-history', sx: 1273, sy: 0, kd: 0.575, dw: 96, dh: 250, scroll: 60, push: 1,
    chipL: { kind: 'crop', file: 'overview', x: 655, y: 534, w: 118, h: 40, ks: 0.5 }, chipR: GEN,
    posL: { top: '38%', right: 'calc(50% + 72px)' }, posR: { top: '56%', left: 'calc(50% + 72px)' } },
  { file: 'result-actions', sx: 275, sy: 175, kd: 0.3, dw: 286.5, dh: 162.3, scroll: 0, push: 1.06,
    chipL: { kind: 'crop', file: 'result-actions', x: 427, y: 745, w: 122, h: 34, ks: 0.5 }, chipR: { kind: 'crop', file: 'result-actions', x: 767, y: 745, w: 144, h: 34, ks: 0.5 },
    posL: { top: '16%', left: 'calc(50% - 215px)' }, posR: { top: '76%', right: 'calc(50% - 215px)' } },
];

const ChipView: React.FC<{ c: Chip }> = ({ c }) =>
  c.kind === 'text' ? <>{c.text}</> : <Crop file={c.file} x={c.x} y={c.y} w={c.w} h={c.h} scale={c.ks} style={{ borderRadius: 999 }} />;

export const RadialRipple: React.FC<{ i: number; v: 0 | 1 }> = ({ i, v }) => {
  const f = useCurrentFrame();
  const t = f / 168;
  const V = VARIANTS[v];
  const chipStyle = (t0: number, ph: number): React.CSSProperties => {
    const p = seg(t, t0, t0 + 0.12, E.outBack);
    const fl = Math.sin(t * Math.PI * 2 * 2 + ph) * 3 * seg(t, t0 + 0.12, t0 + 0.3);
    return { opacity: seg(t, t0, t0 + 0.08), transform: `scale(${lerp(p, 0.8, 1)}) translateY(${fl}px)` };
  };
  const chipBase = (c: Chip): React.CSSProperties => ({
    position: 'absolute', padding: c.kind === 'text' ? '9px 18px' : 3, borderRadius: 999, background: '#05070b', color: '#fff',
    font: `900 13px ${BRAND.font}`, whiteSpace: 'nowrap', border: `1px solid ${LIME}`, boxShadow: `0 10px 26px rgba(0,0,0,.55), 0 0 12px ${LIME}44`,
  });
  const drift = seg(t, 0.08, 0.98) * V.scroll; // design px, linear
  const push = 1 + (V.push - 1) * seg(t, 0.05, 1);
  const k = V.kd;
  return (
    <>
      <DesignStage bg={BASE}>
        <div style={{ position: 'absolute', inset: 0, background: BASE, overflow: 'hidden' }}>
          {RINGS.map(({ size, color, phase }, r) => (
            <div key={r} style={{ position: 'absolute', left: '50%', top: '50%', width: size, height: size, margin: `${-size / 2}px 0 0 ${-size / 2}px`, borderRadius: '50%', background: color, boxShadow: `inset 0 0 0 0.4px ${LIME}2e`, transform: `scale(${1 + 0.06 * Math.sin(t * Math.PI * 2 * 1.5 + phase)})` }} />
          ))}
          {/* device */}
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: V.dw, height: V.dh, margin: `${-V.dh / 2}px 0 0 ${-V.dw / 2}px`, borderRadius: 22, background: '#0b0c10', padding: 7, boxSizing: 'content-box', boxShadow: `0 24px 50px rgba(0,0,0,.7), 0 0 0 0.6px ${LIME}88, 0 0 22px ${LIME}22` }}>
            <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 16, background: BASE, overflow: 'hidden' }}>
              <div style={{ position: 'absolute', left: 0, top: 0, width: V.dw, height: V.dh, transform: `scale(${push})`, transformOrigin: '50% 50%' }}>
                <Shot file={V.file} left={-V.sx * k} top={-V.sy * k - drift} scale={k} />
              </div>
            </div>
          </div>
          <div style={{ ...chipBase(V.chipL), ...V.posL, ...chipStyle(0.22, 0) }}><ChipView c={V.chipL} /></div>
          <div style={{ ...chipBase(V.chipR), ...V.posR, ...chipStyle(0.4, 1.8) }}><ChipView c={V.chipR} /></div>
        </div>
      </DesignStage>
      <Pill i={i} from={4} left />
    </>
  );
};

import { GuideImgAt } from './common';
const Shot: React.FC<{ file: string; left: number; top: number; scale: number }> = ({ file, left, top, scale }) => <GuideImgAt file={file} left={left} top={top} scale={scale} />;
