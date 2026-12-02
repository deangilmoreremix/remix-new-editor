import React from 'react';
import { BRAND } from '../../../beat';
import { StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STU = studioById('director');
export const ID = 'director';
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const stepLabel = (i: number) => STU.steps[i].label;

/** Where a 1440x900 guide screenshot sits in the 1920x1080 frame at 1:1 (sharp). */
export const IMG_X = 240;
export const IMG_Y = 120;

/** Step pill ("3  Pick an agent"), fades in over `a..b` and out over `c..d` (shot-local frames). */
export const Pill: React.FC<{ step: number; f: number; a?: number; b?: number; c?: number; d?: number; left?: number; top?: number }> = ({ step, f, a = 0, b = 8, c = 1e9, d = 1e9 + 1, left = IMG_X, top = 28 }) => {
  const o = Math.min(Math.max((f - a) / Math.max(1, b - a), 0), 1) * (1 - Math.min(Math.max((f - c) / Math.max(1, d - c), 0), 1));
  return (
    <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 10}px)`, zIndex: 50 }}>
      <StepPill n={step + 1} label={stepLabel(step)} />
    </div>
  );
};

export const MONO = "'SF Mono', Menlo, Consolas, 'Courier New', monospace";
