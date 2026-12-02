// beat-cut-moves, variant B "paparazzi-flash" (rhythm) ported from demos/rhythm/beat-cut-moves/PaparazziFlash.tsx.
// Kept: 3 hard white flashes (F1/F2/F3 = 30/52/70 for the first clip, 24/46/66 mirrored for the second), live footage slow push before F1, each flash hard-cuts the SAME footage to a tighter crop
// (wide -> card -> detail), flash layer .95 -> 0 over 4 f outQuad, +-2 px seeded-hash shake on flash frames, shutter settle (scale 1.03 -> 1 over 6 f outCubic, -16 px sink -> 0),
// final hold >= 60 f static. True hard cuts (no cross-fade).
// Changed: the FakeDashboard footage = the real result screenshot with the 5 s clip beside it; zooms are done at layout level (position/size from a focus point) so nothing blurs;
// views: wide 1.0 / card 1.5 / detail 2.1 (the demo's 2.3/4.0 would exceed texture sharpness); second clip is mirrored left/right.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Sh } from './common';

const hash = (i: number) => { const s = Math.sin(i * 127.3) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
const SETTLE = 6, DECAY = 4;
// unit layout (frame px at scale 1): screenshot 1224x765, clip 430x765, centred as a pair
const SX = 110, SY = 130, SW = 1224, SH = 765, CX = 1380, CW = 430;

export const Beat: React.FC<{ clip: string; flashes: number[]; mirror?: boolean }> = ({ clip, flashes, mirror }) => {
  const f = useCurrentFrame();
  const mx = (x: number, w: number) => (mirror ? 1920 - x - w : x);
  const sx = mx(SX, SW), cx = mx(CX, CW);
  const fx = (v: number) => (mirror ? 1920 - v : v);
  const VIEWS = [{ s: 1.0, x: 960, y: 512 }, { s: 1.5, x: fx(1300), y: 512 }, { s: 2.1, x: fx(1595), y: 430 }];
  let seg = -1;
  flashes.forEach((F, i) => { if (f >= F) seg = i; });
  let s: number, px: number, py: number, settleS = 1, settleY = 0;
  if (seg === -1) {
    s = interpolate(f, [0, flashes[0]], [1.0, 1.05], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad) });
    px = 960; py = 512;
  } else {
    const v = VIEWS[seg];
    s = v.s; px = v.x; py = v.y;
    const tt = interpolate(f, [flashes[seg], flashes[seg] + SETTLE], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
    settleS = 1 + 0.03 * tt; settleY = -16 * tt;
  }
  let flash = 0;
  for (const F of flashes) {
    const o = interpolate(f, [F, F + DECAY], [0.95, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
    if (f >= F && f < F + DECAY + 1) flash = Math.max(flash, o);
  }
  const inFlash = flashes.some((F) => f >= F && f < F + DECAY);
  const jx = inFlash ? 2 * hash(f * 7 + 1) : 0, jy = inFlash ? 2 * hash(f * 13 + 5) : 0;
  const S = s * settleS;
  const P = (X: number, Y: number) => ({ x: 960 + (X - px) * S + jx, y: 540 + (Y - py) * S + jy + settleY });
  const a = P(sx, SY), b = P(cx, SY);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: a.x, top: a.y, width: SW * S, height: SH * S, borderRadius: 24 * S, overflow: 'hidden', boxShadow: '0 30px 90px rgba(0,0,0,.6)' }}>
        <Sh file="result-card" x={0} y={0} k={(SW * S) / 1440} />
      </div>
      <div style={{ position: 'absolute', left: b.x, top: b.y, width: CW * S, height: SH * S, borderRadius: 28 * S, overflow: 'hidden', boxShadow: `0 0 0 ${4 * S}px ${BRAND.lime}, 0 0 ${60 * S}px ${BRAND.lime}66, 0 30px 90px rgba(0,0,0,.6)`, background: '#000' }}>
        <OffthreadVideo src={staticFile(`results/${clip}.mp4`)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
      {flash > 0 && <AbsoluteFill style={{ background: '#fff', opacity: flash }} />}
    </AbsoluteFill>
  );
};
