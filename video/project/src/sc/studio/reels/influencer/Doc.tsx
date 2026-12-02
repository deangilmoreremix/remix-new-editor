// doc-park-left-pill-deal (ui-entrance) ported from demos/ui-entrance/doc-park-left-pill-deal/DocParkLeftPillDeal.tsx.
// Kept (all tuned, t = frame/174): park seg(.06,.24,inOutCubic) = translateX(0 -> -55%) + scale(1 -> .92) with transform-origin 0% 50% (only ~35% of the doc stays visible),
// three pills dealt slowly at T0 = [.26,.48,.70] (interval .22 = one narration sentence), each with TWO parallel curves: opacity seg(f,f+.035,outQuad) and
// translateY(14 -> 0)/scale(.94 -> 1) seg(f,f+.062,outBack) (seen first, lands second), pills stay on screen as the finished list, the parked doc keeps auto-scrolling
// (3 whole periods over the shot so it ends on its start position).
// Changed: the doc is the real step screenshot (1.2x), the three pills are real crops of the controls of that step (no invented text); the demo's word-by-word caption under each
// pill is dropped (no invented copy); the sawtooth scroll (which snaps back each period) is a cosine so the 3 periods never jump; the demo's 40 px scroll is 50 px on this bigger doc.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Cr, Full, R, Pill, stepFile, stepLabel, clamp } from './common';

export type PillCfg = { r: R; s: number; y: number; radius: number };
export type DocCfg = { n: number; pills: PillCfg[]; cover?: R[] };
const T0 = [0.26, 0.48, 0.7];
const PX = 800;

export const Doc: React.FC<{ cfg: DocCfg }> = ({ cfg }) => {
  const f = useCurrentFrame();
  const t = f / 174;
  const file = stepFile(cfg.n);
  const park = seg(t, 0.06, 0.24, E.inOutCubic);
  const scroll = 50 * (1 - Math.cos(2 * Math.PI * 3 * t)) / 2;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 96, top: 65, width: 1728, height: 950, overflow: 'hidden', borderRadius: 26, transformOrigin: '0% 50%', transform: `translateX(${lerp(park, 0, -55)}%) scale(${lerp(park, 1, 0.92)})`, boxShadow: `0 0 0 2px rgba(217,255,0,${0.15 + 0.35 * park})` }}>
        <div style={{ position: 'absolute', left: 0, top: -scroll, width: 1728, height: 1080 }}>
          <Full file={file} />
          {(cfg.cover ?? []).map((c, i) => (
            <div key={i} style={{ position: 'absolute', left: c[0] * 0.864, top: c[1] * 0.864, width: (c[2] - c[0]) * 0.864, height: (c[3] - c[1]) * 0.864, background: '#000' }} />
          ))}
        </div>
      </div>
      {cfg.pills.map((p, k) => {
        const f0 = T0[k];
        const o = seg(t, f0, f0 + 0.035, E.outQuad);
        const b = seg(t, f0, f0 + 0.062, E.outBack);
        return (
          <div key={k} style={{ position: 'absolute', left: PX, top: p.y, opacity: o, transform: `translateY(${lerp(b, 14, 0).toFixed(2)}px) scale(${lerp(b, 0.94, 1).toFixed(4)})`, transformOrigin: '0% 50%', borderRadius: p.radius, boxShadow: `0 0 0 2px rgba(217,255,0,0.55), 0 14px 40px rgba(0,0,0,.55)` }}>
            <Cr file={file} r={p.r} s={p.s} radius={p.radius} />
          </div>
        );
      })}
      <Pill n={cfg.n} label={stepLabel(cfg.n)} center={false} left={PX} op={interpolate(f, [4, 16], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};

export const DOC5: DocCfg = {
  n: 5,
  pills: [
    { r: [196, 616, 1000, 712], s: 1.15, y: 220, radius: 40 },
    { r: [196, 845, 694, 900], s: 1.5, y: 440, radius: 30 },
    { r: [1737, 845, 1899, 900], s: 1.5, y: 650, radius: 30 },
  ],
};
export const DOC6: DocCfg = {
  n: 6,
  pills: [
    { r: [185, 640, 1030, 752], s: 1.2, y: 200, radius: 28 },
    { r: [190, 776, 1012, 900], s: 1.2, y: 430, radius: 28 },
    { r: [196, 930, 1000, 1022], s: 1.15, y: 660, radius: 40 },
  ],
};
export const DOC7: DocCfg = {
  n: 7,
  cover: [[1860, 15, 2000, 65]],
  pills: [
    { r: [180, 296, 462, 348], s: 1.4, y: 180, radius: 30 },
    { r: [170, 360, 1790, 970], s: 0.62, y: 320, radius: 24 },
    { r: [180, 978, 852, 1016], s: 1.45, y: 730, radius: 26 },
  ],
};
