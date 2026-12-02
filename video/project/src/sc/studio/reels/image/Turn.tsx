// page-turn-transitions (transition) ported from demos/transition/page-turn-transitions/{CubeRotate,BarnDoorSplit}.tsx.
// A cube-rotate (kept): perspective 1400, faces rotateY(0 / 90) translateZ(W/2), scene translateZ(-W/2) rotateY(theta), theta 0 -> -90 over f30-68 inOut cubic,
//   old face brightness 1 -> .55, new .55 -> 1, seam gradient sin(p*pi)*.9 (150 px), blur sin(p*pi)*1.5 only mid-turn, B still 72 f.
// B barn-door-split (kept): two 960 px doors with A, right inner translateX(-960) seam-matched, slide 0 -> 980 over f30-50 Easing.in(cubic), B scale 1.06 -> 1 over f30-55 out cubic,
//   crack flashes f18-22 / f25-29 (2 px), torn edge 3 px line + 8 px shadow from f30, B still 75 f.
// Changed: FakeDashboard A/B -> two real step screenshots (previous step = A, this step = B). The cube faces are the full 1728x1080 page (scale 1.0 instead of the demo's 0.82,
// so the held page matches every other chapter); edge line colour ink -> lime. Step pill: previous step label until the turn, this step after it.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Pic, PageStage, IW, IH, OX, clamp, stepPill } from './common';

const Face: React.FC<{ file: string; rot: number; brightness: number; seam: number; seamSide: 'right' | 'left' }> = ({ file, rot, brightness, seam, seamSide }) => (
  <div style={{ position: 'absolute', width: IW, height: IH, overflow: 'hidden', backfaceVisibility: 'hidden', transform: `rotateY(${rot}deg) translateZ(${IW / 2}px)`, filter: `brightness(${brightness})`, background: BRAND.bg }}>
    <Pic file={file} />
    {seam > 0.01 && (
      <div style={{ position: 'absolute', top: 0, [seamSide]: 0, width: 150, height: IH, opacity: seam, background: seamSide === 'right' ? 'linear-gradient(to right, rgba(0,0,0,0), rgba(0,0,0,0.55))' : 'linear-gradient(to left, rgba(0,0,0,0), rgba(0,0,0,0.55))' }} />
    )}
  </div>
);

const pills = (n: number, frame: number) => (
  <>
    {stepPill(n - 1, interpolate(frame, [24, 32], [1, 0], clamp))}
    {stepPill(n, interpolate(frame, [62, 76], [0, 1], clamp), interpolate(frame, [62, 76], [-14, 0], clamp))}
  </>
);

export const Cube: React.FC<{ from: string; to: string; n: number }> = ({ from, to, n }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [30, 68], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const mid = Math.sin(p * Math.PI);
  const blur = mid * 1.5;
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <div style={{ position: 'absolute', inset: 0, filter: blur > 0.02 ? `blur(${blur}px)` : undefined }}>
        <div style={{ position: 'absolute', left: OX, top: 0, width: IW, height: IH, perspective: 1400 }}>
          <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transform: `translateZ(${-IW / 2}px) rotateY(${-90 * p}deg)` }}>
            <Face file={from} rot={0} brightness={1 - 0.45 * p} seam={mid * 0.9} seamSide="right" />
            <Face file={to} rot={90} brightness={0.55 + 0.45 * p} seam={mid * 0.9} seamSide="left" />
          </div>
        </div>
      </div>
      {pills(n, frame)}
    </AbsoluteFill>
  );
};

export const Barn: React.FC<{ from: string; to: string; n: number }> = ({ from, to, n }) => {
  const frame = useCurrentFrame();
  const slide = interpolate(frame, [30, 50], [0, 980], { ...clamp, easing: Easing.in(Easing.cubic) });
  const bScale = interpolate(frame, [30, 55], [1.06, 1.0], { ...clamp, easing: Easing.out(Easing.cubic) });
  const crack = (frame >= 18 && frame < 22) || (frame >= 25 && frame < 29);
  const torn = frame >= 30;
  const edge = (side: 'left' | 'right'): React.CSSProperties => ({
    position: 'absolute', top: 0, [side]: 0, width: 3, height: 1080, background: BRAND.lime,
    boxShadow: side === 'right' ? `-8px 0 14px rgba(0,0,0,0.5), 0 0 16px ${BRAND.lime}99` : `8px 0 14px rgba(0,0,0,0.5), 0 0 16px ${BRAND.lime}99`,
  });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${bScale})`, transformOrigin: '50% 50%' }}><PageStage file={to} /></div>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 960, height: 1080, overflow: 'hidden', transform: `translateX(${-slide}px)` }}>
        <PageStage file={from} />
        {torn && <div style={edge('right')} />}
      </div>
      <div style={{ position: 'absolute', left: 960, top: 0, width: 960, height: 1080, overflow: 'hidden', transform: `translateX(${slide}px)` }}>
        <div style={{ position: 'absolute', left: -960, top: 0, width: 1920, height: 1080 }}><PageStage file={from} /></div>
        {torn && <div style={edge('left')} />}
      </div>
      {crack && <div style={{ position: 'absolute', left: 959, top: 0, width: 2, height: 1080, background: BRAND.lime }} />}
      {pills(n, frame)}
    </AbsoluteFill>
  );
};
