// scan-bracket-sweep ported from demos/effects/scan-bracket-sweep/ScanBracketSweep.tsx (design grid 480x270 shown x4).
// Kept: doc pop seg(0..0.11, outCubic) scale .86 -> 1 with opacity dp*3, four L brackets (arm 34, 2px, -7 outset, stagger .022, .055 each,
// 8px inward travel), 5 passes linear over t 0.17 -> 0.95 with inOutSine inside each pass and a 12% rest at the end of each pass,
// 2.5px line + 82px trail that flips with direction, band clipped to the doc's rounded rect (10px corners), fade .16-.20 / .93-.99. All x4.
// Phase 1 (first 148 f = the tuned 150 f): the doc is the real Result screenshot. Phase 2: doc slides left, the two result clips land on the
// right, each gets the same four brackets and one scan pass.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { GuideImg, ResultClip } from '../../StudioFilm';
import { BG, CL, ID, LIME, Pill } from './common';

const X = 4;
const DEMO_D = 150;
const P2 = 148; // phase 2 starts on beat 10
const PASSES = 5;
const DW = 1200, DH = 750; // doc (screenshot is 16:10)
const CS = 34 * X, CB = `${2 * X}px solid ${LIME}`;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const inOutSin = (x: number) => 0.5 - Math.cos(Math.PI * clamp01(x)) / 2;
const CORN = (w: number): { pos: React.CSSProperties; dx: number; dy: number }[] => [
  { pos: { left: -7 * X, top: -7 * X, borderLeft: CB, borderTop: CB }, dx: 1, dy: 1 },
  { pos: { right: -7 * X, top: -7 * X, borderRight: CB, borderTop: CB }, dx: -1, dy: 1 },
  { pos: { right: -7 * X, bottom: -7 * X, borderRight: CB, borderBottom: CB }, dx: -1, dy: -1 },
  { pos: { left: -7 * X, bottom: -7 * X, borderLeft: CB, borderBottom: CB }, dx: 1, dy: -1 },
].map((c) => { void w; return c; });

const Brackets: React.FC<{ t0: number; f: number; arm?: number }> = ({ t0, f, arm = CS }) => (
  <>
    {CORN(0).map((c, i) => {
      const p = seg(f, t0 + i * 3.3, t0 + i * 3.3 + 8.25, E.outCubic);
      return <div key={i} style={{ position: 'absolute', width: arm, height: arm, boxSizing: 'content-box', opacity: p, transform: `translate(${(1 - p) * 8 * X * c.dx}px,${(1 - p) * 8 * X * c.dy}px)`, filter: `drop-shadow(0 0 12px ${LIME})`, ...c.pos }} />;
    })}
  </>
);

/** Scan band clipped to a rounded box of w x h: line y, direction dir (1 = down). */
const Band: React.FC<{ w: number; h: number; y: number; dir: 1 | -1; op: number; r: number }> = ({ w, h, y, dir, op, r }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, borderRadius: r, overflow: 'hidden', pointerEvents: 'none', opacity: op }}>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0, transform: `translateY(${y.toFixed(2)}px)` }}>
      <div style={{ position: 'absolute', left: 0, right: 0, height: 82 * X, top: dir > 0 ? -82 * X : 2.5 * X, background: dir > 0 ? 'linear-gradient(180deg,rgba(217,255,0,0),rgba(217,255,0,.30))' : 'linear-gradient(180deg,rgba(217,255,0,.30),rgba(217,255,0,0))' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2.5 * X, background: LIME, boxShadow: `0 0 24px ${LIME}` }} />
    </div>
  </div>
);

export const ResultReel: React.FC<{ step: number; clips: [string, string] }> = ({ step, clips }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / DEMO_D);
  const dp = seg(t, 0, 0.11, E.outCubic);
  const sp = seg(t, 0.17, 0.95, E.linear);
  const raw = sp * PASSES;
  const pi = Math.min(PASSES - 1, Math.floor(raw));
  const local = clamp01((raw - pi) / 0.88);
  const dir: 1 | -1 = pi % 2 === 0 ? 1 : -1;
  const prog = inOutSin(local);
  const y = (dir > 0 ? prog * DH : DH - prog * DH);
  const clipOp = seg(t, 0.16, 0.2) * (1 - seg(t, 0.93, 0.99));

  // phase 2
  const q = f - P2;
  const slide = interpolate(q, [0, 24], [0, 1], { easing: Easing.inOut(Easing.cubic), ...CL });
  const docScale = lerp(slide, 1, 0.66);
  const docDX = lerp(slide, 0, -504);
  const CLIP_W = 840, CLIP_H = 472, CLIP_X = 1000;
  const CLIP_Y = [50, 50 + CLIP_H + 36];
  const appear = [14, 44];
  const sweep: [number, number][] = [[30, 72], [76, 124]];

  return (
    <AbsoluteFill style={{ background: `radial-gradient(70% 60% at 50% 45%, #0d1306, ${BG} 75%)` }}>
      <div style={{ position: 'absolute', left: 960 - DW / 2, top: 540 - DH / 2, width: DW, height: DH, transform: `translateX(${docDX}px) scale(${docScale})`, transformOrigin: '50% 50%' }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 10 * X, overflow: 'hidden', boxShadow: `0 0 0 3px rgba(217,255,0,.55), 0 ${8 * X}px ${26 * X}px rgba(0,0,0,.6)`, transformOrigin: '50% 50%', transform: `scale(${lerp(dp, 0.86, 1)})`, opacity: clamp01(dp * 3) }}>
          <GuideImg studio={ID} file="result-panel" style={{ width: DW, height: DH }} />
        </div>
        <Band w={DW} h={DH} y={y} dir={dir} op={f < P2 ? clipOp : 0} r={10 * X} />
        <Brackets t0={0.08 * DEMO_D} f={f} />
      </div>
      {clips.map((name, i) => {
        const a = appear[i];
        const p = seg(q, a, a + 14, E.outCubic);
        if (q < a) return null;
        const sw = sweep[i];
        const u = clamp01((q - sw[0]) / (sw[1] - sw[0]));
        const yy = inOutSin(u) * CLIP_H;
        const bo = seg(q, sw[0] - 2, sw[0] + 2) * (1 - seg(q, sw[1] - 2, sw[1] + 2));
        return (
          <div key={name} style={{ position: 'absolute', left: CLIP_X, top: CLIP_Y[i], width: CLIP_W, height: CLIP_H, opacity: clamp01(p * 3), transform: `scale(${lerp(p, 0.9, 1)})` }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 28, overflow: 'hidden', boxShadow: `0 0 0 3px rgba(217,255,0,.55), 0 30px 80px rgba(0,0,0,.6)` }}>
              <ResultClip name={name} style={{ width: CLIP_W, height: CLIP_H }} />
            </div>
            <Band w={CLIP_W} h={CLIP_H} y={yy} dir={1} op={bo} r={28} />
            <Brackets t0={4} f={q - a} arm={84} />
          </div>
        );
      })}
      <Pill step={step} f={f} a={6} b={14} left={360} top={36} />
    </AbsoluteFill>
  );
};
