import React from 'react';
import { interpolate, useCurrentFrame, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { CL, Full, SANS } from './kit';

export type Crop = [number, number, number]; // cx, cy (CSS px), scale

// trailer-grammar-moves A (trailer-bumper): three equal 9 f hard cuts (0/9/18), each with an internal 1->1.04 linear push,
// 6 f of pure #000 (27-33), title from 33 (16 f fade + 44px out-cubic rise), then a still hold. Three clearly different framings.
export const Bumper: React.FC<{ file: string; n: number; label: string; crops: [Crop, Crop, Crop] }> = ({ file, n, label, crops }) => {
  const f = useCurrentFrame();
  if (f < 27) {
    const i = f < 9 ? 0 : f < 18 ? 1 : 2;
    const k = interpolate(f - i * 9, [0, 9], [1, 1.04], CL);
    const [cx, cy, s] = crops[i];
    return <div style={{ width: 1920, height: 1080, overflow: 'hidden', background: '#000' }}><Full file={file} cx={cx} cy={cy} s={Math.min(1.9, s * k)} /></div>;
  }
  if (f < 33) return <div style={{ width: 1920, height: 1080, background: '#000' }} />;
  const o = interpolate(f, [33, 49], [0, 1], CL);
  const rise = interpolate(f, [33, 49], [44, 0], { ...CL, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.18 * o }}><Full file={file} cx={720} cy={450} s={1.333} /></div>
      <div style={{ opacity: o, transform: `translateY(${rise}px)`, display: 'flex', alignItems: 'center', gap: 40, fontFamily: SANS, fontWeight: 900 }}>
        <span style={{ display: 'grid', placeItems: 'center', width: 150, height: 150, borderRadius: 999, background: BRAND.lime, color: BRAND.bg, fontSize: 96, boxShadow: `0 0 60px ${BRAND.lime}66` }}>{n}</span>
        <span style={{ fontSize: 150, color: '#fff', letterSpacing: -3 }}>{label}</span>
      </div>
    </div>
  );
};
