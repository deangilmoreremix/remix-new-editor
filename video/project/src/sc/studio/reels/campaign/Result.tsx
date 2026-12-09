// scan-bracket-sweep (result) ported from demos/effects/scan-bracket-sweep/ScanBracketSweep.tsx. The still document (the real "view campaign" screenshot crop) pops in,
// four L brackets drop on its corners, a linear line with a gradient trail sweeps it 5 passes while the document NEVER moves; the two 5 s result clips play beside it.
// Kept (demo t = f/150): doc seg(0 -> .11, outCubic) scale .86 -> 1 with opacity dp*3, brackets stagger i*.022 / .055 with 8-design-px diagonal convergence, arm 34, 2 px stroke, offset -7,
// scan window t .17 -> .95 split into 5 linear passes, inOutSine inside a pass with the last 12% resting (local = (raw - pi)/.88), trail 82 design px rgba .5 -> 0 flipped with the
// direction (down: above the line, up: below), band clipped to the doc's own radius, fade in .16-.20 / out .93-.99. Design size 300x178 -> the doc here is 965 px wide, so every
// length is x(965/300). Changed: ink = lime (the page is dark), clips are two extra windows that fade/slide in after the brackets (frames 18-34) and play from f 20 (held on the last frame).
import React from 'react';
import { AbsoluteFill, Freeze, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { ResultClip } from '../../StudioFilm';
import { Crop, clamp } from './common';

const DOC: [number, number, number, number] = [376, 90, 1130, 442]; // two result cards of the finished campaign
const DW = 965, DH = Math.round((DW * (DOC[3] - DOC[1])) / (DOC[2] - DOC[0])); // 965 x 451
const S = DW / 300, INK = BRAND.lime, PASSES = 5, DEMO_D = 150;
const DX = 90, DY = 540 - Math.round(DH / 2);

const Clip: React.FC<{ name: string; at: number; y: number; dir: number }> = ({ name, at, y, dir }) => {
  const f = useCurrentFrame();
  const o = seg(f, at, at + 14, E.outCubic);
  const rel = Math.max(0, f - at - 6);
  return (
    <div style={{ position: 'absolute', left: 1120, top: y, width: 710, height: 400, borderRadius: 20, overflow: 'hidden', opacity: o, transform: `translateX(${(1 - o) * 120 * dir}px)`, boxShadow: `0 0 0 2px rgba(217,255,0,.55), 0 0 40px rgba(217,255,0,.18), 0 24px 60px rgba(0,0,0,.6)` }}>
      <Freeze frame={Math.min(rel, 148)}><ResultClip name={name} style={{ width: 710, height: 400 }} /></Freeze>
    </div>
  );
};

export const Result: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / DEMO_D);
  const dp = seg(t, 0, 0.11, E.outCubic);
  const docScale = 0.86 + 0.14 * dp, docOp = Math.min(1, dp * 3);
  const raw = seg(t, 0.17, 0.95);
  const pi = Math.min(PASSES - 1, Math.floor(raw * PASSES));
  const local = Math.min(1, Math.max(0, (raw * PASSES - pi) / 0.88));
  const eased = 0.5 - 0.5 * Math.cos(Math.PI * local);
  const dirDown = pi % 2 === 0;
  const lineY = dirDown ? eased * DH : (1 - eased) * DH;
  const lineO = seg(t, 0.16, 0.2) * (1 - seg(t, 0.93, 0.99));
  const arm = 34 * S, bw = 2 * S, off = 7 * S;
  const corners = [{ dx: -1, dy: -1 }, { dx: 1, dy: -1 }, { dx: -1, dy: 1 }, { dx: 1, dy: 1 }];
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: DX, top: DY, width: DW, height: DH, opacity: docOp, transform: `scale(${docScale})`, transformOrigin: 'center' }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 10 * S, overflow: 'hidden', boxShadow: '0 24px 70px rgba(0,0,0,.6)', background: '#050505' }}>
          <Crop file="view-campaign" r={DOC} k={DW / (DOC[2] - DOC[0])} extra={[{ r: [1078, 90, 1130, 128], c: '#000' }]} />
          {/* scan band, clipped to the document */}
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0, opacity: lineO }}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: lineY - 1.25 * S, height: 2.5 * S, background: INK, boxShadow: `0 0 ${10 * S}px ${INK}` }} />
            <div style={{ position: 'absolute', left: 0, right: 0, height: 82 * S, top: dirDown ? lineY - 82 * S : lineY + 1.25 * S, background: `linear-gradient(${dirDown ? '180deg' : '0deg'}, rgba(217,255,0,0), rgba(217,255,0,.32))` }} />
          </div>
        </div>
        {corners.map((c, i) => {
          const p = seg(t, 0.02 + i * 0.022, 0.02 + i * 0.022 + 0.055, E.outCubic);
          const x = c.dx < 0 ? -off : DW + off - arm, y = c.dy < 0 ? -off : DH + off - arm;
          const conv = (1 - p) * 8 * S * 0.5;
          const B = `${bw}px solid ${INK}`;
          return <div key={i} style={{ position: 'absolute', left: x - c.dx * conv, top: y - c.dy * conv, width: arm, height: arm, opacity: p, boxSizing: 'border-box', filter: `drop-shadow(0 0 8px ${INK})`, borderTop: c.dy < 0 ? B : undefined, borderBottom: c.dy > 0 ? B : undefined, borderLeft: c.dx < 0 ? B : undefined, borderRight: c.dx > 0 ? B : undefined }} />;
        })}
      </div>
      <Clip name="product-agency-studio-clip" at={18} y={130} dir={1} />
      <Clip name="batch-skincare-grid-clip" at={30} y={550} dir={1} />
      <div style={{ position: 'absolute', left: 90, top: 40, opacity: interpolate(f, [0, 10], [0, 1], clamp), display: 'inline-flex', alignItems: 'center', padding: '10px 28px', borderRadius: 999, background: 'rgba(5,7,11,.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 30, color: '#fff' }}>Result</div>
    </AbsoluteFill>
  );
};
