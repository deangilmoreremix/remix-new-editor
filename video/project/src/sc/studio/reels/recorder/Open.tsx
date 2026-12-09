// vertical-word-roll-blur-cycle (open) ported from demos/typography/vertical-word-roll-blur-cycle. Kept (all tuned): STEPS [0.16,0.36,0.56] windows 0.11 (=16.5f of 150f), p accumulated from the
// 3 non-overlapping windows with 0.7*outQuint+0.3*outBack, ROW 44 / mask 3 rows, neighbour blur 3d (>=1: 3+2*min(d-1,1)) and opacity 1-.65d / max(.1,.35-.23(d-1)), colour dim->accent by clamp01(1-2.4d)
// (only the settled word is lime), stem and wheel same size/weight and the stem never moves, group fades seg(.9,.985). Design stage 480x270 zoom-rasterised x4.
// Changed: light brand bg -> #05070b, stem white, accent lime #d9ff00, dim #4b5160; stem 'Recorder', words = step labels; mask width 190 -> 215 (remeasured for the longest word, 'Teleprompter'). Shot is 148f (10 beats), t = f/150.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { DesignStage, E, seg } from '../../../Motion';
import { BRAND } from '../../../beat';

const ROW = 44;
const WORDS = ['Record', 'Scenes', 'Teleprompter', 'Captions'];
const STEPS = [0.16, 0.36, 0.56];
const ACCENT = '#d9ff00', DIM = '#4b5160';
const c01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: string, b: string, k: number) => {
  k = c01(k);
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 150);
  let p = 0;
  for (const s of STEPS) { const u = seg(t, s, s + 0.11); p += 0.7 * E.outQuint(u) + 0.3 * E.outBack(u); }
  return (
    <DesignStage bg={BRAND.bg} raster="zoom">
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: 1 - seg(t, 0.9, 0.985) * 0.999 }}>
          <div style={{ fontSize: 30, fontWeight: 900, color: '#fff', letterSpacing: -0.5 }}>Recorder</div>
          <div style={{ position: 'relative', height: ROW * 3, width: 215, overflow: 'hidden' }}>
            <div style={{ position: 'absolute', left: 0, top: 0, transform: `translateY(${ROW - p * ROW}px)` }}>
              {WORDS.map((w, i) => {
                const d = Math.abs(i - p);
                const blur = d < 1 ? 3 * d : 3 + 2 * Math.min(d - 1, 1);
                const op = d < 1 ? 1 - 0.65 * d : Math.max(0.1, 0.35 - 0.23 * (d - 1));
                return (
                  <div key={w} style={{ height: ROW, display: 'flex', alignItems: 'center', fontSize: 30, fontWeight: 900, letterSpacing: -0.5, filter: `blur(${blur.toFixed(2)}px)`, opacity: op, color: mix(DIM, ACCENT, 1 - d * 2.4) }}>{w}</div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </DesignStage>
  );
};
