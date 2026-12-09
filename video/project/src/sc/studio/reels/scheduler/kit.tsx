import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { BRAND } from '../../../beat';

export const SID = 'scheduler';
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const SANS = BRAND.font;

/** Region of a 1440x900 CSS-px screenshot drawn into a w x h box at scale s (layout-level scale, stays sharp up to ~1.9). */
export const Win: React.FC<{ file: string; x: number; y: number; s: number; w: number; h: number; style?: React.CSSProperties }> = ({ file, x, y, s, w, h, style }) => (
  <div style={{ width: w, height: h, overflow: 'hidden', position: 'relative', ...style }}>
    <GuideImg studio={SID} file={file} style={{ position: 'absolute', left: -x * s, top: -y * s, width: 1440 * s, height: 900 * s }} />
  </div>
);

/** Full 1920x1080 frame centred on (cx, cy) CSS px at scale s; the centre is clamped so the window never leaves the screenshot. */
export const Full: React.FC<{ file: string; cx: number; cy: number; s: number; style?: React.CSSProperties }> = ({ file, cx, cy, s, style }) => {
  const hw = 960 / s, hh = 540 / s;
  const x = Math.min(1440 - hw, Math.max(hw, cx)) - hw;
  const y = Math.min(900 - hh, Math.max(hh, cy)) - hh;
  return <Win file={file} x={x} y={y} s={s} w={1920} h={1080} style={style} />;
};

export const Pill: React.FC<{ n: number; label: string }> = ({ n, label }) => (
  <div style={{ position: 'absolute', left: 64, bottom: 56 }}><StepPill n={n} label={label} /></div>
);

export const neon = (a = 1): React.CSSProperties => ({ border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 34px ${BRAND.lime}66`, opacity: a });
export const outCubic = (t: number) => 1 - Math.pow(1 - t, 3);
