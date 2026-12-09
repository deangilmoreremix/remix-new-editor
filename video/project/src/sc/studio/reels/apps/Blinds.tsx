// wipe-transitions, variant B blinds-slice (process chapters of steps 1 and 3; B only, used exactly twice in the film, A never used).
// Kept from the demo (BlindsSlice.tsx): 12 strips of 160px, inner full page with negative margin; A scaleX(1-p) from the left edge, B scaleX(p) from the right edge,
// shared p = Easing.in(cubic) over 10f, stagger 2f per column, wave starts f20 (so the previous state holds >=20f), seam light = 16px white .45 + 6px black .55 + 3px white .95
// with 2f fade in/out; at wave end (52f) all strip structure is unmounted and B renders whole; 98f+ true still (here stretched: final hold fills the shot).
// Changed: A/B pages are real screenshot crops (CropPage) instead of the grey fake dashboards; seam core tinted lime-white on near-black (kept the dark outline for bright crops).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { ChapterPill, CropPage, CropSpec } from './common';

const STRIPS = 12, W = 160, WAVE_START = 20, STAGGER = 2, FLIP = 10;
const WAVE_END = WAVE_START + (STRIPS - 1) * STAGGER + FLIP;

export const Blinds: React.FC<{ n: number; a: CropSpec; b: CropSpec; cyA?: number; cyB?: number }> = ({ n, a, b, cyA, cyB }) => {
  const f = useCurrentFrame();
  const c = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const PA = <CropPage c={a} cy={cyA} />;
  const PB = <CropPage c={b} cy={cyB} />;
  if (f >= WAVE_END) return <AbsoluteFill>{PB}<ChapterPill n={n} at={0} /></AbsoluteFill>;
  const seams: { x: number; o: number }[] = [];
  const slice = (x: number, page: React.ReactNode) => <div style={{ width: 1920, height: 1080, marginLeft: -x, position: 'relative' }}>{page}</div>;
  const strips = Array.from({ length: STRIPS }).map((_, i) => {
    const x = i * W, s = WAVE_START + i * STAGGER, e = s + FLIP;
    const box: React.CSSProperties = { position: 'absolute', left: x, top: 0, width: W, height: 1080, overflow: 'hidden' };
    if (f < s) return <div key={i} style={box}>{slice(x, PA)}</div>;
    if (f >= e) return <div key={i} style={box}>{slice(x, PB)}</div>;
    const p = interpolate(f, [s, e], [0, 1], { ...c, easing: Easing.in(Easing.cubic) });
    seams.push({ x: x + W * (1 - p), o: Math.min(interpolate(f, [s, s + 2], [0, 1], c), interpolate(f, [e - 2, e], [1, 0], c)) });
    return (
      <div key={i} style={box}>
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', transform: `scaleX(${1 - p})`, transformOrigin: '0% 50%' }}>{slice(x, PA)}</div>
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', transform: `scaleX(${p})`, transformOrigin: '100% 50%' }}>{slice(x, PB)}</div>
      </div>
    );
  });
  return (
    <AbsoluteFill style={{ background: '#05070b' }}>
      {strips}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {seams.map((s, i) => (
          <g key={i} opacity={s.o}>
            <line x1={s.x} y1={0} x2={s.x} y2={1080} stroke="rgba(217,255,0,0.45)" strokeWidth={16} />
            <line x1={s.x} y1={0} x2={s.x} y2={1080} stroke="rgba(0,0,0,0.55)" strokeWidth={6} />
            <line x1={s.x} y1={0} x2={s.x} y2={1080} stroke="rgba(255,255,255,0.95)" strokeWidth={3} />
          </g>
        ))}
      </svg>
      <ChapterPill n={n} at={0} />
    </AbsoluteFill>
  );
};
