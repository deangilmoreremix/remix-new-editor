// hatch-depth (result). Kept: t = f/132, 5 bars, grow 0.06+i*0.05 -> +0.22 out-cubic, morph 0.5+i*0.03 -> +0.14, wiggle 1+sin(t*30+i*2.1)*0.02 over t .70-.85,
// bar widths [.85 .55 .95 .4 .7], hatch layer (45deg repeating gradient + border, content-box) and solid layer share ONE width curve (no jump), hatch fades 1-morph while the solid fades in,
// header slides in .62-.78 (-30px). Changed: the "solid" layer is a real window onto the result screenshot (bar i shows its own slice), lime hatch, no invented numbers
// (header says only "Result"); extension after t=1: bars ease to full width (30f), then the two 5 s result clips enter beside it and play.
import React from 'react';
import { useCurrentFrame, interpolate, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { ResultClip } from '../../StudioFilm';
import { ID, TopPill, UH, UW, Backdrop, clamp, stepFile, stepLabel } from './common';

const WS = [0.85, 0.55, 0.95, 0.4, 0.7];
const R0 = { x: 520, y: 540 }, K = 900 / 1060, BH = 100, GAP = 14, BW = 900;
const sg = (t: number, a: number, b: number, e?: (x: number) => number) => interpolate(t, [a, b], [0, 1], { easing: e, ...clamp });
const outC = Easing.out(Easing.cubic);

export const Hatch: React.FC<{ n: number; clips: string[] }> = ({ n, clips }) => {
  const f = useCurrentFrame();
  const t = f / 132;
  const ext = sg(f, 132, 162, Easing.inOut(Easing.cubic));
  const head = sg(t, 0.62, 0.78, outC);
  const top = (1080 - (5 * BH + 4 * GAP)) / 2 + 24, left = 110;
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <Backdrop file={stepFile(n)} op={0.12} />
      <TopPill n={n} label={stepLabel(n)} />
      <div style={{ position: 'absolute', left, top: top - 78, transform: `translateY(${-30 + head * 30}px)`, opacity: head, display: 'flex', alignItems: 'center', gap: 14, fontFamily: BRAND.font, fontWeight: 900, fontSize: 40, color: '#fff' }}>
        <span style={{ width: 18, height: 18, borderRadius: 99, background: BRAND.lime, boxShadow: `0 0 18px ${BRAND.lime}` }} />Result
      </div>
      {WS.map((w, i) => {
        const grow = sg(t, 0.06 + i * 0.05, 0.06 + i * 0.05 + 0.22, outC);
        const morph = sg(t, 0.5 + i * 0.03, 0.5 + i * 0.03 + 0.14);
        const wig = 1 + Math.sin(t * 30 + i * 2.1) * 0.02 * sg(t, 0.7, 0.85);
        const wd = grow * (w + (1 - w) * ext) * BW * wig;
        const y = top + i * (BH + GAP);
        return (
          <div key={i} style={{ position: 'absolute', left, top: y, height: BH, width: BW }}>
            <div style={{ position: 'absolute', left: 0, top: 0, height: BH, width: wd, borderRadius: 14, background: `repeating-linear-gradient(45deg, ${BRAND.lime}99 0 7px, transparent 7px 17px)`, border: `2px solid ${BRAND.lime}88`, boxSizing: 'border-box', opacity: 1 - morph }} />
            <div style={{ position: 'absolute', left: 0, top: 0, height: BH, width: wd, borderRadius: 14, overflow: 'hidden', border: `2px solid ${BRAND.lime}`, boxSizing: 'border-box', opacity: morph, boxShadow: `0 0 24px ${BRAND.lime}33`, background: '#050505' }}>
              <GuideImg studio={ID} file={stepFile(n)} style={{ position: 'absolute', left: -R0.x * K - 2, top: -R0.y * K - i * (BH + GAP) - 2, width: UW * K, height: UH * K, maxWidth: 'none' }} />
              {/* masking patch: frosted blur over the product-label figure in the result photo (unit rect x1090-1235, y1020-1080) */}
              <div style={{ position: 'absolute', left: (1090 - R0.x) * K - 2, top: (1020 - R0.y) * K - i * (BH + GAP) - 2, width: 145 * K, height: 60 * K, backdropFilter: 'blur(16px)', background: 'rgba(5,30,30,0.55)' }} />
            </div>
          </div>
        );
      })}
      {clips.slice(0, 2).map((c, j) => {
        const st = 56 + j * 18;
        const p = sg(f, st, st + 14, outC);
        return (
          <div key={c + j} style={{ position: 'absolute', left: 1170, top: 155 + j * 410, width: 640, height: 360, borderRadius: 22, overflow: 'hidden', border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 40px ${BRAND.lime}44`, opacity: p, transform: `scale(${0.94 + 0.06 * p})`, background: '#050505' }}>
            {f >= st && <ResultClip name={c} style={{ width: 640, height: 360 }} />}
          </div>
        );
      })}
    </div>
  );
};
