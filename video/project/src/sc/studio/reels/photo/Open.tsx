// pill-slot-cycle (open). Kept from the demo: BEAT 21f, INTRO 12f, swap window 8f, in +120px blur 14->4->0 out-cubic, out -130px blur 0->10 in-cubic,
// stem anchored left (absolute, never centred), invisible sizer pill, finale 7f exit + 14f Easing.back(1.4) landing, same size/weight for stem and finale.
// Changed: surface (dark + lime pill), pills are the step labels 2-5 (step number badge instead of icon), finale is "smartvid.app", real overview screenshot dimmed behind.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, NAME, STEPS, TopPill, stepLabel } from './common';

const BEAT = 21, INTRO = 12, SWAP = 8;
const PILLS = [2, 3, 4, 5].map((n) => ({ n, label: stepLabel(n) }));
const CYC = PILLS.length;
const FS = 96;

const Pill: React.FC<{ n: number; label: string; style?: React.CSSProperties }> = ({ n, label, style }) => (
  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 18, padding: '12px 38px 12px 14px', borderRadius: 999, background: 'rgba(5,7,11,0.9)', border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 34px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 56, color: '#fff', whiteSpace: 'nowrap', ...style }}>
    <span style={{ display: 'grid', placeItems: 'center', width: 66, height: 66, borderRadius: 999, background: BRAND.lime, color: BRAND.bg, fontSize: 38 }}>{n}</span>{label}
  </div>
);

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const stemT = interpolate(f, [0, INTRO], [0, 1], { ...{ extrapolateRight: 'clamp' as const }, easing: Easing.out(Easing.cubic) });
  const end = INTRO + CYC * BEAT;
  const rel = f - INTRO;
  const idx = Math.min(Math.floor(rel / BEAT), CYC - 1);
  const bf = rel - idx * BEAT;
  const fin = f >= end;
  const finT = interpolate(f, [end, end + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.4)) });
  let slot: React.ReactNode = null;
  if (!fin && rel >= 0) {
    const inc = PILLS[idx], out = idx > 0 ? PILLS[idx - 1] : null;
    const inT = interpolate(bf, [0, SWAP], [0, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
    const outT = interpolate(bf, [0, SWAP - 1], [0, 1], { extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });
    slot = (
      <div style={{ position: 'relative', display: 'inline-block' }}>
        <Pill n={inc.n} label={inc.label} style={{ visibility: 'hidden' }} />
        {out && outT < 1 && (
          <div style={{ position: 'absolute', left: 0, top: 0, transform: `translateY(${-130 * outT}px)`, opacity: 1 - outT, filter: `blur(${outT * 10}px)` }}><Pill n={out.n} label={out.label} /></div>
        )}
        <div style={{ position: 'absolute', left: 0, top: 0, transform: `translateY(${(1 - inT) * 120}px)`, opacity: idx === 0 ? inT : Math.min(1, inT * 1.6), filter: `blur(${interpolate(inT, [0, 0.7, 1], [14, 4, 0])}px)` }}><Pill n={inc.n} label={inc.label} /></div>
      </div>
    );
  } else if (fin) {
    const lo = interpolate(f, [end, end + 7], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });
    const last = PILLS[CYC - 1];
    slot = (
      <div style={{ position: 'relative', display: 'inline-block' }}>
        <span style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: FS, color: BRAND.lime, letterSpacing: -1, display: 'inline-block', opacity: finT, transform: `translateY(${(1 - finT) * 90}px)`, filter: `blur(${(1 - finT) * 8}px)`, whiteSpace: 'nowrap' }}>smartvid.app</span>
        {lo < 1 && <div style={{ position: 'absolute', left: 0, top: -6, transform: `translateY(${-130 * lo}px)`, opacity: 1 - lo, filter: `blur(${lo * 10}px)` }}><Pill n={last.n} label={last.label} /></div>}
      </div>
    );
  }
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <Backdrop file={STEPS[0].file} op={0.32} />
      <TopPill n={1} label={stepLabel(1)} op={stemT} />
      <div style={{ position: 'absolute', left: 170, top: 540, transform: `translateY(calc(-50% + ${(1 - stemT) * 50}px))`, display: 'flex', alignItems: 'center', gap: 40, opacity: stemT }}>
        <span style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: FS, color: '#fff', letterSpacing: -1, whiteSpace: 'nowrap' }}>{NAME}</span>
        {slot}
      </div>
    </AbsoluteFill>
  );
};
