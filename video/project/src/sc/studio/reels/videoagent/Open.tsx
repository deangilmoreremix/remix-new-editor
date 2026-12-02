import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BG, CL, F, Page } from './common';

// letterspace-materialize v3 (demo kept): skeleton single-stroke glyphs in a 78x64 box, every glyph shares ONE progress p
// (same start frame, same finish frame, no per-letter stagger), pathLength=1 dash draw, easeInOut, letter gap ~0.6em.
const GLYPHS: Record<string, string> = {
  V: 'M 8 5 L 39 59 L 70 5',
  I: 'M 24 5 L 54 5 M 39 5 L 39 59 M 24 59 L 54 59',
  D: 'M 12 5 L 12 59 L 38 59 C 74 59, 74 5, 38 5 L 12 5',
  E: 'M 62 5 L 12 5 L 12 59 L 62 59 M 12 31 L 56 31',
  O: 'M 39 4 C -6 4, -6 60, 39 60 C 84 60, 84 4, 39 4',
  A: 'M 7 59 L 39 5 L 71 59 M 17 41 L 61 41',
  G: 'M 66 14 C 58 3, 14 1, 12 30 C 10 59, 58 64, 66 48 L 66 34 L 42 34',
  N: 'M 12 59 L 12 5 L 66 59 L 66 5',
  T: 'M 8 5 L 70 5 M 39 5 L 39 59',
};
const WORDS = ['VIDEO', 'AGENT'];
export const OPEN_START = 16; // all glyphs start together
export const OPEN_DUR = 52;   // all glyphs finish together
const K = 1.4;

export const OpenTitle: React.FC = () => {
  const f = useCurrentFrame();
  const p = interpolate(f, [OPEN_START, OPEN_START + OPEN_DUR], [0, 1], CL);
  const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  const doneGlow = interpolate(f, [OPEN_START + OPEN_DUR, OPEN_START + OPEN_DUR + 8], [1, 0], CL);
  const glowAmt = p >= 1 ? doneGlow : p > 0.7 ? (p - 0.7) / 0.3 : 0;
  const amb = interpolate(f, [0, 30], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {/* ambient bed: the real overview page, heavily defocused and darkened */}
      <div style={{ position: 'absolute', inset: 0, opacity: 0.3 * amb, filter: 'blur(26px) brightness(0.55)', transform: 'scale(1.1)' }}><Page file={F.overview} /></div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 560, height: 220, background: 'linear-gradient(180deg, rgba(217,255,0,0) 0%, rgba(217,255,0,0.07) 45%, rgba(0,0,0,0) 100%)', filter: 'blur(24px)' }} />
      <div style={{ position: 'absolute', left: 260, top: 250, width: 1400, height: 520, background: 'radial-gradient(ellipse at center, rgba(217,255,0,0.08) 0%, rgba(0,0,0,0) 68%)', filter: 'blur(30px)' }} />
      <div style={{ display: 'flex', gap: 120, alignItems: 'center' }}>
        {WORDS.map((w, wi) => (
          <div key={wi} style={{ display: 'flex', gap: 40 }}>
            {w.split('').map((ch, li) => (
              <svg key={li} width={78 * K} height={64 * K} viewBox="0 0 78 64" style={{ overflow: 'visible', display: 'block' }}>
                {p > 0 && (
                  <path d={GLYPHS[ch]} fill="none" stroke="#f4f6ee" strokeWidth={5.5} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - e}
                    style={{ filter: `drop-shadow(0 0 ${6 + glowAmt * 12}px rgba(217,255,0,${0.28 + glowAmt * 0.45}))` }} />
                )}
              </svg>
            ))}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
