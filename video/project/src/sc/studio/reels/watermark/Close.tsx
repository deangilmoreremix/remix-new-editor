// (same port as the imagetoimage close, unchanged parameters) grain-dissolve (outro) ported from demos/outro/grain-dissolve/GrainDissolve.tsx (viewBox 640x360 -> 1920x1080 = x3).
// Kept (all tuned): burst seg 0.13-0.28 outCubic, cond 0.60-0.71 inOutCubic, lock 0.68-0.90 outCubic, settle 0.88-1 outCubic, glow = burst*0.3 + cond*0.7 - settle*0.45,
// feTurbulence fractalNoise baseFrequency 0.9+burst*0.4 numOctaves 2 seed floor(t*46), displacement scale burst*52*(1-lock), blur burst*1.1*(1-lock), both texts through the
// same filter + drop-shadow, hatch selection box + pixel handles fade in with burst and out at 0.55-0.64, HUD corners and side dashes constant. 60f timeline, then true still.
// Changed: sentence = "Every creative tool, one place." (font 33 -> 26) and short mark = "smartvid.app" (54 -> 50); selection box widened to fit the sentence;
// the 60f timeline starts at f22 and the final frame is held (still >= 40f).
import React, { useId } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, seg } from '../../../Motion';

const BX = 44, BY = 148, BW = 552, BH = 62;
const HATCH: number[] = [];
for (let x = BX - BH; x < BX + BW; x += 34) HATCH.push(x);
const Handle: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <g transform={`translate(${x - 5},${y - 5})`} fill="#cfd2d8"><rect width={5} height={5} /><rect x={5} y={5} width={5} height={5} /></g>
);
const Corner: React.FC<{ x: number; y: number; sx: number; sy: number }> = ({ x, y, sx, sy }) => (
  <>
    <path d={`M${x + 14 * sx} ${y}H${x}V${y + 14 * sy}`} fill="none" stroke="#3a3a40" strokeWidth={1.5} />
    <circle cx={x + 34 * sx} cy={y + 28 * sy} r={1.6} fill="#8b8d94" />
  </>
);

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, Math.max(0, (f - 22) / 60));
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const fid = `gd-${uid}`, cid = `gd-${uid}-clip`;
  const burst = seg(t, 0.13, 0.28, E.outCubic);
  const cond = seg(t, 0.60, 0.71, E.inOutCubic);
  const lock = seg(t, 0.68, 0.90, E.outCubic);
  const settle = seg(t, 0.88, 1, E.outCubic);
  const glow = burst * 0.3 + cond * 0.7 - settle * 0.45;
  return (
    <AbsoluteFill style={{ background: '#0a0a0c' }}>
      <svg viewBox="0 0 640 360" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', background: '#0a0a0c' }}>
        <defs>
          <filter id={fid} x="-40%" y="-150%" width="180%" height="400%">
            <feTurbulence type="fractalNoise" baseFrequency={0.9 + burst * 0.4} numOctaves={2} seed={Math.floor(t * 46)} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={burst * 52 * (1 - lock)} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feGaussianBlur in="d" stdDeviation={burst * 1.1 * (1 - lock)} />
          </filter>
        </defs>
        <g>
          <Corner x={88} y={96} sx={1} sy={1} /><Corner x={552} y={96} sx={-1} sy={1} /><Corner x={88} y={264} sx={1} sy={-1} /><Corner x={552} y={264} sx={-1} sy={-1} />
          <line x1={20} y1={180} x2={38} y2={180} stroke="#4a4a50" strokeWidth={1.5} strokeDasharray="4 3" />
          <line x1={602} y1={180} x2={620} y2={180} stroke="#4a4a50" strokeWidth={1.5} strokeDasharray="4 3" />
        </g>
        <g opacity={burst * (1 - seg(t, 0.55, 0.64))}>
          <clipPath id={cid}><rect x={BX} y={BY} width={BW} height={BH} /></clipPath>
          <g clipPath={`url(#${cid})`}>{HATCH.map((x) => <line key={x} x1={x} y1={BY + BH} x2={x + BH} y2={BY} stroke="#2c2c31" strokeWidth={1} />)}</g>
          <rect x={BX} y={BY} width={BW} height={BH} fill="none" stroke="#55565c" strokeWidth={1} />
          <Handle x={BX} y={BY} /><Handle x={BX + BW} y={BY} /><Handle x={BX} y={BY + BH} /><Handle x={BX + BW} y={BY + BH} />
        </g>
        <g style={{ filter: `url(#${fid}) drop-shadow(0 0 ${4 + glow * 20}px rgba(255,255,255,${Math.max(0, glow) * 0.9}))` }}>
          <text x={320} y={190} textAnchor="middle" opacity={1 - cond} style={{ fill: '#eceef2', font: "600 26px Inter,'Helvetica Neue',system-ui,sans-serif", letterSpacing: '2px' }}>Every creative tool, one place.</text>
          <text x={320} y={198} textAnchor="middle" opacity={cond} style={{ fill: '#fff', font: "800 50px Inter,'Helvetica Neue',system-ui,sans-serif", letterSpacing: '3px' }}>smartvid.app</text>
        </g>
      </svg>
    </AbsoluteFill>
  );
};
