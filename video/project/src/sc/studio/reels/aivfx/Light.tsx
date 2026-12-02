// light-play-moves. Step 2 = A spotlight-sweep, step 3 = B sheen-sweep (D halation-bloom not used: card says <= 2 light effects per film).
// A kept: dark version constant opacity .07, bright version behind a radial mask circle 380px (0.95 core) at x = 960 + 560 sin(2 pi f / 55), two swings to f110,
// cone (top-collapsing clip-path) + pool light linear fade, bright re-reveal out-cubic f110-125 with light fade decoupled/linear, light layers conditionally unmounted at f125.
// B kept: a 115deg highlight band 1.6x card width, peak .32, 40-68 f inOut cubic, ONE sweep, conditional mount, clipped by the card's rounded overflow, still afterwards.
// Changed: the lit "text" is the real masked screenshot (lime highlight = the control); stage colour is the brand near-black; band tinted faintly lime-white.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, SHOT_L, SHOT_T, Shot } from './common';

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export const SpotA: React.FC<{ file: string; n: number }> = ({ file, n }) => {
  const f = useCurrentFrame();
  const CX = 960, CY = 540, AMP = 560, PERIOD = 55, SWEEP_END = 110, REVEAL_END = 125;
  const x = CX + AMP * Math.sin((2 * Math.PI * Math.min(f, SWEEP_END)) / PERIOD);
  const brighten = interpolate(f, [SWEEP_END, REVEAL_END], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const fadeOut = interpolate(f, [SWEEP_END, REVEAL_END], [1, 0], CL);
  const alive = f < REVEAL_END;
  const mask = `radial-gradient(circle 380px at ${x}px ${CY}px, rgba(0,0,0,1) 0%, rgba(0,0,0,0.95) 45%, rgba(0,0,0,0) 100%)`;
  const S = <div style={{ position: 'absolute', left: SHOT_L, top: SHOT_T }}><Shot file={file} r={20} /></div>;
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.07 }}>{S}</div>
      {alive && (
        <>
          <div style={{ position: 'absolute', inset: 0, opacity: fadeOut, clipPath: `polygon(${CX - 70}px -40px, ${CX + 70}px -40px, ${x + 420}px ${CY + 230}px, ${x - 420}px ${CY + 230}px)`, background: 'linear-gradient(to bottom, rgba(236,255,170,0.16), rgba(236,255,170,0.03) 85%, rgba(236,255,170,0) 100%)' }} />
          <div style={{ position: 'absolute', inset: 0, opacity: fadeOut, background: `radial-gradient(circle 460px at ${x}px ${CY}px, rgba(236,255,170,0.20) 0%, rgba(236,255,170,0.07) 55%, rgba(236,255,170,0) 100%)` }} />
          <div style={{ position: 'absolute', inset: 0, opacity: fadeOut, WebkitMaskImage: mask, maskImage: mask }}>{S}</div>
        </>
      )}
      <div style={{ position: 'absolute', inset: 0, opacity: brighten }}>{S}</div>
      <ChapterPill n={n} at={8} />
    </div>
  );
};

export const SheenB: React.FC<{ file: string; n: number }> = ({ file, n }) => {
  const f = useCurrentFrame();
  const CW = 1440, CH = 900, SW = CW * 1.6;
  const k = interpolate(f, [0, 34], [0.9, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const active = f >= 40 && f <= 68;
  const sx = interpolate(f, [40, 68], [-SW, CW], { ...CL, easing: Easing.inOut(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 50% 55% at 50% 48%, rgba(217,255,0,0.08), transparent 70%)' }} />
      <div style={{ position: 'absolute', left: 960 - (CW * k) / 2, top: SHOT_T + (CH - CH * k) / 2, borderRadius: 24, overflow: 'hidden', boxShadow: `0 30px 80px rgba(0,0,0,0.5), 0 0 0 2px ${BRAND.lime}55` }}>
        <Shot file={file} k={k} />
        {active && <div style={{ position: 'absolute', left: 0, top: 0, width: SW * k, height: CH * k, transform: `translateX(${sx * k}px)`, background: 'linear-gradient(115deg, transparent 42%, rgba(255,255,235,0.32) 50%, transparent 58%)', pointerEvents: 'none' }} />}
      </div>
      <ChapterPill n={n} at={8} />
    </div>
  );
};
