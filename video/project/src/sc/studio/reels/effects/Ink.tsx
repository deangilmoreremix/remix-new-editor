// ink-bleed-reveal (print-texture-transitions B). Ported from demos/transition/print-texture-transitions/InkBleedReveal:
// new scene inside <foreignObject> under an SVG <mask>; white circle with feTurbulence(0.02, 3 oct, seed 7) +
// feDisplacementMap scale 60->160; radius out-quad 0->1450 with +-8% sine wobble decaying to 0 over the last 20f;
// mask removed on settle so the end is truly still. Timeline is passed in (start/end) so the settle lands on a beat.
import React, { useId } from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';

export const InkBleed: React.FC<{ old: React.ReactNode; nu: React.ReactNode; cx: number; cy: number; start: number; end: number }> = ({ old, nu, cx, cy, start, end }) => {
  const f = useCurrentFrame();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const baseR = interpolate(f, [start, end], [0, 1450], { easing: Easing.out(Easing.quad), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const env = interpolate(f, [end - 20, end], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const r = Math.max(0, baseR * (1 + 0.08 * Math.sin(f * 0.32) * env));
  const disp = interpolate(f, [start, end], [60, 160], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const settled = f >= end + 2;
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0 }}>{old}</div>
      {settled ? (
        <div style={{ position: 'absolute', inset: 0 }}>{nu}</div>
      ) : (
        <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, display: 'block' }}>
          <defs>
            <filter id={`bleed-${uid}`} x="-40%" y="-40%" width="180%" height="180%">
              <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="3" seed="7" result="noise" />
              <feDisplacementMap in="SourceGraphic" in2="noise" scale={disp} xChannelSelector="R" yChannelSelector="G" />
            </filter>
            <mask id={`mask-${uid}`} maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
              <rect x="0" y="0" width="1920" height="1080" fill="black" />
              {r > 0.5 && <circle cx={cx} cy={cy} r={r} fill="white" filter={`url(#bleed-${uid})`} />}
            </mask>
          </defs>
          <g mask={`url(#mask-${uid})`}>
            <foreignObject x="0" y="0" width="1920" height="1080"><div style={{ width: 1920, height: 1080, position: 'relative' }}>{nu}</div></foreignObject>
          </g>
        </svg>
      )}
    </div>
  );
};
