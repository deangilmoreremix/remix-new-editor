import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, CL, LIME, SANS, Win } from './kit';

// line-carry-transition: one 6px polyline (progress bar 560 + run-out + right angle + 560x330 frame, total 3980) is evolved by dashoffset.
// World 3840 wide, camera translateX 34-94 f (1920 px, inOut cubic); DRAWN = 1100 + cam while moving (pen tip locked ~x1500, line speed == camera speed);
// 94-112 the line turns and closes the frame; pen dot unmounts at 118; content fades 112-124; true stillness f124+.
const PATH = 'M 400 705 L 2600 705 L 2600 375 L 3160 375 L 3160 705 L 2600 705';
const SEGS: [number, number, number, number, number][] = [[400, 705, 2600, 705, 2200], [2600, 705, 2600, 375, 330], [2600, 375, 3160, 375, 560], [3160, 375, 3160, 705, 330], [3160, 705, 2600, 705, 560]];
const TOTAL = 3980;
const tipAt = (drawn: number): [number, number] => {
  let d = Math.max(0, Math.min(drawn, TOTAL));
  for (const [x1, y1, x2, y2, len] of SEGS) { if (d <= len) { const t = d / len; return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]; } d -= len; }
  return [2600, 705];
};

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const cam = interpolate(f, [34, 94], [0, 1920], { ...CL, easing: Easing.inOut(Easing.cubic) });
  let drawn: number;
  if (f < 24) drawn = interpolate(f, [0, 24], [0, 560], { ...CL, easing: Easing.out(Easing.cubic) });
  else if (f < 34) drawn = interpolate(f, [24, 34], [560, 1100], CL);
  else if (f < 94) drawn = 1100 + cam;
  else drawn = interpolate(f, [94, 112], [3020, TOTAL], { ...CL, easing: Easing.out(Easing.cubic) });
  const content = interpolate(f, [112, 124], [0, 1], CL);
  const tipOp = interpolate(f, [112, 118], [1, 0], CL);
  const [tx, ty] = tipAt(drawn);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', fontFamily: SANS }}>
      <div style={{ position: 'absolute', width: 3840, height: 1080, transform: `translateX(${-cam}px)` }}>
        <div style={{ position: 'absolute', left: 1920, top: 0, width: 1920, height: 1080, background: '#0a0f16' }} />
        <div style={{ position: 'absolute', left: 400, top: 235, fontSize: 64, fontWeight: 900, color: '#fff', letterSpacing: '-0.03em' }}>Zack D Studio</div>
        <div style={{ position: 'absolute', left: 400, top: 350, width: 560, height: 330, borderRadius: 18, overflow: 'hidden', boxShadow: '0 0 0 2px rgba(255,255,255,0.16)' }}>
          <Win file="pipeline-button" x={80} y={280} s={1.5} w={560} h={330} />
        </div>
        <div style={{ position: 'absolute', left: 400, top: 702, width: 560, height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.18)' }} />
        <svg width={3840} height={1080} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <path d={PATH} fill="none" stroke={LIME} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={TOTAL} strokeDashoffset={TOTAL - drawn} style={{ filter: `drop-shadow(0 0 8px ${LIME}88)` }} />
          {f < 118 && <circle cx={tx} cy={ty} r={11} fill={LIME} opacity={tipOp} />}
        </svg>
        <div style={{ position: 'absolute', left: 2600, top: 375, width: 560, height: 330, boxSizing: 'border-box', padding: 30, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20, opacity: content, textAlign: 'center' }}>
          <div style={{ fontSize: 62, fontWeight: 900, color: LIME, letterSpacing: '-0.02em' }}>smartvid.app</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: '#fff' }}>Every creative tool, one place.</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
