import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Full } from './kit';

// letterspace-materialize: skeleton stroke glyphs (78x64 view box, wide-ish, thin stroke); ALL letters share one progress p
// (same start, same finish), pathLength-normalised continuous draw, ~0.6em tracking, easeInOut, >=30 f still hold.
const G: Record<string, string> = {
  S: 'M 62 13 C 51 4, 18 3, 15 15 C 12 26, 29 29, 39 31 C 50 33, 66 37, 63 48 C 60 59, 21 61, 11 50',
  U: 'M 12 5 L 12 40 C 12 59, 66 59, 66 40 L 66 5',
  E: 'M 62 5 L 12 5 L 12 59 L 62 59 M 12 31 L 56 31',
  R: 'M 12 59 L 12 5 L 44 5 C 64 5, 64 31, 44 31 L 12 31 M 42 31 L 64 59',
  H: 'M 12 5 L 12 59 M 66 5 L 66 59 M 12 31 L 66 31',
  M: 'M 8 59 L 8 6 L 39 38 L 70 6 L 70 59',
  A: 'M 7 59 L 39 5 L 71 59 M 17 41 L 61 41',
  T: 'M 8 5 L 70 5 M 39 5 L 39 59',
  V: 'M 8 5 L 39 59 L 70 5',
  I: 'M 24 5 L 54 5 M 39 5 L 39 59 M 24 59 L 54 59',
  D: 'M 12 5 L 12 59 L 36 59 C 74 59, 74 5, 36 5 L 12 5',
  O: 'M 39 5 C 8 5, 8 59, 39 59 C 70 59, 70 5, 39 5',
  C: 'M 66 14 C 56 2, 12 2, 12 32 C 12 62, 56 62, 66 50',
  L: 'M 12 5 L 12 59 L 64 59',
};
const START = 16, DUR = 52;

const Line: React.FC<{ word: string; e: number; glow: number }> = ({ word, e, glow }) => (
  <div style={{ display: 'flex', gap: 30, justifyContent: 'center' }}>
    {word.split('').map((ch, i) => (
      <svg key={i} width={78} height={64} viewBox="0 0 78 64" style={{ overflow: 'visible', display: 'block' }}>
        {G[ch] && e > 0 ? (
          <path d={G[ch]} fill="none" stroke="#f6f8ee" strokeWidth={5.5} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - e}
            style={{ filter: `drop-shadow(0 0 ${6 + glow * 12}px rgba(217,255,0,${0.3 + glow * 0.4}))` }} />
        ) : null}
      </svg>
    ))}
  </div>
);

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const p = interpolate(f, [START, START + DUR], [0, 1], { ...CLx });
  const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  const dg = interpolate(f, [START + DUR, START + DUR + 8], [1, 0], { ...CLx });
  const glow = p >= 1 ? dg : p > 0.7 ? (p - 0.7) / 0.3 : 0;
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.2, filter: 'blur(10px) brightness(0.8)' }}><Full file="overview" cx={720} cy={450} s={1.333} /></div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 380, height: 300, background: `radial-gradient(ellipse at center, ${BRAND.lime}1c 0%, transparent 70%)`, filter: 'blur(30px)' }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 70, transform: 'scale(1.1)' }}>
          <Line word="SMART VIDEO" e={e} glow={glow} />
          <Line word="SCHEDULER" e={e} glow={glow} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
const CLx = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
