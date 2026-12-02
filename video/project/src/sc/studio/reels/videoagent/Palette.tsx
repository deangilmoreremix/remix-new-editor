import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { At, BG, CL, CleanRender, Crop, F, LIME, PageGroup, Patch, Pill, Ripples, TypedBars, cam, outCubic } from './common';
import { GuideImg } from '../../StudioFilm';
import { STUDIO_ID } from './common';

// command-palette-summon (demo kept): dim + blur on the whole page, panel drops 20px with a +8px overshoot, rows float up
// 4f apart, (typed keys collapse rows by height), first row highlighted, hard still at the end. Dim 0.6 (>= tuned 0.45), blur 10px.
const dropY = (f: number, t0: number) =>
  f < t0 + 9 ? interpolate(f, [t0, t0 + 9], [-20, 8], { ...CL, easing: Easing.out(Easing.cubic) }) : interpolate(f, [t0 + 9, t0 + 15], [8, 0], { ...CL, easing: Easing.inOut(Easing.cubic) });

const Dim: React.FC<{ d0: number; d1: number }> = ({ d0, d1 }) => {
  const f = useCurrentFrame();
  const dim = interpolate(f, [d0, d1], [0, 0.6], CL);
  return <div style={{ position: 'absolute', inset: 0, background: `rgba(5,7,11,${dim})`, zIndex: 2 }} />;
};
const blurOf = (f: number, d0: number, d1: number) => (f < d0 ? undefined : `blur(${interpolate(f, [d0, d1], [0, 10], CL)}px)`);

// ---------- step 1: the agent's own prompt examples become the candidate rows ----------
const T1 = { DIM0: 12, DIM1: 22, PANEL_IN: 18, ROWS: 32, KEY1: 62, KEY2: 78, HL: 94, BLINK_END: 104 };
const CHIPS = [
  { x: 517, w: 112, exitAt: 0 }, // Typewriter text
  { x: 760, w: 116, exitAt: 0 }, // Metric counters
  { x: 637, w: 115, exitAt: 2 }, // Chat messages
  { x: 884, w: 81, exitAt: 1 },  // Bar chart
  { x: 973, w: 128, exitAt: 1 }, // Doge screensaver
];
const ROW_H = 72, ROW_GAP = 8, EXIT_DUR = 10;

const ChipRow: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const { x, w, exitAt } = CHIPS[i];
  const inStart = T1.ROWS + i * 4;
  const exitStart = exitAt === 1 ? T1.KEY1 + 3 : exitAt === 2 ? T1.KEY2 + 3 : null;
  if (exitStart !== null && f >= exitStart + EXIT_DUR) return null; // unmounted, not opacity 0
  const inOp = interpolate(f, [inStart, inStart + 8], [0, 1], CL);
  const inY = interpolate(f, [inStart, inStart + 8], [12, 0], { ...CL, easing: outCubic });
  const exitT = exitStart === null ? 1 : interpolate(f, [exitStart, exitStart + EXIT_DUR], [1, 0], { ...CL, easing: Easing.inOut(Easing.cubic) });
  const hl = i === 0 ? interpolate(f, [T1.HL, T1.HL + 10], [0, 1], CL) : 0;
  return (
    <div style={{ height: (ROW_H + ROW_GAP) * exitT, opacity: inOp * exitT, overflow: 'hidden' }}>
      <div style={{ height: ROW_H, borderRadius: 12, background: hl > 0 ? `rgba(217,255,0,${0.14 * hl})` : 'transparent', boxShadow: hl > 0 ? `inset 4px 0 0 rgba(217,255,0,${hl})` : 'none', display: 'flex', alignItems: 'center', padding: '0 22px', boxSizing: 'border-box', transform: `translateY(${inY}px)` }}>
        <Crop file={F.overview} x={x - 3} y={706} w={w + 6} h={28} scale={2} style={{ mixBlendMode: 'lighten' }} />
      </div>
    </div>
  );
};

export const PaletteAgent: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const typed = (f >= T1.KEY1 ? 1 : 0) + (f >= T1.KEY2 ? 1 : 0);
  const cursorOn = f >= T1.BLINK_END ? true : (f - T1.PANEL_IN) % 16 < 8;
  const op = interpolate(f, [T1.PANEL_IN, T1.PANEL_IN + 7], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, filter: blurOf(f, T1.DIM0, T1.DIM1) }}>
        <GuideImg studio={STUDIO_ID} file={F.overview} style={{ position: 'absolute', left: 96, top: 0, width: 1728, height: 1080 }} />
      </div>
      <Dim d0={T1.DIM0} d1={T1.DIM1} />
      {f >= T1.PANEL_IN && (
        <div style={{ position: 'absolute', left: 570, top: 270, width: 780, transform: `translateY(${dropY(f, T1.PANEL_IN)}px)`, opacity: op, zIndex: 5, background: '#0a0a0a', borderRadius: 18, boxShadow: `0 0 0 2px ${LIME}, 0 0 34px ${LIME}66, 0 28px 90px rgba(0,0,0,0.6)`, padding: 20, boxSizing: 'border-box' }}>
          <div style={{ height: 76, borderRadius: 12, background: '#1a1a1a', display: 'flex', alignItems: 'center', gap: 14, padding: '0 18px', boxSizing: 'border-box' }}>
            <Crop file={F.overview} x={116} y={233} w={32} h={32} scale={1.3} style={{ mixBlendMode: 'lighten' }} />
            {Array.from({ length: typed }).map((_, c) => <div key={c} style={{ width: 28, height: 38, borderRadius: 6, background: 'rgba(255,255,255,0.8)' }} />)}
            {cursorOn && <div style={{ width: 4, height: 42, background: LIME, borderRadius: 2 }} />}
            {typed === 0 && <Crop file={F.overview} x={385} y={541} w={385} h={25} scale={1.5} />}
          </div>
          <div style={{ paddingTop: 14 }}>{CHIPS.map((_, r) => <ChipRow key={r} i={r} />)}</div>
        </div>
      )}
      <Pill i={i} />
    </AbsoluteFill>
  );
};
export const paletteAgentSfx = () => [{ at: 12, src: 'sweep-short', vol: 0.22, dur: 24 }, { at: 18, src: 'sparkle-touch', vol: 0.3 }, { at: T1.KEY1, src: 'keyboard', vol: 0.22, dur: 10 }, { at: T1.KEY2, src: 'keyboard', vol: 0.22, dur: 10 }, { at: T1.HL, src: 'sparkle', vol: 0.2 }];

// ---------- step 4: the real settings dialog is the panel (summoned in place) ----------
const T4 = { RING: 8, DIM0: 26, DIM1: 36, PANEL_IN: 32, ROWS: 46, GAP: 5, POP: 84 };
const DLG = { x: 541, y: 384, w: 427, h: 335 };
const BANDS = [[384, 470], [470, 522], [522, 630], [630, 719]];

export const PaletteSettings: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const c = cam(720, 450, 1);
  const op = interpolate(f, [T4.PANEL_IN, T4.PANEL_IN + 7], [0, 1], CL);
  const ring = interpolate(f, [T4.RING, T4.RING + 5], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, filter: blurOf(f, T4.DIM0, T4.DIM1) }}>
        <PageGroup {...c}><CleanRender /></PageGroup>
      </div>
      <Dim d0={T4.DIM0} d1={T4.DIM1} />
      {/* the lit Settings control (the trigger), kept above the dim as in the guide frame */}
      <PageGroup {...c} style={{ zIndex: 3, opacity: ring }}><At file={F.settings} x={1262} y={788} w={146} h={74} /></PageGroup>
      {f >= T4.PANEL_IN && (
        <PageGroup {...c} style={{ zIndex: 5, opacity: op, transform: `translate(${c.tx}px, ${c.ty + dropY(f, T4.PANEL_IN)}px) scale(${c.k})` }}>
          <div style={{ position: 'absolute', left: DLG.x, top: DLG.y, width: DLG.w, height: DLG.h, borderRadius: 14, background: '#101010', boxShadow: '0 28px 90px rgba(0,0,0,0.6)' }} />
          {BANDS.map(([y0, y1], b) => {
            const s = T4.ROWS + b * T4.GAP;
            const o = interpolate(f, [s, s + 8], [0, 1], CL), y = interpolate(f, [s, s + 8], [12, 0], { ...CL, easing: outCubic });
            if (f < s) return null;
            return <At key={b} file={F.settings} x={DLG.x} y={y0} w={DLG.w} h={y1 - y0} style={{ opacity: o, transform: `translateY(${y}px)` }} />;
          })}
          <Ripples x={656} y={570} s={T4.POP} r1={60} r2={84} />
        </PageGroup>
      )}
      <Pill i={i} />
    </AbsoluteFill>
  );
};
export const paletteSettingsSfx = () => [{ at: T4.RING, src: 'click-camera', vol: 0.4 }, { at: T4.DIM0, src: 'sweep-short', vol: 0.22, dur: 24 }, { at: T4.PANEL_IN, src: 'sparkle-touch', vol: 0.3 }, { at: T4.POP, src: 'sparkle', vol: 0.22 }];

// ---------- step 7: the result panel pops out of the dimmed page, then the "saved" chip drops in ----------
const T7 = { DIM0: 12, DIM1: 22, PANEL_IN: 18, ROWS: 32, GAP: 5, CHIP: 62 };
const PAN = { x: 588, y: 316, w: 806, h: 532 };
const PBANDS = [[316, 360], [360, 790], [790, 848]];

export const PaletteSaved: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const c = cam(720, 450, 1);
  const op = interpolate(f, [T7.PANEL_IN, T7.PANEL_IN + 7], [0, 1], CL);
  const chipOp = interpolate(f, [T7.CHIP, T7.CHIP + 7], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, filter: blurOf(f, T7.DIM0, T7.DIM1) }}>
        <PageGroup {...c}>
          <GuideImg studio={STUDIO_ID} file={F.saved} style={{ position: 'absolute', left: 0, top: 0 }} />
          <Patch x={1262} y={164} w={180} h={40} c="#010101" />
          <div style={{ position: 'absolute', left: 1262, top: 206, width: 180, height: 12, background: 'linear-gradient(180deg, #030303, #060606)' }} />
        </PageGroup>
      </div>
      <Dim d0={T7.DIM0} d1={T7.DIM1} />
      {f >= T7.PANEL_IN && (
        <PageGroup {...c} style={{ zIndex: 5, opacity: op, transform: `translate(${c.tx}px, ${c.ty + dropY(f, T7.PANEL_IN)}px) scale(${c.k})` }}>
          <div style={{ position: 'absolute', left: PAN.x, top: PAN.y, width: PAN.w, height: PAN.h, background: '#060606' }} />
          {PBANDS.map(([y0, y1], b) => {
            const s = T7.ROWS + b * T7.GAP;
            const o = interpolate(f, [s, s + 8], [0, 1], CL), y = interpolate(f, [s, s + 8], [12, 0], { ...CL, easing: outCubic });
            if (f < s) return null;
            return <At key={b} file={F.saved} x={PAN.x} y={y0} w={PAN.w} h={y1 - y0} style={{ opacity: o, transform: `translateY(${y}px)` }} />;
          })}
        </PageGroup>
      )}
      {f >= T7.CHIP && (
        <PageGroup {...c} style={{ zIndex: 6, opacity: chipOp, transform: `translate(${c.tx}px, ${c.ty + dropY(f, T7.CHIP)}px) scale(${c.k})` }}>
          <At file={F.saved} x={1286} y={167} w={136} h={34} style={{ borderRadius: 17 }} />
        </PageGroup>
      )}
      <Pill i={i} />
    </AbsoluteFill>
  );
};
export const paletteSavedSfx = () => [{ at: 12, src: 'sweep-short', vol: 0.22, dur: 24 }, { at: 18, src: 'sparkle-touch', vol: 0.3 }, { at: T7.CHIP, src: 'sparkle', vol: 0.34 }];
