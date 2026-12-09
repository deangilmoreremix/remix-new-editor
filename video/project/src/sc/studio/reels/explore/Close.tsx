// CLOSE: grain-dissolve (outro). Kept from GrainDissolve.tsx: feTurbulence fractalNoise baseFrequency .9->1.3 + feDisplacementMap scale 0->52 + blur 0->1.1
// on one `burst` (t .13-.28 outCubic), seed = floor(t*46) per frame, crossfade line -> short mark at t .60-.71 inside the boil, `lock` .68-.90 pulls displacement
// and blur back to 0, glow = burst*.3+cond*.7-settle*.45, hatch selection box fades in with burst and is gone by .55-.64 (before the condense), HUD corners
// and side dashes constant. Demo timeline = 60 f; the remaining 58 f of the chapter are the still hold of the finished mark (>= 30 f).
// Changed: line "Every creative tool, one place." -> mark "smartvid.app" (project strings), white glow/mark -> lime, 27 px line so the sentence fits the box.
import React, { useId } from 'react';
import { useCurrentFrame } from 'remotion';
import { E, DesignStage, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';

export const closeSfx = (): StudioSfx[] => [{ at: 8, src: 'sweep-fast', vol: 0.22 }, { at: 36, src: 'riser-cine', vol: 0.25 }, { at: 43, src: 'impact-cine-big', vol: 0.35 }];

const BX = 80, BY = 148, BW = 480, BH = 62;
const HATCH: number[] = []; for (let x = BX - BH; x < BX + BW; x += 34) HATCH.push(x);
const Handle: React.FC<{ x: number; y: number }> = ({ x, y }) => <g transform={`translate(${x - 5},${y - 5})`} fill="#cfd2d8"><rect width={5} height={5} /><rect x={5} y={5} width={5} height={5} /></g>;
const Corner: React.FC<{ x: number; y: number; sx: number; sy: number }> = ({ x, y, sx, sy }) => <><path d={`M${x + 14 * sx} ${y}H${x}V${y + 14 * sy}`} fill="none" stroke="#3a3a40" strokeWidth={1.5} /><circle cx={x + 34 * sx} cy={y + 28 * sy} r={1.6} fill="#8b8d94" /></>;

export const Close: React.FC = () => {
  const t = Math.min(1, useCurrentFrame() / 60);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const fid = `gd-${uid}`, cid = `gd-${uid}-c`;
  const burst = seg(t, 0.13, 0.28, E.outCubic), cond = seg(t, 0.6, 0.71, E.inOutCubic), lock = seg(t, 0.68, 0.9, E.outCubic), settle = seg(t, 0.88, 1, E.outCubic);
  const glow = burst * 0.3 + cond * 0.7 - settle * 0.45;
  return (
    <DesignStage bg="#05070b">
      <svg viewBox="0 0 640 360" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', background: '#05070b' }}>
        <defs>
          <filter id={fid} x="-40%" y="-150%" width="180%" height="400%">
            <feTurbulence type="fractalNoise" baseFrequency={0.9 + burst * 0.4} numOctaves={2} seed={Math.floor(t * 46)} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={burst * 52 * (1 - lock)} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feGaussianBlur in="d" stdDeviation={burst * 1.1 * (1 - lock)} />
          </filter>
        </defs>
        <g>
          <Corner x={88} y={96} sx={1} sy={1} /><Corner x={552} y={96} sx={-1} sy={1} /><Corner x={88} y={264} sx={1} sy={-1} /><Corner x={552} y={264} sx={-1} sy={-1} />
          <line x1={32} y1={180} x2={56} y2={180} stroke="#4a4a50" strokeWidth={1.5} strokeDasharray="4 3" /><line x1={584} y1={180} x2={608} y2={180} stroke="#4a4a50" strokeWidth={1.5} strokeDasharray="4 3" />
        </g>
        <g opacity={burst * (1 - seg(t, 0.55, 0.64))}>
          <clipPath id={cid}><rect x={BX} y={BY} width={BW} height={BH} /></clipPath>
          <g clipPath={`url(#${cid})`}>{HATCH.map((x) => <line key={x} x1={x} y1={BY + BH} x2={x + BH} y2={BY} stroke="#2c2c31" strokeWidth={1} />)}</g>
          <rect x={BX} y={BY} width={BW} height={BH} fill="none" stroke="#55565c" strokeWidth={1} />
          <Handle x={BX} y={BY} /><Handle x={BX + BW} y={BY} /><Handle x={BX} y={BY + BH} /><Handle x={BX + BW} y={BY + BH} />
        </g>
        <g style={{ filter: `url(#${fid}) drop-shadow(0 0 ${4 + glow * 20}px ${BRAND.lime}${Math.round(Math.max(0, glow) * 0.9 * 255).toString(16).padStart(2, '0')})` }}>
          <text x={320} y={190} textAnchor="middle" opacity={1 - cond} style={{ fill: '#eceef2', font: `800 27px ${BRAND.font}`, letterSpacing: '1px' }}>Every creative tool, one place.</text>
          <text x={320} y={198} textAnchor="middle" opacity={cond} style={{ fill: BRAND.lime, font: `900 54px ${BRAND.font}`, letterSpacing: '1px' }}>smartvid.app</text>
        </g>
      </svg>
    </DesignStage>
  );
};
