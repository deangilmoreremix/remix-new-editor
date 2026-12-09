import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'motiondirector';
export const NAME = studioById(ID).name;
export const STEPS = studioById(ID).steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const stepLabel = (n: number) => STEPS[n - 1].label;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Geometry is in "U" space = 1600x1000 preview of the 2880x1800 screenshot (1 U = 0.9 CSS px = 1.8 texture px). k <= ~1.7 px/U stays sharp. */
export const UW = 1600, UH = 1000;
export type Rect = { x: number; y: number; w: number; h: number };
export const rc = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });

/** Own near-black patches (U rects) for anything the masking pass missed. Sampled from the same frame. */
export const PATCH: Record<string, { r: Rect; c: string }[]> = {};

export const Crop: React.FC<{ file: string; R: Rect; k: number; radius?: number; dy?: number; style?: React.CSSProperties }> = ({ file, R, k, radius = 0, dy = 0, style }) => (
  <div style={{ position: 'relative', width: R.w * k, height: R.h * k, overflow: 'hidden', borderRadius: radius, background: '#07090c', flex: 'none', ...style }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -R.x * k, top: -R.y * k + dy, width: UW * k, height: UH * k, maxWidth: 'none' }} />
    {(PATCH[file] ?? []).map((p, i) => (
      <div key={i} style={{ position: 'absolute', left: (p.r.x - R.x) * k, top: (p.r.y - R.y) * k + dy, width: p.r.w * k, height: p.r.h * k, background: p.c }} />
    ))}
  </div>
);

export const TopPill: React.FC<{ n: number; label: string; op?: number; left?: number | null }> = ({ n, label, op = 1, left = null }) => (
  <div style={{ position: 'absolute', left: left ?? 0, right: left === null ? 0 : undefined, top: 22, display: 'flex', justifyContent: left === null ? 'center' : 'flex-start', opacity: op, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={label} style={{ transform: 'scale(0.82)', transformOrigin: left === null ? 'center top' : 'left top' }} />
  </div>
);

export const lime = BRAND.lime;

/** The whole screenshot at 1.08 px/U (1728x1080). */
export const GuideImgFull: React.FC<{ file: string }> = ({ file }) => <Crop file={file} R={{ x: 0, y: 0, w: UW, h: UH }} k={1.08} />;
