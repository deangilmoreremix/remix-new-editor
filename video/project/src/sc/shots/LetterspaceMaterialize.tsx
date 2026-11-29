// Port of video-shotcraft card `letterspace-materialize` (demos/opening/letterspace-materialize v3).
// Kept from the demo: all strokes share ONE progress p (same start frame, same end frame, no stagger),
// pathLength-normalised continuous dash draw, easeInOut, skeleton 78x64 glyphs, ~0.6em letter spacing,
// START=16f / DUR=52f, completion glow pulse, still hold >= 30f.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND, beatF } from '../beat';

export const LETTERSPACE_BEATS = 7;

// Demo glyphs (S, M, A, R, P kept as is) + hand-drawn T, V, I, D, '.' in the same 78x64 box.
const GLYPHS: Record<string, string> = {
  S: 'M 62 13 C 51 4, 18 3, 15 15 C 12 26, 29 29, 39 31 C 50 33, 66 37, 63 48 C 60 59, 21 61, 11 50',
  P: 'M 12 59 L 12 5 L 44 5 C 64 5, 64 32, 44 32 L 12 32',
  R: 'M 12 59 L 12 5 L 44 5 C 64 5, 64 31, 44 31 L 12 31 M 42 31 L 64 59',
  M: 'M 8 59 L 8 6 L 39 38 L 70 6 L 70 59',
  A: 'M 7 59 L 39 5 L 71 59 M 17 41 L 61 41',
  T: 'M 6 5 L 72 5 M 39 5 L 39 59',
  V: 'M 7 5 L 39 59 L 71 5',
  I: 'M 21 5 L 57 5 M 39 5 L 39 59 M 21 59 L 57 59',
  D: 'M 12 5 L 12 59 L 34 59 C 72 59, 72 5, 34 5 L 12 5',
  '.': 'M 14 54 L 14 58',
};

const WORD = 'SMARTVID.APP';
const LIME_FROM = 8; // index of '.' : ".APP" is lime
const START = 16;
const DUR = 52;
const SCALE = 1.12;
const GW = 78;
const PERIOD_W = 28;
const GAP = 0.6 * GW * SCALE; // ~0.6em, em = glyph width

export const LETTERSPACE_SFX_HINTS = [
  { at: START, kind: 'riser', note: 'soft rise under the draw' },
  { at: START + DUR, kind: 'sparkle', note: 'crystallise on completion' },
];

export const LetterspaceMaterialize: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [START, START + DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  const doneGlow = interpolate(frame, [START + DUR, START + DUR + 8], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const glowAmt = p >= 1 ? doneGlow : p > 0.7 ? (p - 0.7) / 0.3 : 0;

  const bgIn = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  const exit = interpolate(frame, [D - 7, D - 1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const kick = interpolate(frame, [START + DUR + 6, START + DUR + 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const letters = WORD.split('').map((ch, i) => {
    const lime = i >= LIME_FROM;
    const w = ch === '.' ? PERIOD_W : GW;
    const col = lime ? BRAND.lime : '#ffffff';
    const glow = lime ? '217,255,0' : '255,255,255';
    return (
      <svg key={i} width={w * SCALE} height={64 * SCALE} viewBox={`0 0 ${w} 64`} style={{ overflow: 'visible', display: 'block' }}>
        {p > 0 && (
          <path d={GLYPHS[ch]} fill="none" stroke={col} strokeWidth={5.5} strokeLinecap="round" strokeLinejoin="round"
            pathLength={1} strokeDasharray={1} strokeDashoffset={1 - e}
            style={{ filter: `drop-shadow(0 0 ${5 + glowAmt * 10}px rgba(${glow},${0.25 + glowAmt * 0.35}))` }} />
        )}
      </svg>
    );
  });

  return (
    <AbsoluteFill style={{ background: BRAND.bg, alignItems: 'center', justifyContent: 'center', opacity: exit }}>
      <div style={{
        position: 'absolute', inset: 0, opacity: bgIn,
        background: 'radial-gradient(ellipse 900px 380px at 50% 50%, rgba(217,255,0,0.075) 0%, rgba(217,255,0,0.025) 45%, rgba(5,7,11,0) 75%)',
      }} />
      <div style={{ display: 'flex', gap: GAP, alignItems: 'center' }}>{letters}</div>
      <div style={{
        position: 'absolute', left: 0, right: 0, top: 640, textAlign: 'center', opacity: kick * 0.85,
        fontFamily: BRAND.font, fontWeight: 600, fontSize: 34, letterSpacing: '0.18em', color: '#ffffff', textTransform: 'none',
      }}>
        Every creative tool, one place.
      </div>
    </AbsoluteFill>
  );
};

export const LETTERSPACE_FRAMES = beatF(LETTERSPACE_BEATS);
