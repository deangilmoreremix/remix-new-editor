// doc-park-left-pill-deal (ui-entrance, reused) ported from demos/ui-entrance/doc-park-left-pill-deal/DocParkLeftPillDeal.tsx. t = f/174.
// Kept (all tuned): park seg(.06,.24,inOutCubic) = translateX(0 -> -55%) + scale(1 -> .92), origin 0% 50%; three pills dealt at T0 = [.26,.48,.70]; each pill opacity seg(f,f+.035,outQuad) and
// translateY(14 -> 0)/scale(.94 -> 1) seg(f,f+.062,outBack); pills stay as the finished list; the parked doc auto-scrolls 3 whole periods and ends on its start.
// Different form from the first reels (which parked the whole screenshot as a 1.2x page and dealt control crops): here the "doc" is a real panel crop (not a full page) of a different region
// per chapter, it starts at a left offset and parks off the left edge, the pills are real strips of the same step (timeline clips / toolbar controls) with a pill radius, and the
// scroll is a real vertical drift of the panel inside its window. No captions (no invented copy). Cosine scroll (no sawtooth snap).
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { Crop, Rect, TopPill, clamp, stepFile, stepLabel } from './common';

export type ParkCfg = { n: number; doc: { R: Rect; k: number; L0: number; scroll: number }; PX: number; pills: { R: Rect; k: number; y: number; radius: number }[] };
const T0 = [0.26, 0.48, 0.7];

export const Park: React.FC<{ cfg: ParkCfg }> = ({ cfg }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 174);
  const file = stepFile(cfg.n);
  const park = seg(t, 0.06, 0.24, E.inOutCubic);
  const { R, k, L0, scroll } = cfg.doc;
  const dy = -(scroll * (1 - Math.cos(2 * Math.PI * 3 * t))) / 2;
  const w = R.w * k, h = R.h * k;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: L0, top: (1080 - h) / 2 + 20, width: w, height: h, transformOrigin: '0% 50%', transform: `translateX(${lerp(park, 0, -55)}%) scale(${lerp(park, 1, 0.92)})`, borderRadius: 26, overflow: 'hidden', boxShadow: `0 0 0 2px rgba(217,255,0,${0.15 + 0.35 * park})` }}>
        <Crop file={file} R={R} k={k} dy={dy} radius={26} />
      </div>
      {cfg.pills.map((p, i) => {
        const f0 = T0[i];
        const o = seg(t, f0, f0 + 0.035, E.outQuad);
        const b = seg(t, f0, f0 + 0.062, E.outBack);
        return (
          <div key={i} style={{ position: 'absolute', left: cfg.PX, top: p.y, opacity: o, transform: `translateY(${lerp(b, 14, 0).toFixed(2)}px) scale(${lerp(b, 0.94, 1).toFixed(4)})`, transformOrigin: '0% 50%', borderRadius: p.radius, boxShadow: '0 0 0 2px rgba(217,255,0,0.55), 0 14px 40px rgba(0,0,0,.55)', overflow: 'hidden' }}>
            <Crop file={file} R={p.R} k={p.k} radius={p.radius} />
          </div>
        );
      })}
      <TopPill n={cfg.n} label={stepLabel(cfg.n)} op={interpolate(f, [4, 16], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
