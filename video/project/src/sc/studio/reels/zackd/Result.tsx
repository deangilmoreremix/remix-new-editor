import React from 'react';
import { AbsoluteFill, Easing, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame } from 'remotion';
import { BG, CL, CLIP, LIME, SANS, Win } from './kit';

// autolayout-gap-dial: ONE parameter (gap) drives block positions, measurement lines and the badge numerals in the same frame.
// out 12 -> 110 over 38 f inOut(cubic), hold 14 f, return spring(damping 9, stiffness 80, mass 1.1) overshooting below 12;
// badge numerals step by 2 with a 0.10 scale pulse; selection frame + 8 handles spring in; blocks have unequal widths.
// Surface: real result-clip windows + real crops of the final screenshot as the blocks. (Demo's big GAP readout dropped: no invented copy.)
const H = 380, ROW_Y = 585, G_MIN = 12, G_MAX = 110, GROW0 = 20, GROW1 = 58, HOLD1 = 72;
type Blk = { w: number } & ({ clip: number } | { file: string; cx: number; cy: number; s: number });
const BLOCKS: Blk[] = [
  { w: 320, file: 'pipeline-button', cx: 300, cy: 440, s: 1.4 },
  { w: 214, clip: 22 * 30 },
  { w: 320, file: 'pipeline-button', cx: 270, cy: 150, s: 1.3 },
  { w: 214, clip: 29 * 30 },
  { w: 280, file: 'pipeline-button', cx: 1330, cy: 200, s: 1.4 },
];

export const Result: React.FC = () => {
  const f = useCurrentFrame();
  let gap: number;
  if (f < HOLD1) gap = interpolate(f, [GROW0, GROW1], [G_MIN, G_MAX], { ...CL, easing: Easing.inOut(Easing.cubic) });
  else gap = G_MAX + (G_MIN - G_MAX) * spring({ frame: f - HOLD1, fps: 30, config: { damping: 9, stiffness: 80, mass: 1.1 } });
  const shown = Math.round(gap / 2) * 2;
  const W = BLOCKS.map((b) => b.w);
  const total = W.reduce((a, b) => a + b, 0) + gap * (W.length - 1);
  const startX = (1920 - total) / 2;
  const xs: number[] = []; let acc = startX; for (const w of W) { xs.push(acc); acc += w + gap; }
  const selIn = spring({ frame: f - 2, fps: 30, config: { damping: 14, stiffness: 130 } });
  const pad = 26;
  const ticking = f >= GROW0 && f < HOLD1 + 40 && Math.abs(gap - G_MIN) > 0.5;
  const pulse = ticking ? 1 + 0.1 * Math.abs(Math.sin(f * 0.9)) : 1;
  const badgeOp = interpolate(f, [8, 16], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', fontFamily: SANS }}>
      <AbsoluteFill style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.09) 3px, transparent 3px)', backgroundSize: '52px 52px' }} />
      <div style={{ position: 'absolute', left: 96, top: 96, fontSize: 92, fontWeight: 900, color: '#fff', letterSpacing: '-0.03em' }}>Result</div>
      <div style={{ position: 'absolute', left: startX - pad, top: ROW_Y - H / 2 - pad, width: total + pad * 2, height: H + pad * 2, border: `3px solid ${LIME}`, borderRadius: 8, boxSizing: 'border-box', opacity: selIn, boxShadow: `0 0 34px ${LIME}55` }}>
        {[[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]].map(([hx, hy], i) => (
          <div key={i} style={{ position: 'absolute', left: `${hx * 100}%`, top: `${hy * 100}%`, width: 16, height: 16, marginLeft: -8, marginTop: -8, background: BG, border: `3px solid ${LIME}`, borderRadius: 3, boxSizing: 'border-box' }} />
        ))}
      </div>
      {BLOCKS.map((b, i) => (
        <div key={i} style={{ position: 'absolute', left: xs[i], top: ROW_Y - H / 2, width: b.w, height: H, borderRadius: 18, overflow: 'hidden', background: '#0b0e14', boxShadow: '0 0 0 2px rgba(255,255,255,0.14), 0 10px 30px rgba(0,0,0,0.5)' }}>
          {'clip' in b
            ? <OffthreadVideo src={staticFile(`results/${CLIP}.mp4`)} startFrom={b.clip} muted style={{ width: b.w, height: H, objectFit: 'cover' }} />
            : <Win file={b.file} x={b.cx - b.w / (2 * b.s)} y={b.cy - H / (2 * b.s)} s={b.s} w={b.w} h={H} />}
        </div>
      ))}
      {xs.slice(0, -1).map((x, i) => {
        const gx = x + W[i], cy = ROW_Y + H / 2 + 56;
        return (
          <div key={i} style={{ position: 'absolute', left: 0, top: 0, opacity: badgeOp }}>
            <div style={{ position: 'absolute', left: gx - 1.5, top: ROW_Y + H / 2 + 6, width: 3, height: 62, background: LIME, opacity: 0.55 }} />
            <div style={{ position: 'absolute', left: gx + gap - 1.5, top: ROW_Y + H / 2 + 6, width: 3, height: 62, background: LIME, opacity: 0.55 }} />
            <div style={{ position: 'absolute', left: gx, top: cy - 1.5, width: gap, height: 3, background: LIME }} />
            <div style={{ position: 'absolute', left: gx + gap / 2, top: cy + 18, transform: `translateX(-50%) scale(${pulse})`, padding: '5px 14px', borderRadius: 10, background: LIME, color: BG, fontWeight: 900, fontSize: 26, fontVariantNumeric: 'tabular-nums' }}>{shown}</div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
