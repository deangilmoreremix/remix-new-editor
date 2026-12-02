// brand-frame-snap (effects) ported from demos/effects/brand-frame-snap/BrandFrameSnap.tsx.
// Kept: 4 solid frame bars (not CSS border) 0 -> 44 px easeOut over 18 f BEFORE the window, window spring(damping 16, stiffness 110, mass 1) from y +560, scale .82 -> 1 starting at f 14,
// hold after landing, FLIP at f 80 = frame colour + window content + band label swap on the SAME frame, 3 f white flash pulse (.55 stepping down) + damped thickness bounce exp(-.22t)cos(.9t)*10.
// Changed: grey recording window -> the real studio screenshot (overview -> result-card on the flip), blue/green -> lime/teal brand pair, DESIGN/DEV MODE labels -> studio name / "Result",
// the closing lines (tagline + smartvid.app) sit under the window inside the frame.
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { studioById } from '../../data';
import { Sh } from './common';

const NAME = studioById('character').name;
const A = '#d9ff00', B = '#2fe0c0', FLIP = 80, FT = 44;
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
  const tx = interpolate(f, [44, 58], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: '#111318', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: w, background: BRAND.bg, borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 312 - w, top: 94 - w, width: 1296, height: 810, borderRadius: 18, overflow: 'hidden', opacity: wo, transform: `translateY(${wy}px) scale(${ws})`, boxShadow: '0 24px 70px rgba(0,0,0,.5)' }}>
          <Sh file={mode ? 'result-card' : 'overview'} x={0} y={0} k={0.9} />
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 930 - w, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 36, opacity: tx, transform: `translateY(${(1 - tx) * 20}px)` }}>
          <div style={{ fontFamily: BRAND.font, fontWeight: 700, fontSize: 40, color: 'rgba(255,255,255,.85)' }}>Every creative tool, one place.</div>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 44, color: '#05070b', padding: '6px 26px', borderRadius: 999, background: BRAND.lime }}>smartvid.app</div>
        </div>
      </div>
      {[{ left: 0, top: 0, right: 0, height: w }, { left: 0, bottom: 0, right: 0, height: w }, { left: 0, top: 0, bottom: 0, width: w }, { right: 0, top: 0, bottom: 0, width: w }].map((p, i) => (
        <div key={i} style={{ position: 'absolute', background: col, ...(p as React.CSSProperties) }} />
      ))}
      <div style={{ position: 'absolute', left: 70, top: 0, height: w, display: 'flex', alignItems: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 22, letterSpacing: 3, color: '#05070b', opacity: grow }}>{mode ? 'Result' : NAME}</div>
      {flash > 0 && <AbsoluteFill style={{ background: '#fff', opacity: flash }} />}
    </AbsoluteFill>
  );
};
