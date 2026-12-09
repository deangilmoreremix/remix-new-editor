import React from 'react';
import { interpolate, useCurrentFrame, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { CL, Full, SANS } from './kit';

// edit-hook-moves (logo-sting-button): previous shot darkens to black (14-24), 6 f black, logo in 10 f (opacity + 0.96->1), held 30 f (viewer thinks it ended),
// then a 12 f hard-cut easter egg close-up never seen before (sidebar pushed out, tick dot lit only on egg frames 4-5), hard cut back to the very same
// logo branch (all values clamped to their end state) and a truly still hold >= 60 f. No dissolves.
const Lock: React.FC<{ o: number; sc: number }> = ({ o, sc }) => (
  <div style={{ width: 1920, height: 1080, background: BRAND.bg, display: 'grid', placeItems: 'center' }}>
    <div style={{ opacity: o, transform: `scale(${sc})`, textAlign: 'center', fontFamily: SANS, fontWeight: 900 }}>
      <div style={{ fontSize: 124, color: '#fff', letterSpacing: -3, lineHeight: 1 }}>Smart Video Scheduler</div>
      <div style={{ fontSize: 56, color: BRAND.lime, marginTop: 34, textShadow: `0 0 30px ${BRAND.lime}66` }}>smartvid.app</div>
      <div style={{ fontSize: 34, color: 'rgba(255,255,255,.72)', marginTop: 22, fontWeight: 800 }}>Every creative tool, one place.</div>
    </div>
  </div>
);

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  if (f < 24) {
    const d = interpolate(f, [14, 23], [0, 1], { ...CL, easing: Easing.in(Easing.cubic) });
    return <div style={{ width: 1920, height: 1080, background: '#000', position: 'relative', overflow: 'hidden' }}><Full file="analytics-tab" cx={720} cy={450} s={1.333} /><div style={{ position: 'absolute', inset: 0, background: '#000', opacity: d }} /></div>;
  }
  if (f < 30) return <div style={{ width: 1920, height: 1080, background: '#000' }} />;
  if (f >= 70 && f < 82) {
    const e = f - 70;
    return (
      <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden' }}>
        <Full file="schedule-tab" cx={935} cy={330} s={1.9} />
        {e >= 4 && e < 6 ? <div style={{ position: 'absolute', right: 90, bottom: 80, width: 56, height: 56, borderRadius: 28, background: BRAND.lime, boxShadow: `0 0 30px ${BRAND.lime}` }} /> : null}
      </div>
    );
  }
  const o = interpolate(f, [30, 40], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const sc = interpolate(f, [30, 40], [0.96, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  return <Lock o={o} sc={sc} />;
};
