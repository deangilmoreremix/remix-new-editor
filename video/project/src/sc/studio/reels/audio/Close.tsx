import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { BG, CL, LIME, STUDIO_NAME, ScreenCrop } from './common';

// line-carry-transition (demo kept, timeline compressed to 148f: bar 0-20 -> extend 20-28 -> pan 28-84 (inOut cubic, 1920px) with the line
// drawn = 1100 + cam (pen locked ~x1500 on screen) -> corners close the frame 84-102 -> content 102-114 -> dead still 114-148 (34f).
// One polyline, dash-offset evolve; right-angle hard corners, 6px round line, pen dot r=11 dissolves 102-108 and is unmounted at 108.
// Scene A = the real Download Audio bar (lime) from the waveform screenshot; the line leaves from the bar and draws the frame of scene B.
const X0 = 400, Y0 = 705, XL = 2540, XR = 3300, FH = 300;
const PATH = `M ${X0} ${Y0} L ${XL} ${Y0} L ${XL} ${Y0 - FH} L ${XR} ${Y0 - FH} L ${XR} ${Y0} L ${XL} ${Y0}`;
const SEGS: Array<[number, number, number, number, number]> = [[X0, Y0, XL, Y0, XL - X0], [XL, Y0, XL, Y0 - FH, FH], [XL, Y0 - FH, XR, Y0 - FH, XR - XL], [XR, Y0 - FH, XR, Y0, FH], [XR, Y0, XL, Y0, XR - XL]];
const TOTAL = SEGS.reduce((a, s) => a + s[4], 0);
const tipAt = (drawn: number): [number, number] => { let d = Math.max(0, Math.min(drawn, TOTAL)); for (const [x1, y1, x2, y2, len] of SEGS) { if (d <= len) { const t = d / len; return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]; } d -= len; } return [XL, Y0]; };
export const CLOSE_STILL = 114;
export const CloseLine: React.FC = () => {
  const f = useCurrentFrame();
  const cam = interpolate(f, [28, 84], [0, 1920], { ...CL, easing: Easing.inOut(Easing.cubic) });
  let drawn: number;
  const barLen = 1068;
  if (f < 20) drawn = interpolate(f, [0, 20], [0, barLen], { ...CL, easing: Easing.out(Easing.cubic) });
  else if (f < 28) drawn = interpolate(f, [20, 28], [barLen, 1100], CL);
  else if (f < 84) drawn = 1100 + cam;
  else drawn = interpolate(f, [84, 102], [3020, TOTAL], { ...CL, easing: Easing.out(Easing.cubic) });
  const content = interpolate(f, [102, 114], [0, 1], CL);
  const tipOp = interpolate(f, [102, 108], [1, 0], CL);
  const [tx, ty] = tipAt(drawn);
  const aIn = interpolate(f, [0, 6], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: 3840, height: 1080, transform: `translateX(${-cam}px)` }}>
        <div style={{ position: 'absolute', left: 1920, top: 0, width: 1920, height: 1080, background: '#080b11' }} />
        <ScreenCrop file="waveform-player-and-audio-editor" x={100} y={340} w={1300} h={270} scale={0.85} left={379} top={516} style={{ borderRadius: 14, opacity: aIn }} />
        <svg width={3840} height={1080} style={{ position: 'absolute', inset: 0 }}>
          <path d={PATH} fill="none" stroke={LIME} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={TOTAL} strokeDashoffset={TOTAL - drawn} style={{ filter: `drop-shadow(0 0 8px ${LIME}88)` }} />
          {f < 108 && <circle cx={tx} cy={ty} r={11} fill={LIME} opacity={tipOp} />}
        </svg>
        <div style={{ position: 'absolute', left: XL, top: Y0 - FH, width: XR - XL, height: FH, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, opacity: content, fontFamily: BRAND.font, fontWeight: 900 }}>
          <div style={{ fontSize: 84, color: '#fff', letterSpacing: '0.02em' }}>{STUDIO_NAME}</div>
          <div style={{ fontSize: 34, color: LIME }}>smartvid.app</div>
          <div style={{ fontSize: 24, color: 'rgba(255,255,255,0.78)' }}>Every creative tool, one place.</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
export const closeSfx = () => [{ at: 0, src: 'swoosh-quick', vol: 0.25 }, { at: 28, src: 'sweep-short', vol: 0.25 }, { at: 102, src: 'hit-weak', vol: 0.3 }];
