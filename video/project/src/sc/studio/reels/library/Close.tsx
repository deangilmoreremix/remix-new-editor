// cel-flash-stomp (typography): three big words, one per ~30f, hard cuts; each stamps in (6f, scale 1.18 -> 0.98 -> 1 with
// Easing.out(poly(5)), rotate +2.5 / -2.5 / 0 deg) and from the landing frame the BACKGROUND layer alternates between two solid
// colours every 2f for 6f while the text layer stays perfectly still; last word flashes 8f with a wider colour gap and the bottom
// strip fades in 14f from its landing; true stillness >= 45f at the end. Background layer holds nothing but colour.
// Changed: brand pair instead of grey: lime #d9ff00 <-> deep lime #a9c800 (last #8fae00, bigger gap, as the demo goes #cfcfca -> #c4c4c0);
// ink text; words are "Library" / "Every creative tool," / "one place." (the allowed tagline split in two), strip = ink bar with smartvid.app.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { STUDIO_NAME } from './common';

type Word = { text: string; start: number; end: number; rot: number; flashLen: number; dark: string; size: number };
const LAND = 6;
const WORDS: Word[] = [
  { text: STUDIO_NAME, start: 0, end: 30, rot: 2.5, flashLen: 6, dark: '#a9c800', size: 300 },
  { text: 'Every creative tool,', start: 30, end: 60, rot: -2.5, flashLen: 6, dark: '#a9c800', size: 140 },
  { text: 'one place.', start: 60, end: 9999, rot: 0, flashLen: 8, dark: '#8fae00', size: 260 },
];
export const CLOSE_LAND = WORDS.map((w) => w.start + LAND);

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const w = WORDS.find((x) => f >= x.start && f < x.end)!;
  const t = f - w.start;
  const scale = t < 4 ? interpolate(t, [0, 4], [1.18, 0.98], { extrapolateRight: 'clamp', easing: Easing.out(Easing.poly(5)) })
    : interpolate(t, [4, LAND], [0.98, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const ft = t - LAND;
  const bg = ft >= 0 && ft < w.flashLen && Math.floor(ft / 2) % 2 === 0 ? w.dark : BRAND.lime;
  const strip = interpolate(f, [66, 80], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  return (
    <div style={{ width: 1920, height: 1080, background: bg, position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingBottom: 60 }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: w.size, color: BRAND.bg, letterSpacing: -4, whiteSpace: 'nowrap', transform: `scale(${scale}) rotate(${w.rot}deg)` }}>{w.text}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 110, background: BRAND.bg, opacity: strip, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 52, color: BRAND.lime, letterSpacing: 2 }}>smartvid.app</div>
    </div>
  );
};
