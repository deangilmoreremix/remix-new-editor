// brand-frame-snap (close) ported from demos/effects/brand-frame-snap/BrandFrameSnap.tsx. Kept: 4 solid frame bars (not CSS border) 0 -> 44 px easeOut over 18 f BEFORE the window,
// window spring(damping 16, stiffness 110, mass 1) from y +560 and scale .82 -> 1 starting f 14, hold, FLIP at f 80 = frame colour + window content + band label swap on the SAME frame,
// 3 f white flash pulse (.55 stepping down .18 per frame) + damped thickness bounce exp(-.22t)cos(.9t)*10.
// Changed: window = the real screenshot (campaign-goal -> view-campaign on the flip), blue/green -> lime/orange, the window sits LEFT and the closing lines stack in a right column (variant),
// labels = studio name -> "View campaign" (step label), tagline + smartvid.app are in the frame.
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { studioById } from '../../data';
import { Layer, stepLabel } from './common';

const NAME = studioById('campaign').name;
const A = '#d9ff00', B = '#ff5a36', FLIP = 80, FT = 44;
const cl = (t: number) => Math.min(1, Math.max(0, t));

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const mode = f < FLIP ? 0 : 1;
  const col = mode ? B : A;
  const grow = 1 - Math.pow(1 - cl(f / 18), 3), fw = FT * grow;
  const drop = spring({ frame: f - 14, fps: 30, config: { damping: 16, stiffness: 110, mass: 1 } });
  const wy = interpolate(drop, [0, 1], [560, 0]), ws = interpolate(drop, [0, 1], [0.82, 1]), wo = interpolate(drop, [0, 0.25], [0, 1], { extrapolateRight: 'clamp' });
  const since = f - FLIP;
  const flash = since >= 0 && since < 3 ? 0.55 - since * 0.18 : 0;
  const bump = since >= 0 ? Math.exp(-since * 0.22) * Math.cos(since * 0.9) * 10 : 0;
  const w = fw + bump;
  const tx = interpolate(f, [34, 52], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const WK = 1130 / 1440;
  return (
    <AbsoluteFill style={{ background: '#111318', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: w, background: BRAND.bg, borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 70 - w, top: 140 - w, width: 1130, height: 706, borderRadius: 18, overflow: 'hidden', opacity: wo, transform: `translateY(${wy}px) scale(${ws})`, boxShadow: '0 24px 70px rgba(0,0,0,.5)' }}>
          <Layer file={mode ? 'view-campaign' : 'campaign-goal'} k={WK} />
        </div>
        <div style={{ position: 'absolute', left: 1290 - w, top: 250 - w, width: 560, opacity: tx, transform: `translateX(${(1 - tx) * 40}px)` }}>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 64, lineHeight: 1.08, color: '#fff', letterSpacing: -1 }}>Every creative tool, one place.</div>
          <div style={{ marginTop: 36, display: 'inline-block', fontFamily: BRAND.font, fontWeight: 900, fontSize: 44, color: '#05070b', padding: '8px 30px', borderRadius: 999, background: BRAND.lime }}>smartvid.app</div>
        </div>
      </div>
      {[{ left: 0, top: 0, right: 0, height: w }, { left: 0, bottom: 0, right: 0, height: w }, { left: 0, top: 0, bottom: 0, width: w }, { right: 0, top: 0, bottom: 0, width: w }].map((p, i) => (
        <div key={i} style={{ position: 'absolute', background: col, ...(p as React.CSSProperties) }} />
      ))}
      <div style={{ position: 'absolute', left: 70, top: 0, height: w, display: 'flex', alignItems: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 22, letterSpacing: 3, color: '#05070b', opacity: grow }}>{mode ? stepLabel(8) : NAME}</div>
      {flash > 0 && <AbsoluteFill style={{ background: '#fff', opacity: flash }} />}
    </AbsoluteFill>
  );
};
