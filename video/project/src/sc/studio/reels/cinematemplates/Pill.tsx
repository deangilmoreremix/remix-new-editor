// STEPS 2-8: glass-pill-dictation-typing (interaction), two forms that differ from the Lip Sync reel (which pops one pill mid-screen, then expands it into the full screenshot):
//  Form A (steps 2,4,6,8) "settle into place": ONE pill (a real crop of the highlighted control) pops mid-screen over a dimmed full page, types in, its light burns off,
//   then the pill glides and shrinks to the exact spot where that control lives on the page (backdrop brightens) - it never expands.
//  Form B (steps 3,5,7) "pills in place": a dimmed, zoomed page; 1-3 real rows lift out of it IN PLACE and type in one after another (14f stagger), then the dim lifts.
// Kept (GlassPillDictationTyping.tsx, 50f timeline t = f/50): pop 1.25 -> 1 over t 0..0.22 outCubic, opacity jump t 0..0.025, caret leads at 0.025, 18 characters uniformly
// over t 0.06..0.73 (floor(seg*18+1e-6)), caret off 0.75..0.8, light g = 1 - seg(.08,.76,inOutQuad) driving inner gradient (0 -> .35@42% -> .95@100%), ring .16+.1g,
// inner top light .03+.04g, outer glow 26g px/.28g. Nothing else moves on the pill while it types.
// Changed: accent = brand lime; the typed "text" is the screenshot crop revealed left -> right in 18 steps (never retyped); light is a screen-blend layer; no wave icon.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { Crop, Page, Pill, Rect, inOutCubic, lerp, seg, stepOf } from './common';

const ACC = '217,255,0';
const N = 18;
const easeIO = (x: number) => (x < 0.5 ? 2 * x * x : -1 + (4 - 2 * x) * x);
const easeO3 = (x: number) => 1 - Math.pow(1 - x, 3);
export const pillSfx = (rows = 1): StudioSfx[] => [{ at: 0, src: 'transition-soft', vol: 0.3 }, { at: 3, src: 'keyboard', vol: 0.2, dur: 34 + (rows - 1) * 14 }, { at: rows > 1 ? 88 : 58, src: 'swoosh-quick', vol: 0.26 }];

const Lifted: React.FC<{ file: string; r: Rect; px: number; py: number; kk: number; f: number; radius: number; ring?: number }> = ({ file, r, px, py, kk, f, radius, ring = 1 }) => {
  const t = f / 50;
  const s = lerp(seg(t, 0, 0.22, easeO3), 1.25, 1);
  const op = seg(t, 0, 0.025);
  const n = Math.floor(seg(t, 0.06, 0.73) * N + 1e-6);
  const caretO = seg(t, 0.025, 0.045) * (1 - seg(t, 0.75, 0.8));
  const g = 1 - seg(t, 0.08, 0.76, easeIO);
  const w = r.w * kk, h = r.h * kk;
  if (op <= 0) return null;
  return (
    <div style={{ position: 'absolute', left: px - w / 2, top: py - h / 2, width: w, height: h, borderRadius: radius, overflow: 'hidden', background: '#0a0c10', opacity: op, transform: `scale(${s})`,
      boxShadow: `0 0 ${26 * g * 2}px rgba(${ACC},${0.28 * g}), 0 0 0 1px rgba(255,255,255,${(0.16 + 0.1 * g) * ring})` }}>
      <div style={{ position: 'absolute', inset: 0, clipPath: n >= N ? 'none' : `inset(0 ${100 * (1 - n / N)}% 0 0)` }}>
        <Crop file={file} r={r} k={kk} />
      </div>
      <div style={{ position: 'absolute', inset: 0, opacity: g, mixBlendMode: 'screen', pointerEvents: 'none', background: `linear-gradient(90deg, rgba(${ACC},0) 0%, rgba(${ACC},.35) 42%, rgba(${ACC},.95) 100%)` }} />
      <div style={{ position: 'absolute', inset: 0, borderRadius: radius, pointerEvents: 'none', boxShadow: `inset 0 14px 22px rgba(255,255,255,${(0.03 + 0.04 * g) * ring})` }} />
      {n < N && <div style={{ position: 'absolute', left: `${(100 * n) / N}%`, top: '24%', width: 3, height: '52%', marginLeft: -2, borderRadius: 2, background: '#eaeaec', opacity: caretO, boxShadow: `0 0 10px ${'#d9ff00'}99` }} />}
    </div>
  );
};

/** Form A: one pill settles into its real place. */
export const PillSettle: React.FC<{ i: number; region: Rect; k?: number }> = ({ i, region, k = 2 }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const K = 4 / 3, offY = -60;
  const u = seg(f, 58, 92, inOutCubic);
  const tx = (region.x + region.w / 2) * K, ty = (region.y + region.h / 2) * K + offY;
  const px = 960 + (tx - 960) * u, py = 540 + (ty - 540) * u;
  const kk = k + (K - k) * u;
  const radius = lerp(u, Math.min((region.h * k) / 2, 56), 10);
  const back = 0.16 + 0.84 * seg(f, 58, 92, easeIO);
  return (
    <AbsoluteFill style={{ background: '#030303', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: back * seg(f, 0, 6) }}><Page file={file} k={K} left={0} top={offY} /></div>
      <Lifted file={file} r={region} px={px} py={py} kk={kk} f={f} radius={radius} ring={1 - u} />
      <Pill i={i} from={6} />
    </AbsoluteFill>
  );
};

/** Form B: rows lift out of the zoomed page in place. */
export const PillRows: React.FC<{ i: number; rows: Rect[]; focus: { x: number; y: number }; k?: number }> = ({ i, rows, focus, k = 1.6 }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const dimEnd = 84 + (rows.length - 1) * 4;
  const dim = 0.74 * (1 - seg(f, dimEnd, dimEnd + 26, easeIO)) * seg(f, 0, 6);
  const drift = 1 + 0.03 * seg(f, 0, 140);
  return (
    <AbsoluteFill style={{ background: '#030303', overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${drift})`, transformOrigin: '960px 540px' }}>
        <Page file={file} k={k} left={960 - focus.x * k} top={540 - focus.y * k} />
        <div style={{ position: 'absolute', inset: 0, background: `rgba(3,4,6,${0.0 + dim})` }} />
        {rows.map((r, j) => (
          <Lifted key={j} file={file} r={r} px={960 + (r.x + r.w / 2 - focus.x) * k} py={540 + (r.y + r.h / 2 - focus.y) * k} kk={k} f={f - j * 14} radius={Math.min((r.h * k) / 2, 30)} ring={1 - seg(f, dimEnd, dimEnd + 20)} />
        ))}
      </AbsoluteFill>
      <Pill i={i} from={6} />
    </AbsoluteFill>
  );
};
