// product-card-progressive-assemble (result). Demo kept: field schedule in recipe frames F(f)=f/60 (image 0, title 4, pills 8/10/12, price row 16,
// downgrade HARD CUT at 26 (shrink + grey + strike) with accent value springing 1.15->1 (E.spring 0.35, window 0.12), 3 body lines 30/32/34 with marker
// blocks scaleX from the left starting +4 (window 0.085), swatches 40/42/44 pop), field travel 0.1 with rise 6px / pop 0.4 outBack, whole-card push
// 1->1.06 over t 0..0.75 outQuad. Real content: every field is a crop of the FINAL step screenshot (saved-leads) - no new text anywhere.
// Tuned timeline runs on 150 f (t = f/150); the remaining frames are the final hold.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { Crop, STU, stepFile } from './common';
import { StepPill } from '../../StudioFilm';

const F = (f: number) => f / 60;
const SF = stepFile(8);
const ACC = BRAND.lime, ACC_SOFT = 'rgba(217,255,0,.30)';
const field = (t: number, f0: number, mode: 'rise' | 'pop' = 'rise'): React.CSSProperties => {
  const k = seg(t, F(f0), F(f0) + 0.1, E.outCubic);
  return { opacity: Math.min(1, k * 2), transform: mode === 'pop' ? `scale(${lerp(E.outBack(Math.min(1, k)), 0.4, 1)})` : `translateY(${lerp(k, 24, 0)}px)` };
};

export const Result: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / 150) * (150 / 150);
  // the demo's t spans 0..1 over 150 f but its recipe frames are /60 -> t in [0,1] ; map our frame to the same t
  const push = seg(t, 0, 0.75, E.outQuad);
  const cut = t >= F(26);
  const nk = seg(t, F(26), F(26) + 0.12);
  const S = 1.5; // crop zoom (css px -> 1920 px), max sharp
  const lines: { y: number; h: number; w: number; x: number; mark?: [number, number] }[] = [
    { x: 247, y: 288, w: 520, h: 16, mark: [0.0, 0.0] },
    { x: 247, y: 308, w: 520, h: 16, mark: [0.38, 0.62] },
    { x: 247, y: 328, w: 520, h: 16, mark: [0.12, 0.45] },
  ];
  return (
    <AbsoluteFill style={{ background: '#07090d', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'absolute', left: 70, top: 56 }}><StepPill n={8} label="Result" /></div>
      <div style={{ width: 1560, height: 820, transform: `scale(${lerp(push, 1, 1.06)})`, background: '#0f1117', borderRadius: 36, border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 50px ${BRAND.lime}44, 0 30px 90px rgba(0,0,0,.6)`, display: 'flex', padding: 50, boxSizing: 'border-box', gap: 54 }}>
        {/* image slot: header + sidebar crop (f0) */}
        <div style={{ flex: '0 0 600px', borderRadius: 22, overflow: 'hidden', background: '#000', ...field(t, 0) }}>
          <Crop file={SF} x={0} y={0} w={400} h={720} s={1.5} />
        </div>
        {/* right column */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div style={{ ...field(t, 4), borderRadius: 10, overflow: 'hidden' }}><Crop file={SF} x={304} y={207} w={500} h={78} s={1.35} /></div>
          <div style={{ display: 'flex', gap: 16, margin: '22px 0 24px' }}>
            {[{ x: 886, w: 150, y: 232, h: 42 }, { x: 1047, w: 156, y: 232, h: 42 }, { x: 1145, w: 76, y: 396, h: 30 }].map((p, i) => (
              <div key={i} style={{ borderRadius: 999, overflow: 'hidden', ...field(t, 8 + i * 2, 'pop') }}>
                <Crop file={SF} x={p.x} y={p.y} w={p.w} h={p.h} s={1.25} />
              </div>
            ))}
          </div>
          {/* price row: old crop is demoted, accent crop springs in */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 26, marginBottom: 24, ...field(t, 16) }}>
            <div style={{ position: 'relative', borderRadius: 999, overflow: 'hidden', transform: `scale(${cut ? 0.72 : 1})`, transformOrigin: 'left center', filter: cut ? 'grayscale(1) brightness(.55)' : 'none' }}>
              <Crop file={SF} x={886} y={232} w={150} h={42} s={1.5} />
              {cut && <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 3, background: '#9a9da6' }} />}
            </div>
            <div style={{ borderRadius: 999, overflow: 'hidden', opacity: Math.min(1, nk * 3), transform: `scale(${lerp(E.spring(nk, 0.35), 1.15, 1)})`, transformOrigin: 'left center' }}>
              <Crop file={SF} x={282} y={392} w={118} h={40} s={1.7} />
            </div>
          </div>
          {/* body lines with marker blocks */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[{ x: 306, y: 258, w: 540, h: 20 }, { x: 306, y: 289, w: 540, h: 20 }, { x: 306, y: 177, w: 500, h: 22 }].map((l, li) => (
              <div key={li} style={{ position: 'relative', alignSelf: 'flex-start', ...field(t, 30 + li * 2) }}>
                <Crop file={SF} x={l.x} y={l.y} w={l.w} h={l.h} s={1.45} />
                <div style={{ position: 'absolute', left: 0, right: 0, top: 3, bottom: 3, background: ACC_SOFT, mixBlendMode: 'screen', borderRadius: 4, transformOrigin: 'left center', transform: `scaleX(${seg(t, F(30 + li * 2 + 4), F(30 + li * 2 + 4) + 0.085, E.outCubic)})` }} />
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 20, marginTop: 'auto' }}>
            {[{ x: 14, y: 92 }, { x: 14, y: 200 }, { x: 14, y: 360 }].map((s, i) => (
              <div key={i} style={{ width: 84, height: 84, borderRadius: 22, overflow: 'hidden', outline: `3px solid rgba(255,255,255,.2)`, outlineOffset: 4, ...field(t, 40 + i * 2, 'pop') }}>
                <Crop file={SF} x={s.x} y={s.y} w={40} h={40} s={2.1} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
