import React from 'react';
import { StepPill, GuideImg } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'campaign';
export const STU = studioById(ID);
export const STEPS = STU.steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const stepLabel = (n: number) => STEPS[n - 1].label;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** The screenshot is drawn at K x its 1440x900 CSS size (1728x1080) at OX in the 1920x1080 frame (layout-level scale, stays sharp). */
export const K = 1.2;
export const OX = 96;
export type R4 = [number, number, number, number]; // x0,y0,x1,y1 in 1440x900 CSS px

/** Leftover claims the masking pass missed, patched with the near-black of the same frame (CSS rects x,y,w,h). */
const PATCH: Record<string, { r: R4; c: string }[]> = {
  // "4 on-brand concepts generated for your goal." (a count)
  'generate-concepts': [{ r: [386, 97, 652, 119], c: '#050505' }],
  'select-a-concept': [{ r: [385, 412, 652, 436], c: '#030303' }],
  // "Generated 3 assets" toast (a count)
  'generate-assets': [{ r: [1224, 832, 1438, 890], c: '#030303' }],
  'view-campaign': [{ r: [1224, 832, 1438, 890], c: '#030303' }],
};

/** One screenshot with the patches, at k x 1440x900. Uses CSS zoom so the texture stays sharp. */
export const Layer: React.FC<{ file: string; k?: number; style?: React.CSSProperties; extra?: { r: R4; c: string }[] }> = ({ file, k = K, style, extra = [] }) => (
  <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, ...style }}>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, zoom: k }}>
      <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: 0, top: 0 }} />
      {[...(PATCH[file] ?? []), ...extra].map((p, i) => (
        <div key={i} style={{ position: 'absolute', left: p.r[0], top: p.r[1], width: p.r[2] - p.r[0], height: p.r[3] - p.r[1], background: p.c }} />
      ))}
    </div>
  </div>
);

/** A rectangle (CSS px of the 1440x900 screenshot) cut out and drawn at k. */
export const Crop: React.FC<{ file: string; r: R4; k?: number; radius?: number; style?: React.CSSProperties; extra?: { r: R4; c: string }[] }> = ({ file, r, k = K, radius = 0, style, extra }) => (
  <div style={{ position: 'relative', width: (r[2] - r[0]) * k, height: (r[3] - r[1]) * k, overflow: 'hidden', borderRadius: radius, flex: 'none', ...style }}>
    <Layer file={file} k={k} extra={extra} style={{ position: 'absolute', left: -r[0] * k, top: -r[1] * k }} />
  </div>
);

export const Pill: React.FC<{ n: number; op?: number; y?: number; label?: string }> = ({ n, op = 1, y = 0, label }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: 8, display: 'flex', justifyContent: 'center', opacity: op, transform: `translateY(${y}px)`, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={label ?? stepLabel(n)} style={{ transform: 'scale(0.78)', transformOrigin: 'center top' }} />
  </div>
);
