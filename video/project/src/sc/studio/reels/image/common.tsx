import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

// The studio screenshot (1440x900 CSS) is drawn at 1.2x = 1728x1080 centred on the 1920x1080 frame.
export const IW = 1728, IH = 1080, OX = 96;
export const ID = 'image';
export const STEPS = studioById(ID).steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // n is 1-based

export const Pic: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <GuideImg studio={ID} file={file} style={{ width: IW, height: IH, ...style }} />
);

/** Full 1920x1080 stage with the screenshot centred (black side margins = the page background). */
export const PageStage: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, background: BRAND.bg, overflow: 'hidden', ...style }}>
    <Pic file={file} style={{ position: 'absolute', left: OX, top: 0 }} />
  </div>
);

export type Rect = { x: number; y: number; w: number; h: number };
/** A rectangle cut from the screenshot (rect in 1728x1080 space), drawn at scale k. */
export const Crop: React.FC<{ file: string; rect: Rect; k?: number; radius?: number; style?: React.CSSProperties }> = ({ file, rect, k = 1, radius = 0, style }) => (
  <div style={{ position: 'relative', width: rect.w * k, height: rect.h * k, overflow: 'hidden', borderRadius: radius, background: BRAND.bg, ...style }}>
    <Pic file={file} style={{ position: 'absolute', left: -rect.x * k, top: -rect.y * k, width: IW * k, height: IH * k, maxWidth: 'none' }} />
  </div>
);

/** Step label pill, top centre over the (empty) app header band. */
export const Pill: React.FC<{ n: number; label: string; op?: number; y?: number }> = ({ n, label, op = 1, y = 0 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: 6, display: 'flex', justifyContent: 'center', opacity: op, transform: `translateY(${y}px)`, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={label} style={{ transform: 'scale(0.78)', transformOrigin: 'center top' }} />
  </div>
);
export const stepPill = (n: number, op = 1, y = 0) => <Pill n={n} label={STEPS[n - 1].label} op={op} y={y} />;

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
