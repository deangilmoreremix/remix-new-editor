// segmented-thumb-hero (interaction, result chapter) ported from demos/interaction/segmented-thumb-hero/SegmentedThumbHero.tsx.
// Kept (all tuned): float-in spring(damping 14, stiffness 120, mass .9) from 200 px low with the shadow shrinking 24 -> 12; cursor 24 f Easing.out(cubic) from off-screen starting at f20;
// press at f48 (scale 1 -> .86 over 3 f, back by 7 f) with a 12 f 4 px ripple ring locked to the click point; thumb slide EXACTLY 8 f (52 -> 60) Easing.out(cubic); at f60 the new icon pops
// (spring damping 10, stiffness 220, mass .6) while the old icon collapses in 6 f (Easing.in cubic) with its width going to zero so the label reflows; new state rests >= 30 f.
// Changed: no result clips exist for this studio, so the result chapter is the final step screenshot (Export video) dimmed behind the hero. The control is a capsule whose two labels are REAL
// crops of the studio's own Properties | Film theme tabs (grey when inactive, bright when under the thumb); the thumb is a lime-ringed pill; icons are plain lime shapes (a ring that
// collapses, a check that pops). Capsule is 600x130 (not 1080x220) because real crops are only sharp up to ~1.7x. After the hold the capsule leaves and the screenshot opens up.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, GuideImgFull, TopPill, clamp, rc, STEPS, stepFile } from './common';

const ArrowCursor: React.FC<{ x: number; y: number; press: number }> = ({ x, y, press }) => (
  <svg width={130} height={150} viewBox="0 0 26 30" style={{ position: 'absolute', left: x, top: y, transform: `scale(${1 - press * 0.14})`, transformOrigin: '15% 10%', filter: 'drop-shadow(0 8px 16px rgba(0,0,0,0.5))', zIndex: 20 }}>
    <path d="M4 2 L4 24 L9.5 18.5 L13 27 L16.8 25.4 L13.3 17 L21 17 Z" fill="#fff" stroke="#05070b" strokeWidth={1.8} strokeLinejoin="round" />
  </svg>
);
const RingIcon: React.FC<{ s: number }> = ({ s }) => (<svg width={s} height={s} viewBox="0 0 40 40"><circle cx={20} cy={20} r={13} fill="none" stroke={BRAND.lime} strokeWidth={4} /><circle cx={20} cy={20} r={4.5} fill={BRAND.lime} /></svg>);
const CheckIcon: React.FC<{ s: number }> = ({ s }) => (<svg width={s} height={s} viewBox="0 0 40 40"><circle cx={20} cy={20} r={15} fill={BRAND.lime} /><path d="M12.5 20.5 L18 26 L28 14.5" stroke="#05070b" strokeWidth={4.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>);

const K = 1.7;
const PROP = rc(1276, 229, 1356, 253), FILM = rc(1378, 229, 1462, 253);

export const Thumb: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const file = stepFile(STEPS.length);
  const CW = 600, CH = 130, PAD = 10, SEGW = (CW - PAD * 2) / 2;
  const floatT = spring({ frame, fps, config: { damping: 14, stiffness: 120, mass: 0.9 } });
  const ctrlY = interpolate(floatT, [0, 1], [200, 0]);
  const curT = interpolate(frame, [20, 44], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const tipX = 960 - CW / 2 + PAD + SEGW + SEGW / 2 + 95, tipY = 574;
  const curX = interpolate(curT, [0, 1], [1820, tipX - 20]);
  const curY = interpolate(curT, [0, 1], [1100, tipY - 10]) + ctrlY * 0;
  const press = interpolate(frame, [48, 51, 55], [0, 1, 0], clamp);
  const thumbT = interpolate(frame, [52, 60], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const iconIn = spring({ frame: frame - 60, fps, config: { damping: 10, stiffness: 220, mass: 0.6 } });
  const newScale = frame >= 60 ? iconIn : 0;
  const oldScale = interpolate(frame, [52, 58], [1, 0], { ...clamp, easing: Easing.in(Easing.cubic) });
  const ripple = interpolate(frame, [48, 60], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
  const exit = interpolate(frame, [104, 126], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const reveal = interpolate(frame, [104, 138], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const capOp = (1 - exit) * Math.min(1, floatT * 1.5);
  const seg = (active: boolean): React.CSSProperties => ({ width: SEGW, height: CH - PAD * 2, position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16 });
  const activeLeft = thumbT < 0.5;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 96, top: 0, width: 1728, height: 1080, filter: `brightness(${0.28 + 0.72 * reveal}) blur(${(1 - reveal) * 3}px)` }}>
        <GuideImgFull file={file} />
      </div>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 50% 40% at 50% 50%, ${BRAND.lime}22, transparent 70%)`, opacity: 1 - reveal }} />
      <div style={{ position: 'absolute', left: 960 - CW / 2, top: 540 - CH / 2, width: CW, height: CH, borderRadius: CH / 2, background: '#0a0b0e', border: '3px solid rgba(255,255,255,0.16)', boxShadow: `0 ${24 - floatT * 12}px ${70 - floatT * 20}px rgba(0,0,0,0.7), 0 0 60px ${BRAND.lime}22`, transform: `translateY(${ctrlY + exit * 40}px) scale(${1 - exit * 0.08})`, opacity: capOp, boxSizing: 'border-box', padding: PAD, display: 'flex', alignItems: 'center' }}>
        <div style={{ position: 'absolute', left: PAD + thumbT * SEGW, top: PAD, width: SEGW, height: CH - PAD * 2, borderRadius: (CH - PAD * 2) / 2, background: '#14170a', border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 26px ${BRAND.lime}77, 0 6px 20px rgba(0,0,0,0.5)`, boxSizing: 'border-box', zIndex: 1 }} />
        {ripple > 0 && ripple < 1 && (
          <div style={{ position: 'absolute', left: PAD + SEGW + SEGW / 2 - 130 * ripple - PAD - 3, top: CH / 2 - 130 * ripple - 3, width: 260 * ripple, height: 260 * ripple, borderRadius: '50%', border: `4px solid ${BRAND.lime}`, opacity: 1 - ripple, zIndex: 3 }} />
        )}
        <div style={seg(activeLeft)}>
          <span style={{ display: 'inline-flex', transform: `scale(${oldScale})`, width: oldScale < 0.05 ? 0 : 40, overflow: 'visible' }}><RingIcon s={40} /></span>
          <div style={{ filter: activeLeft ? 'none' : 'grayscale(1) brightness(0.75)' }}><Crop file={file} R={PROP} k={K} /></div>
        </div>
        <div style={seg(!activeLeft)}>
          <span style={{ display: 'inline-flex', transform: `scale(${newScale})`, width: newScale < 0.05 ? 0 : 40, overflow: 'visible' }}><CheckIcon s={40} /></span>
          <div style={{ filter: activeLeft ? 'none' : 'brightness(1.9)' }}><Crop file={file} R={FILM} k={K} /></div>
        </div>
      </div>
      <div style={{ opacity: 1 - exit }}><ArrowCursor x={curX} y={curY} press={press} /></div>
      <TopPill n={STEPS.length + 1} label="Result" op={interpolate(frame, [4, 16], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
