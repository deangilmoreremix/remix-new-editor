// product-card-progressive-assemble (ui-entrance) ported from demos/ui-entrance/product-card-progressive-assemble/ProductCardProgressiveAssemble.tsx.
// Kept (all tuned, recipe frames F(f)=f/60 on t = frame/150): field schedule image 0, title 4, three pills pop 8/10/12, price row 16, body line 30/32/34 with the marker block
// scaleX(0 -> 1) from the left starting 4 recipe frames after its line (window .085), three swatches pop 40/42/44; one shared landing curve seg(t0, t0+.1, outCubic), rise = translateY(6 -> 0),
// pop = outBack scale .4 -> 1; the HARD-CUT price downgrade at recipe frame 26 (old value dims, shrinks, struck through in the same frame) followed by the accent value springing in
// (E.spring(nk,.35), scale 1.15 -> 1, window .12); whole-card slow push scale 1 -> 1.06 over t 0 -> .75 outQuad; the last ~1.3 s is the still read time.
// Changed: image field = result clip A (plays the whole shot, rate .85 so its 5 s fill it); title = the real studio banner title crop; pills = real tag chips of the result; "old price" = the real result
// frame (thumbnail) which is struck through and dimmed while "new price" = result clip B springing in with the lime accent (ACCENT -> brand lime); body line with marker = the real aspect-ratio chips,
// the marker sweeps over 9:16; swatches = real generated-avatar thumbs. Card skin: dark, rounded, lime outline.
import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Cr, R, Pill, clamp } from './common';
import { STU } from './common';

const F = (f: number) => f / 60;
const field = (t: number, f0: number, mode: 'rise' | 'pop' = 'rise'): React.CSSProperties => {
  const k = seg(t, F(f0), F(f0) + 0.1, E.outCubic);
  return { opacity: Math.min(1, k * 2), transform: mode === 'pop' ? `scale(${lerp(E.outBack(Math.min(1, k)), 0.4, 1)})` : `translateY(${lerp(k, 6, 0)}px)` };
};
const LIME_SOFT = 'rgba(217,255,0,.38)';
const Abs: React.FC<{ x: number; y: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ x, y, style, children }) => (
  <div style={{ position: 'absolute', left: x, top: y, ...style }}>{children}</div>
);

export const Result: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 150);
  const [A, B] = STU.results;
  const push = seg(t, 0, 0.75, E.outQuad);
  const cut = t >= F(26);
  const nk = seg(t, F(26), F(26) + 0.12);
  const X0 = 537;
  const tags: R[] = [[184, 980, 263, 1014], [268, 980, 349, 1014], [356, 980, 434, 1014]];
  const thumbs: R[] = [[1881, 88, 1988, 196], [1881, 211, 1988, 316], [1881, 453, 1988, 557]];
  const mark = seg(t, F(34), F(34) + 0.085, E.outCubic);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 140, top: 90, width: 1640, height: 900, transform: `scale(${lerp(push, 1, 1.06)})`, background: '#0c1016', borderRadius: 30, border: '2px solid rgba(217,255,0,.45)', boxShadow: '0 0 60px rgba(217,255,0,.12), 0 30px 80px rgba(0,0,0,.6)' }}>
        {/* image field: result clip A */}
        <Abs x={42} y={42} style={{ width: 459, height: 816, borderRadius: 22, overflow: 'hidden', background: '#000', ...field(t, 0) }}>
          <OffthreadVideo src={staticFile(`results/${A}.mp4`)} muted playbackRate={0.85} style={{ width: 459, height: 816, objectFit: 'cover' }} />
        </Abs>
        {/* title (f=4) */}
        <Abs x={X0} y={42} style={{ ...field(t, 4) }}><Cr file="overview" r={[182, 232, 680, 314]} s={1.25} radius={16} /></Abs>
        {/* tag pills (f=8/10/12 pop) */}
        {tags.map((r, i) => (
          <Abs key={i} x={X0 + i * 112} y={170} style={{ ...field(t, 8 + i * 2, 'pop') }}><Cr file="result-preview-and-save" r={r} s={1.25} radius={20} /></Abs>
        ))}
        {/* body line with marker sweep (f=30 line, marker +4) */}
        <Abs x={X0} y={246} style={{ ...field(t, 30) }}>
          <Cr file="result-preview-and-save" r={[180, 296, 462, 348]} s={1.5} radius={30} />
          <div style={{ position: 'absolute', left: (312 - 180) * 1.5, top: 9, width: 102, height: 60, borderRadius: 14, background: LIME_SOFT, mixBlendMode: 'screen', transform: `scaleX(${mark})`, transformOrigin: 'left center' }} />
        </Abs>
        {/* price row (f=16): the old value is the real result frame, hard-cut downgrade at recipe frame 26 */}
        <Abs x={X0} y={356} style={{ ...field(t, 16) }}>
          <div style={{ transformOrigin: 'left center', transform: `scale(${cut ? 0.72 : 1})`, filter: cut ? 'grayscale(1) brightness(.6)' : 'none', opacity: cut ? 0.7 : 1, position: 'relative' }}>
            <Cr file="result-preview-and-save" r={[170, 360, 1790, 970]} s={0.36} radius={14} />
            {cut ? <div style={{ position: 'absolute', left: -6, right: -6, top: '50%', height: 5, marginTop: -2, background: '#9a9da6', borderRadius: 3 }} /> : null}
          </div>
        </Abs>
        {/* swatches (f=40/42/44 pop): real generated-avatar thumbs */}
        {thumbs.map((r, i) => (
          <Abs key={i} x={X0 + i * 138} y={640} style={{ ...field(t, 40 + i * 2, 'pop') }}><Cr file="result-preview-and-save" r={r} s={1.1} radius={34} /></Abs>
        ))}
        {/* new value: result clip B springs in with the lime accent */}
        <Abs x={1283} y={170} style={{ width: 315, height: 560, borderRadius: 22, border: '2px solid rgba(255,255,255,.07)' }}>{null}</Abs>
        <Abs x={1283} y={170} style={{ width: 315, height: 560, opacity: Math.min(1, nk * 3), transform: `scale(${lerp(E.spring(nk, 0.35), 1.15, 1)})` }}>
          <div style={{ width: 315, height: 560, borderRadius: 22, overflow: 'hidden', background: '#000', boxShadow: `0 0 0 4px ${BRAND.lime}, 0 0 50px rgba(217,255,0,.5)` }}>
            <Sequence from={Math.round(F(26) * 150)} layout="none"><OffthreadVideo src={staticFile(`results/${B}.mp4`)} muted style={{ width: 315, height: 560, objectFit: 'cover' }} /></Sequence>
          </div>
        </Abs>
      </div>
      <Pill n={8} label="Result" op={interpolate(f, [4, 16], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
