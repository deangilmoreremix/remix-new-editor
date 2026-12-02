import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'character';
export const STEPS = studioById(ID).steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Whole screenshot drawn at k x its 1440x900 CSS size (layout-level scale, stays sharp). */
export const Sh: React.FC<{ file: string; x: number; y: number; k: number; style?: React.CSSProperties }> = ({ file, x, y, k, style }) => (
  <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: x, top: y, width: 1440 * k, height: 900 * k, maxWidth: 'none', ...style }} />
);

export type Rect = { x: number; y: number; w: number; h: number };
/** A rectangle (1440x900 CSS space) cut from a screenshot, drawn at k. */
export const Crop: React.FC<{ file: string; rect: Rect; k?: number; radius?: number; style?: React.CSSProperties }> = ({ file, rect, k = 1, radius = 0, style }) => (
  <div style={{ position: 'relative', width: rect.w * k, height: rect.h * k, overflow: 'hidden', borderRadius: radius, background: BRAND.bg, ...style }}>
    <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -rect.x * k, top: -rect.y * k, width: 1440 * k, height: 900 * k, maxWidth: 'none' }} />
  </div>
);

// Portraits of the studio hero strip (overview.png), CSS coordinates.
const FX = [942, 1026, 1119, 1213, 1307];
export const faceRect = (i: number): Rect => ({ x: FX[i % 5], y: 100, w: 88, h: 88 });
/** Wide face strip for grid tiles (aspect of a 189x102 card). */
export const faceTile = (i: number): { file: string; rect: Rect } => ({ file: 'overview', rect: { x: FX[i % 5], y: i < 5 ? 112 : 240, w: 88, h: 47.5 } });
export const galleryTile = (i: number): { file: string; rect: Rect } => ({ file: 'saved-characters', rect: { x: [113, 372, 631, 891, 1150][i % 5], y: 769, w: 245, h: 131 } });
const IY = [98, 153, 209, 264, 364, 419, 475, 530];
export const iconTile = (i: number): { file: string; rect: Rect } => ({ file: 'overview', rect: { x: 0, y: IY[i % 8] - 20, w: 68, h: 50 } });

/** Step label pill, top centre over the (empty) app header band. */
export const Pill: React.FC<{ n: number; op?: number; y?: number }> = ({ n, op = 1, y = 0 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: 6, display: 'flex', justifyContent: 'center', opacity: op, transform: `translateY(${y}px)`, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={STEPS[n - 1].label} style={{ transform: 'scale(0.78)', transformOrigin: 'center top' }} />
  </div>
);
