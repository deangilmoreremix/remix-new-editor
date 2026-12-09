// speed-ramp-freeze, freeze-annotate form (result chapter; no clips exist, so the surface is the final step screenshot recently-used.png only).
// Kept from the demo (FreezeAnnotateReal.tsx): src-frame remap 0-45 flow / 45-100 freeze (slope 0, instant) / 100-135 thaw; dx = src*22 px; rail pitch 460+60;
// marker ellipse drawn 52-60f (stroke-dashoffset, C=1750) rotate(-6) with feTurbulence fractalNoise .02 / 2 oct / seed 7 / displacement scale 7, stroke 8; arrow 60-66f;
// marker fades 96-104f (fade starts before the thaw at 100); target card sharp and screen-centred at the freeze (X0 chosen so the target centre = 960 at dx 990).
// Changed: cards are real crops of the 4 app cards in recently-used.png (320x200 css at k=1.44 -> 461 wide), cycled; target index 6 (Upscale Suite card); marker is lime
// (#d9ff00) instead of amber; thaw lands exactly on tile 8 and then holds still for the rest of the shot (>=15f still).
import React, { useId } from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, ResultPill } from './common';

const CARD_W = 460, PITCH = 520, TARGET_I = 6, X0 = -1400, K = 1.44;
const CARDS = [100, 430, 760, 1090];

export const Freeze: React.FC = () => {
  const frame = useCurrentFrame();
  const id = `rough-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const c = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const src = interpolate(frame, [0, 45, 100, 135], [0, 45, 45, 92.27], c);
  const dx = src * 22;
  const draw = interpolate(frame, [52, 60], [0, 1], c);
  const arrow = interpolate(frame, [60, 66], [0, 1], c);
  const fade = interpolate(frame, [96, 104], [1, 0], c);
  const targetX = X0 + TARGET_I * PITCH - dx + CARD_W / 2;
  const CY = 540, C = 1750;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(217,255,0,0.05), transparent 70%)' }} />
      <div style={{ position: 'absolute', top: CY - 144, left: 0, transform: `translateX(${X0 - dx}px)` }}>
        {Array.from({ length: 14 }).map((_, k) => (
          <div key={k} style={{ position: 'absolute', left: k * PITCH, top: 0, boxShadow: '0 6px 30px rgba(0,0,0,0.6)', borderRadius: 18 }}>
            <Crop file="recently-used" x={CARDS[k % 4]} y={590} w={320} h={200} k={K} r={18} />
          </div>
        ))}
      </div>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: fade }}>
        <defs>
          <filter id={id}>
            <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="7" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="7" />
          </filter>
        </defs>
        <ellipse cx={targetX} cy={CY} rx={300} ry={200} fill="none" stroke={BRAND.lime} strokeWidth={8} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - draw)} transform={`rotate(-6 ${targetX} ${CY})`} filter={`url(#${id})`} />
        <path d={`M ${targetX + 340} 190 Q ${targetX + 230} 240 ${targetX + 150} 330`} fill="none" stroke={BRAND.lime} strokeWidth={8} strokeLinecap="round" strokeDasharray={420} strokeDashoffset={420 * (1 - arrow)} filter={`url(#${id})`} />
      </svg>
      <ResultPill at={4} />
    </AbsoluteFill>
  );
};
