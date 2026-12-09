// hatch-depth (data), result chapter. Kept from the demo (480x270 design space, DesignStage, 132f):
// 5 rows, row height 26, gap 13; grow = seg(t, .06+i*.05, +.22, outCubic) wipe to the target width; hatch layer = repeating-linear-gradient 45deg (4 / 9 units) + 1u outline,
// content-box sizing; solid layer shares the SAME grow curve (zero geometry jump); morph = seg(t, .5+i*.03, +.14) linear cross-fade (hatch 1-morph, solid morph);
// wiggle 1 + sin(t*30 + i*2.1)*.02 over seg(t,.7,.85); header slides in 30u from above at t .62-.78 (outCubic).
// Changed: width data [.85,.55,.95,.7,.4] (rows reordered to follow real content); the "accent solid" layer is a REAL strip of the result screenshot (rows of the
// finished screen) with a lime edge; hatch + outline in lime; no value text and no row labels (no invented copy); the METRICS header becomes the step pill.
// ClipHatch: second shot, the same hatch -> real swap on the two 5 s result clips (hatched placeholder cards fade to the playing clips, same cross-fade grammar).
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { DesignStage, E, lerp, seg } from '../../../Motion';
import { ResultClip, StepPill } from '../../StudioFilm';
import { Crop, ResultPill, RESULTS, STEPS, Shot } from './common';

const FILE = 'result-and-animation-history';
const ROWS = [
  { x: 322, y: 86, w: 0.85, k: 1.9 }, // banner title + art
  { x: 318, y: 246, w: 0.6, k: 1.9 }, // source pills
  { x: 322, y: 374, w: 0.8, k: 1.9 }, // brand card text
  { x: 322, y: 498, w: 0.9, k: 1.5 }, // motion text (whole sentence)
  { x: 318, y: 759, w: 0.4, k: 1.9 }, // animation history heading (lime ring)
];
const HATCH = (a: number) => `repeating-linear-gradient(45deg, rgba(217,255,0,${a}) 0 4px, transparent 4px 9px)`;

export const Hatch: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 131);
  const headIn = seg(t, 0.62, 0.78, E.outCubic);
  return (
    <AbsoluteFill>
      <DesignStage bg={BRAND.bg}>
        <div style={{ position: 'absolute', inset: 0, padding: '44px 60px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 13 }}>
          {ROWS.map((r, i) => {
            const grow = seg(t, 0.06 + i * 0.05, 0.06 + i * 0.05 + 0.22, E.outCubic);
            const morph = seg(t, 0.5 + i * 0.03, 0.5 + i * 0.03 + 0.14);
            const wiggle = 1 + Math.sin(t * 30 + i * 2.1) * 0.02 * seg(t, 0.7, 0.85);
            const wPct = grow * r.w * 100 * wiggle;
            return (
              <div key={i} style={{ position: 'relative', height: 26, width: '100%' }}>
                <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: `${wPct}%`, borderRadius: 3, background: HATCH(0.6), border: '1px solid rgba(217,255,0,0.6)', boxSizing: 'content-box', opacity: 1 - morph }} />
              </div>
            );
          })}
        </div>
      </DesignStage>
      {/* solid real strips, drawn in px (outside the 4x stage so they stay at k 1.9) */}
      <div style={{ position: 'absolute', left: 240, top: 0, width: 1440, height: 1080, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 52, paddingTop: 0 }}>
        {ROWS.map((r, i) => {
          const grow = seg(t, 0.06 + i * 0.05, 0.06 + i * 0.05 + 0.22, E.outCubic);
          const morph = seg(t, 0.5 + i * 0.03, 0.5 + i * 0.03 + 0.14);
          const wiggle = 1 + Math.sin(t * 30 + i * 2.1) * 0.02 * seg(t, 0.7, 0.85);
          const wPx = (grow * r.w * wiggle) * 1440;
          return (
            <div key={i} style={{ position: 'relative', height: 104, width: 1440 }}>
              <div style={{ position: 'absolute', left: 0, top: 0, height: 104, width: wPx, borderRadius: 12, overflow: 'hidden', opacity: morph, boxShadow: `0 0 0 3px ${BRAND.lime}` }}>
                <Crop file={FILE} x={r.x} y={r.y} w={1440 / r.k} h={104 / r.k} k={r.k} r={0} />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: 56, top: 48, transform: `translateY(${-120 + headIn * 120}px)`, opacity: headIn, zIndex: 50 }}>
        <StepPill n={STEPS.length} label={STEPS[STEPS.length - 1].label} />
      </div>
    </AbsoluteFill>
  );
};

/** second result shot: hatched placeholder cards -> the two real 5 s clips playing (portrait clips). */
export const ClipHatch: React.FC = () => {
  const f = useCurrentFrame();
  const W = 400, H = 711, XS = [1020, 1460];
  const rise = (i: number) => interpolate(f, [i * 8, i * 8 + 22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sp = E.outCubic(interpolate(f, [0, 22], [0, 1], { extrapolateRight: 'clamp' }));
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 56, top: 190, opacity: sp * 0.8, transform: `translateX(${lerp(sp, -60, 0)}px)`, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 3px ${BRAND.lime}88, 0 0 50px rgba(217,255,0,0.14)` }}>
        <Shot file={FILE} k={0.85} />
      </div>
      {[0, 1].map((i) => {
        const p = E.outCubic(rise(i));
        const morph = seg(f, 14 + i * 10, 14 + i * 10 + 22);
        return (
          <div key={i} style={{ position: 'absolute', left: XS[i], top: 190 + lerp(p, 40, 0), width: W, height: H, opacity: p, borderRadius: 26, overflow: 'hidden', boxShadow: `0 0 0 4px ${BRAND.lime}, 0 0 70px rgba(217,255,0,0.28)`, background: '#05070b' }}>
            <ResultClip name={RESULTS[i]} style={{ width: W, height: H, opacity: morph }} />
            <div style={{ position: 'absolute', inset: 0, background: HATCH(0.6), opacity: 1 - morph }} />
          </div>
        );
      })}
      <ResultPill />
    </AbsoluteFill>
  );
};
