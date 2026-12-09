// gradient-word-sweep (typography) ported from demos/typography/gradient-word-sweep/GradientWordSweep.tsx (v3). Kept (all tuned): enter 0-12, FILL 12->30 (18 f, out-quad), trailing wavefront boost band
// 34% of the word (blur 9, brightness 1.7, fades 30->40, no follow-light dots), 4 glow layers at opacity .55/.55/.62/.72 (masked soft edges 14/10/7%), head-char over-bright core only while filling,
// thin magenta 3-layer lightning (6/2.4/1.4, long + short bolts), mulberry32 seed 20260718, flashes sparse (window 33-103, 1-4 f life), glow breathing .82+.18*noise, text outside the key word stays still white.
// Changed: sentence -> "Text to Video" (key word = Video, the studio name) + the allowed tagline; Avenir 700 -> Inter 900 italic at 190 px (bolt svg scaled .85 to the shorter key word);
// gradient is lime -> mint -> cyan -> violet (brand lime start) instead of blue -> pink -> amber; bolts keep the magenta tint (user ruling). Stretch only the final hold (118 f total).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, mulberry32 } from './common';
import { BRAND } from '../../../beat';

const GRAD = 'linear-gradient(92deg, #d9ff00 0%, #7dffb4 30%, #59c2ff 62%, #9d6bff 100%)';
const FILL_START = 12, FILL_END = 30, LIGHT_START = FILL_END + 3;
const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const rand = mulberry32(20260718);
const FLICKER: number[] = Array.from({ length: 160 }, () => rand());
type Bolt = { d: string; long: boolean };
const makeLong = (r: () => number): Bolt => {
  const x0 = 30 + r() * 220, x1 = x0 + 160 + r() * 320, yBase = 38 + r() * 42, n = 7 + Math.floor(r() * 4);
  let d = `M ${x0.toFixed(1)} ${(yBase + 26 + r() * 20).toFixed(1)}`;
  for (let i = 1; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n + (r() - 0.5) * 22;
    const arch = Math.sin((i / n) * Math.PI) * -22;
    const y = yBase + arch + (r() - 0.5) * 30 + (i === n ? 30 + r() * 18 : 0);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return { d, long: true };
};
const makeShort = (r: () => number): Bolt => {
  const x = 60 + r() * 540, y0 = 72 + r() * 24, y1 = y0 + 55 + r() * 45, n = 4 + Math.floor(r() * 3);
  let d = `M ${x.toFixed(1)} ${y0.toFixed(1)}`;
  for (let i = 1; i <= n; i++) d += ` L ${(x + (r() - 0.5) * 30).toFixed(1)} ${(y0 + ((y1 - y0) * i) / n).toFixed(1)}`;
  return { d, long: false };
};
const BOLTS: Bolt[] = Array.from({ length: 16 }, (_, i) => (i % 3 === 0 ? makeShort(rand) : makeLong(rand)));
type Flash = { at: number; life: number; bolt: number };
const FLASHES: Flash[] = Array.from({ length: 36 }, () => ({ at: LIGHT_START + Math.floor(rand() * 70), life: 2 + Math.floor(rand() * 4), bolt: Math.floor(rand() * BOLTS.length) }));

const WORD = 'Video';
export const Open: React.FC<{ D: number }> = () => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 12], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const p = interpolate(frame, [FILL_START, FILL_END], [0, 1], { ...CL, easing: Easing.out(Easing.quad) });
  const pPct = p * 100;
  const filling = frame >= FILL_START && frame <= FILL_END + 4;
  const headFade = interpolate(frame, [FILL_END, FILL_END + 6], [1, 0], CL);
  const trailFade = interpolate(frame, [FILL_END, FILL_END + 10], [1, 0], CL);
  const TRAIL = 34;
  const trailMask = `linear-gradient(90deg, transparent 0%, transparent ${Math.max(0, pPct - TRAIL)}%, rgba(0,0,0,0.9) ${Math.max(0, pPct - 3)}%, rgba(0,0,0,0.9) ${Math.min(100, pPct + 1)}%, transparent ${Math.min(100, pPct + 6)}%)`;
  const noise = FLICKER[Math.min(frame, FLICKER.length - 1)];
  const active = FLASHES.filter((f) => frame >= f.at && frame < f.at + f.life);
  const boltBoost = active.length > 0 ? 0.35 : 0;
  const glowLvl = interpolate(frame, [FILL_START, FILL_END], [0, 1], CL) * (0.82 + 0.18 * noise) + boltBoost;
  const softMask = (soft: number) => (p >= 1 ? 'none' : `linear-gradient(90deg, #000 0%, #000 ${Math.max(0, pPct - soft)}%, transparent ${Math.min(100, pPct + soft * 0.6)}%)`);
  const maskStyle = (soft: number): React.CSSProperties => (p >= 1 ? {} : { WebkitMaskImage: softMask(soft), maskImage: softMask(soft) });
  const lineStyle: React.CSSProperties = { fontFamily: BRAND.font, fontWeight: 900, fontStyle: 'italic', fontSize: 190, letterSpacing: -4, lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap' };
  const gradText: React.CSSProperties = { position: 'absolute', inset: 0, backgroundImage: GRAD, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' };
  return (
    <AbsoluteFill style={{ background: BG, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ position: 'absolute', left: 860, top: 330, width: 900, height: 360, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(150,255,200,0.55), rgba(120,170,255,0.22) 55%, transparent 78%)', filter: 'blur(38px)', opacity: 0.55 * glowLvl }} />
      <div style={{ textAlign: 'center', opacity: enter, transform: `translateY(${(1 - enter) * 36}px)` }}>
        <div style={lineStyle}>
          <span>Text to </span>
          <span style={{ position: 'relative', display: 'inline-block' }}>
            <span>{WORD}</span>
            <span aria-hidden style={{ ...gradText, ...maskStyle(14), filter: 'blur(46px) saturate(1.6)', opacity: 0.55 * glowLvl, transform: 'scale(1.05)' }}>{WORD}</span>
            <span aria-hidden style={{ ...gradText, ...maskStyle(10), filter: 'blur(18px) saturate(1.4) brightness(1.15)', opacity: 0.55 * glowLvl }}>{WORD}</span>
            <span aria-hidden style={{ ...gradText, ...maskStyle(7), filter: 'blur(6px) brightness(1.25)', opacity: 0.62 * Math.min(1, glowLvl + 0.1) }}>{WORD}</span>
            <span aria-hidden style={{ ...gradText, clipPath: `inset(-25% ${100 - pPct}% -25% 0)` }}>{WORD}</span>
            {trailFade > 0.01 && (
              <span aria-hidden style={{ ...gradText, WebkitMaskImage: trailMask, maskImage: trailMask, filter: 'blur(9px) saturate(1.7) brightness(1.7)', opacity: 0.95 * trailFade }}>{WORD}</span>
            )}
            {filling && p < 1 && (
              <span aria-hidden style={{ position: 'absolute', inset: 0, color: '#fff', clipPath: `inset(-25% ${Math.max(0, 100 - pPct)}% -25% ${Math.max(0, pPct - 10)}%)`, filter: 'blur(3px)', opacity: 0.9 * headFade, textShadow: '0 0 22px rgba(255,255,255,0.9), 0 0 55px rgba(160,255,210,0.8)' }}>{WORD}</span>
            )}
            <svg aria-hidden viewBox="0 0 700 240" style={{ position: 'absolute', left: -20, top: -10, width: 640, height: 220, overflow: 'visible', pointerEvents: 'none' }}>
              {active.map((f, i) => {
                const b = BOLTS[f.bolt];
                const decay = 1 - (frame - f.at) / f.life;
                return (
                  <g key={`${f.at}-${i}`} opacity={Math.min(1, 1.1 * decay)}>
                    <path d={b.d} fill="none" stroke="rgba(216,60,190,0.65)" strokeWidth={b.long ? 6 : 4.5} strokeLinejoin="miter" style={{ filter: 'blur(6px)' }} />
                    <path d={b.d} fill="none" stroke="rgba(235,110,215,0.9)" strokeWidth={b.long ? 2.4 : 1.9} strokeLinejoin="miter" style={{ filter: 'blur(1.5px)' }} />
                    <path d={b.d} fill="none" stroke="#ffd8f2" strokeWidth={b.long ? 1.4 : 1.1} strokeLinejoin="miter" />
                  </g>
                );
              })}
            </svg>
          </span>
        </div>
        <div style={{ fontFamily: BRAND.font, fontWeight: 800, fontSize: 54, color: '#fff', opacity: 0.92, marginTop: 10, letterSpacing: 0 }}>Every creative tool, one place.</div>
      </div>
    </AbsoluteFill>
  );
};
