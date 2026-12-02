// chip-grid-single-select-blackout (interaction) ported from demos/interaction/chip-grid-single-select-blackout/ChipGridSingleSelectBlackout.tsx.
// Kept (all tuned, t = frame/150): chips fade in one by one outQuad (window .04, start .05), selection FS = .44, ONE-FRAME grey press flash
// rgba(120,120,120,.5) seg(FS,FS+.006)*(1-seg(FS+.006,FS+.014)), linear 5 f "blackout" FS+.008 -> FS+.04, press bounce 1+sin(pr*pi)*.04 over FS+.008 -> FS+.075,
// the other chips drop to 18% (outQuad FS+.008 -> FS+.075) with transform locked to none (POSITIONS NEVER MOVE), they go to 0 over FS+.30 -> .35, the selected chip
// lifts over FS+.30 -> .42 inOutCubic (translate up, back to the centre line by cx, scale -> .82), the result row fades in FS+.36 -> .42 and deepens (the demo's word-by-word
// DIM -> TXT darkening) until .98.
// Changed: chips are real cropped pixels of the step screenshot at their real relative positions (not re-laid out); "blackout" on a dark UI becomes the
// lime-solid selected state (the real chip, colour-inverted and multiplied with lime, so the label reads dark on lime); the 3+2 text chips are the real chips of the step
// (stagger compressed so all of them are in by t=.2); the demo's formula row becomes the real control that follows in the screenshot.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Cr, Full, R, Pill, stepFile, stepLabel, clamp } from './common';
import { interpolate } from 'remotion';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const FS = 0.44;

export type ChipCfg = {
  n: number;
  label: R; chips: R[]; target: number; tight: R; // tight = the chip's own rounded bounds (display px)
  follow: R; step: number; // chip fade-in stagger
  s: number; gy: number; ly: number; fy: number; lift: number; radius: number;
};

export const Chip: React.FC<{ cfg: ChipCfg }> = ({ cfg }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 150);
  const file = stepFile(cfg.n);
  const { s } = cfg;
  const minX = Math.min(...cfg.chips.map((c) => c[0])), maxX = Math.max(...cfg.chips.map((c) => c[2]));
  const minY = Math.min(...cfg.chips.map((c) => c[1]));
  const gx = (1920 - (maxX - minX) * s) / 2;
  const px = (x: number) => gx + (x - minX) * s;
  const py = (y: number) => cfg.gy + (y - minY) * s;

  // target chip (tight rect)
  const T = cfg.tight;
  const tw = (T[2] - T[0]) * s, th = (T[3] - T[1]) * s;
  const tcx = px(T[0]) + tw / 2;
  const flashO = seg(t, FS, FS + 0.006) * (1 - seg(t, FS + 0.006, FS + 0.014));
  const bk = seg(t, FS + 0.008, FS + 0.04, E.linear);
  const pr = seg(t, FS + 0.008, FS + 0.075, E.linear);
  const sc = 1 + Math.sin(pr * Math.PI) * 0.04 * (pr > 0 ? 1 : 0);
  const lift = seg(t, FS + 0.3, FS + 0.42, E.inOutCubic);
  const fade = seg(t, FS + 0.008, FS + 0.075, E.outQuad);
  const gone = seg(t, FS + 0.3, FS + 0.35, E.outQuad);
  const capShow = seg(t, FS + 0.36, FS + 0.42);
  const capInn = seg(t, FS + 0.37, 0.98);
  const fr = cfg.follow;

  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      {/* the highlighted label of the step (the "title" of the demo) */}
      <div style={{ position: 'absolute', left: px(cfg.label[0]), top: cfg.ly, opacity: seg(t, 0.02, 0.1, E.outQuad) }}>
        <div style={{ WebkitMaskImage: 'linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent)', maskImage: 'linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent)' }}>
          <div style={{ WebkitMaskImage: 'linear-gradient(to right, transparent, #000 1%, #000 99%, transparent)', maskImage: 'linear-gradient(to right, transparent, #000 1%, #000 99%, transparent)' }}>
            <Cr file={file} r={cfg.label} s={s} />
          </div>
        </div>
      </div>
      {cfg.chips.map((r, i) => {
        const isT = i === cfg.target;
        const d = 0.05 + i * cfg.step;
        const inP = seg(t, d, d + 0.04, E.outQuad);
        if (!isT) {
          const o = inP * lerp(fade, 1, 0.18) * (1 - gone);
          return (
            <div key={i} style={{ position: 'absolute', left: px(r[0]), top: py(r[1]), opacity: o, transform: 'none' }}>
              <Cr file={file} r={r} s={s} />
            </div>
          );
        }
        return (
          <div key={i} style={{ position: 'absolute', left: px(T[0]), top: py(T[1]), width: tw, height: th, opacity: inP, transformOrigin: 'center center', transform: `translate(${(960 - tcx) * lift}px, ${-cfg.lift * lift}px) scale(${sc * lerp(lift, 1, 0.82)})` }}>
            <Cr file={file} r={T} s={s} radius={cfg.radius} />
            {/* blackout -> lime-solid selected state: colour-inverted real chip multiplied with lime */}
            <div style={{ position: 'absolute', inset: 0, opacity: bk, isolation: 'isolate', borderRadius: cfg.radius, overflow: 'hidden' }}>
              <div style={{ position: 'absolute', inset: 0, filter: 'invert(1) grayscale(1) contrast(2.4) brightness(0.9)' }}>
                <Cr file={file} r={T} s={s} />
              </div>
              <div style={{ position: 'absolute', inset: 0, background: BRAND.lime, mixBlendMode: 'multiply' }} />
            </div>
            <div style={{ position: 'absolute', inset: 0, borderRadius: cfg.radius, background: 'rgba(120,120,120,.5)', opacity: flashO }} />
          </div>
        );
      })}
      {/* the control that follows the selection (the demo's formula row) */}
      <div style={{ position: 'absolute', left: px(fr[0]), top: cfg.fy, opacity: capShow * lerp(clamp01(capInn), 0.35, 1) }}>
        <Cr file={file} r={fr} s={s} />
      </div>
      <Pill n={cfg.n} label={stepLabel(cfg.n)} op={interpolate(f, [4, 16], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
void Full;

// ---- real rects (2000x1250 display px of the masked screenshots) ----
const LABEL: R = [170, 628, 1925, 690];
export const CHIP3: ChipCfg = {
  n: 3, label: LABEL,
  chips: [[196, 703, 759, 745], [766, 703, 1329, 745], [1336, 703, 1898, 745]], target: 0, tight: [196, 703, 759, 745],
  follow: [196, 890, 1892, 1222], step: 0.028, s: 1.0, gy: 354, ly: 190, fy: 560, lift: 90, radius: 21,
};
const B1 = [196, 304.5, 438, 578.5, 737, 859, 1008.5, 1168, 1297.5, 1496, 1615.5, 1749.5, 1876];
const B2 = [196, 334.5, 477, 586, 740.5, 917.5, 1012.5, 1144, 1362];
export const CHIP4: ChipCfg = {
  n: 4, label: LABEL,
  chips: [
    ...B1.slice(0, -1).map((x, i): R => [x, 687, B1[i + 1], 727]),
    ...B2.slice(0, -1).map((x, i): R => [x, 736, B2[i + 1], 776]),
  ],
  target: 0, tight: [196, 688, 303, 726],
  follow: [196, 802, 1898, 895], step: 0.0085, s: 1.0, gy: 390, ly: 220, fy: 640, lift: 90, radius: 19,
};
