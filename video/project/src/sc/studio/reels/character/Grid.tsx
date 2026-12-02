// avatar-grid-radial-build-colorize (data) ported from demos/data/avatar-grid-radial-build-colorize/AvatarGridRadialBuildColorize.tsx.
// Kept (design 480x270 -> x4): 8x7 grid, gap 10, inset 16, centre 3x6 cells kept (hidden, not removed), ring = round(hypot(c-3.5,(r-3)/.85)), delay (ring*4+rand*3)/168 + 0.09,
// opacity window .018 + scale .8->1 window .03 outQuad (no translate), ~15% (rand(i+900)<.15) cards colourise at rand(i+1600) in .30-.60 with a .036 window, background / border / dot driven by ONE curve,
// title in at .02-.10 (scale .98->1), legend slot in at .26 (outQuad). Timeline normalised on the 168 f demo.
// Changed: white cards -> dark cards with a lime colourise (instead of red), card contents = real crops (hero portraits, gallery thumbs, sidebar icons) instead of initials/glyphs,
// title = a real crop of the step screenshot (the control being used) in the centre hole, legend slot = the step pill (no legend words).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, rand, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { StepPill } from '../../StudioFilm';
import { Crop, Rect, STEPS, faceTile, galleryTile, iconTile, stepFile } from './common';

const COLS = 8, ROWS = 7, GAP = 40, DEMO = 168;
const CW = (1920 - 128 - (COLS - 1) * GAP) / COLS, CH = (1080 - 128 - (ROWS - 1) * GAP) / ROWS;
const mixc = (a: [number, number, number], b: [number, number, number], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
const BASE: [number, number, number] = [14, 17, 24], FLAG: [number, number, number] = [48, 58, 6];
const EDGE: [number, number, number] = [36, 42, 54], LIME: [number, number, number] = [217, 255, 0], DOT: [number, number, number] = [107, 114, 128];

const CELLS = Array.from({ length: ROWS * COLS }, (_, i) => {
  const r = Math.floor(i / COLS), c = i % COLS;
  const hidden = r >= 2 && r <= 4 && c >= 1 && c <= 6;
  const kind = Math.floor(rand(i * 9.1) * 3);
  const pick = Math.floor(rand(i * 3.7) * 10);
  const ring = Math.round(Math.hypot(c - 3.5, (r - 3) / 0.85));
  const delay = (ring * 4 + rand(i + 40) * 3) / DEMO;
  return { hidden, kind, pick, delay, flagged: rand(i + 900) < 0.15, at: 0.3 + rand(i + 1600) * 0.3 };
});

export const Grid: React.FC<{ n: number; rect: Rect; k: number; seed?: number }> = ({ n, rect, k }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / DEMO);
  const tIn = seg(t, 0.02, 0.1, E.outQuad), legend = seg(t, 0.26, 0.36, E.outQuad);
  const holeX = 64 + CW + GAP, holeY = 64 + 2 * (CH + GAP), holeW = 6 * CW + 5 * GAP, holeH = 3 * CH + 2 * GAP;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      {CELLS.map((cl, i) => {
        const r = Math.floor(i / COLS), c = i % COLS;
        const s0 = 0.09 + cl.delay;
        const o = seg(t, s0, s0 + 0.018), sc = seg(t, s0, s0 + 0.03, E.outQuad);
        const cT = cl.flagged ? seg(t, cl.at, cl.at + 0.036, E.outQuad) : 0;
        const tile = cl.kind === 0 ? iconTile(cl.pick) : cl.kind === 1 ? faceTile(cl.pick) : galleryTile(cl.pick);
        const kk = cl.kind === 0 ? 1.9 : CW / tile.rect.w;
        return (
          <div key={i} style={{ position: 'absolute', left: 64 + c * (CW + GAP), top: 64 + r * (CH + GAP), width: CW, height: CH, boxSizing: 'border-box', borderRadius: 26, overflow: 'hidden', background: mixc(BASE, FLAG, cT), border: `4px solid ${mixc(EDGE, LIME, cT)}`, boxShadow: cT > 0 ? `0 0 ${36 * cT}px ${BRAND.lime}66` : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: o, visibility: cl.hidden ? 'hidden' : 'visible', transform: `scale(${lerp(sc, 0.8, 1)})` }}>
            <Crop file={tile.file} rect={tile.rect} k={kk} />
            <div style={{ position: 'absolute', inset: 0, background: BRAND.lime, opacity: 0.2 * cT }} />
            <div style={{ position: 'absolute', right: 12, top: 12, width: 18, height: 18, borderRadius: '50%', background: mixc(DOT, LIME, cT), boxShadow: '0 0 0 3px rgba(5,7,11,0.8)' }} />
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: holeX, top: holeY, width: holeW, height: 320, opacity: tIn, transform: `scale(${lerp(tIn, 0.98, 1)})`, zIndex: 5 }}>
        <Crop file={stepFile(n)} rect={rect} k={k} radius={28} style={{ border: `4px solid ${BRAND.lime}`, boxShadow: `0 0 50px ${BRAND.lime}55, 0 30px 80px rgba(0,0,0,0.7)`, boxSizing: 'content-box' }} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: holeY + 320 + 22, display: 'flex', justifyContent: 'center', opacity: legend, transform: `translateY(${(1 - legend) * 14}px)`, zIndex: 6 }}>
        <StepPill n={n} label={STEPS[n - 1].label} />
      </div>
    </AbsoluteFill>
  );
};
