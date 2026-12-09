import React from 'react';
import { AbsoluteFill, Easing, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip, StepPill } from '../../StudioFilm';
import { BG, CL, LIME, S, PX, Win } from './common';

// segmented-thumb-hero (interaction), ported from demos/interaction/segmented-thumb-hero/SegmentedThumbHero.tsx.
// Kept (all tuned): capsule 1080x220 with 16 px thumb inset, float-in spring(damping 14, stiffness 120, mass .9) from 200 px low with the shadow shrinking 24 -> 12;
// 130 px outlined arrow cursor, 24 f Easing.out(cubic) from off-screen; press scale 1 -> .86 -> 1 (3 f down, 4 f back) with a 4 px ripple ring over 12 f (locked to the click point,
// above the thumb); thumb slide EXACTLY 8 f Easing.out(cubic); on arrival the new icon pops (spring damping 10, stiffness 220, mass .6) while the old icon collapses in 6 f
// (Easing.in cubic) with its width going to 0 so the label reflows; new state rests >= 30 f (here 112 f).
// Changed: the timeline is shifted to f88 cursor-in / f112 click / f116-124 slide / f124 pop so clip 1 plays for 124 f (4.1 s) before the switch and clip 2 for the remaining 112 f;
// the two segments are "Result" with a step-number badge; the thumb is lime; icons are dark shapes (ring -> play); the two real result clips are on the right (9:16) and the
// switch cuts the clip at the thumb arrival; the final step screenshot sits dimmed behind. Palette: #05070b / lime.
const CLICK = 112, SLIDE = 116, ARRIVE = 124, CURSOR_IN = 88;
const ArrowCursor: React.FC<{ x: number; y: number; press: number }> = ({ x, y, press }) => (
  <svg width={130} height={150} viewBox="0 0 26 30" style={{ position: 'absolute', left: x, top: y, transform: `scale(${1 - press * 0.14})`, transformOrigin: '15% 10%', filter: 'drop-shadow(0 8px 16px rgba(0,0,0,0.45))', zIndex: 90 }}>
    <path d="M4 2 L4 24 L9.5 18.5 L13 27 L16.8 25.4 L13.3 17 L21 17 Z" fill="#fff" stroke={BG} strokeWidth={1.8} strokeLinejoin="round" />
  </svg>
);
const Ring: React.FC<{ s: number }> = ({ s }) => <svg width={s} height={s} viewBox="0 0 40 40"><circle cx={20} cy={20} r={13} fill="none" stroke={BG} strokeWidth={4} /><circle cx={20} cy={20} r={4} fill={BG} /></svg>;
const Play: React.FC<{ s: number }> = ({ s }) => <svg width={s} height={s} viewBox="0 0 40 40"><circle cx={20} cy={20} r={16} fill={BG} /><path d="M16 12.5 L29 20 L16 27.5 Z" fill={LIME} /></svg>;

export const ResultThumb: React.FC<{ a: string; b: string }> = ({ a, b }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const CW = 1080, CH = 220, PAD = 16, SEGW = (CW - PAD * 2) / 2;
  const capL = 100, capT = 430;
  const floatT = spring({ frame: f, fps, config: { damping: 14, stiffness: 120, mass: 0.9 } });
  const ctrlY = interpolate(floatT, [0, 1], [200, 0]);
  const curT = interpolate(f, [CURSOR_IN, CURSOR_IN + 24], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const tipX = capL + PAD + SEGW + SEGW / 2 + 40, tipY = capT + CH / 2 + 10;
  const curX = interpolate(curT, [0, 1], [1780, tipX - 20]), curY = interpolate(curT, [0, 1], [1040, tipY - 10]);
  const press = interpolate(f, [CLICK, CLICK + 3, CLICK + 7], [0, 1, 0], CL);
  const thumbT = interpolate(f, [SLIDE, ARRIVE], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const iconIn = spring({ frame: f - ARRIVE, fps, config: { damping: 10, stiffness: 220, mass: 0.6 } });
  const newScale = f >= ARRIVE ? iconIn : 0;
  const oldScale = interpolate(f, [SLIDE, SLIDE + 6], [1, 0], { ...CL, easing: Easing.in(Easing.cubic) });
  const ripple = interpolate(f, [CLICK, CLICK + 12], [0, 1], { ...CL, easing: Easing.out(Easing.quad) });
  const curOut = interpolate(f, [150, 168], [1, 0], CL);
  const seg1 = thumbT < 0.5;
  const label = (active: boolean): React.CSSProperties => ({ fontFamily: BRAND.font, fontWeight: 900, fontSize: 70, color: active ? BG : '#8a93a0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20, width: SEGW, height: CH - PAD * 2, position: 'relative', zIndex: 2 });
  const badge = (n: number, active: boolean): React.ReactNode => <span style={{ display: 'grid', placeItems: 'center', width: 62, height: 62, borderRadius: 31, background: active ? BG : 'rgba(255,255,255,0.14)', color: active ? LIME : '#cbd2dc', fontSize: 40 }}>{n}</span>;
  const clipH = 900, clipW = 506;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: PX, top: 0, opacity: 0.2 }}><Win file="publish-deliver" x={0} y={0} w={1440} h={900} k={S} /></div>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(60% 70% at 40% 50%, rgba(5,7,11,0.2), rgba(5,7,11,0.85))' }} />
      <div style={{ position: 'absolute', left: 1250, top: 90, width: clipW, height: clipH, borderRadius: 24, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}, 0 0 60px ${LIME}55`, opacity: interpolate(f, [0, 12], [0, 1], CL), transform: `translateY(${interpolate(f, [0, 16], [40, 0], { ...CL, easing: Easing.out(Easing.cubic) })}px)` }}>
        <Sequence from={0} durationInFrames={ARRIVE}><ResultClip name={a} style={{ width: clipW, height: clipH }} /></Sequence>
        <Sequence from={ARRIVE}><ResultClip name={b} style={{ width: clipW, height: clipH }} /></Sequence>
      </div>
      <div style={{ position: 'absolute', left: 250, top: 6, opacity: interpolate(f, [4, 14], [0, 1], CL), zIndex: 80 }}><StepPill n={9} label="Result" /></div>
      <div style={{ position: 'absolute', left: capL, top: capT, width: CW, height: CH, borderRadius: CH / 2, background: '#0e1218', border: '3px solid rgba(217,255,0,0.5)', boxShadow: `0 ${24 - floatT * 12}px ${70 - floatT * 20}px rgba(0,0,0,0.6)`, transform: `translateY(${ctrlY}px)`, opacity: Math.min(1, floatT * 1.5), display: 'flex', alignItems: 'center', padding: PAD, boxSizing: 'border-box' }}>
        <div style={{ position: 'absolute', left: PAD + thumbT * SEGW, top: PAD, width: SEGW, height: CH - PAD * 2 - 6, borderRadius: (CH - PAD * 2) / 2, background: LIME, boxShadow: `0 0 36px ${LIME}77`, zIndex: 1 }} />
        {ripple > 0 && ripple < 1 && <div style={{ position: 'absolute', left: tipX - capL - 130 * ripple, top: tipY - capT - 130 * ripple, width: 260 * ripple, height: 260 * ripple, borderRadius: '50%', border: `4px solid ${LIME}`, opacity: 1 - ripple, zIndex: 3 }} />}
        <div style={label(seg1)}>
          <span style={{ display: 'inline-flex', transform: `scale(${oldScale})`, width: oldScale < 0.05 ? 0 : 74 }}><Ring s={74} /></span>
          {badge(1, seg1)}Result
        </div>
        <div style={label(!seg1)}>
          <span style={{ display: 'inline-flex', transform: `scale(${newScale})`, width: newScale < 0.05 ? 0 : 74 }}><Play s={74} /></span>
          {badge(2, !seg1)}Result
        </div>
      </div>
      <div style={{ opacity: curOut }}><ArrowCursor x={curX} y={curY} press={press} /></div>
    </AbsoluteFill>
  );
};
export const thumbSfx = () => [{ at: 6, src: 'swoosh-quick', vol: 0.25 }, { at: CLICK, src: 'click-camera', vol: 0.35 }, { at: ARRIVE, src: 'sparkle-touch', vol: 0.3 }];
