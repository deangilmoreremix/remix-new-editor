import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'edit';
export const STEPS = studioById(ID).steps;
export const RESULTS = studioById(ID).results;
export const NAME = studioById(ID).name;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based

// The screenshot (1440x900 CSS) is drawn at 1.2x = 1728x1080, centred on the 1920x1080 frame.
export const IW = 1728, IH = 1080, OX = 96, K = 1.2;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// Four of the masked screenshots still carry a hero sub-line with a tool count (leftover of the masking pass):
// overview / remove-background / remove-object / extend-image, CSS rect x129-513 y181-215 (texture x258-1027 y362-430).
// It is never shown: a patch of the same frame's empty hero gradient (copied from 46 css px lower) covers it.
const HERO_FILES = new Set(['overview', 'remove-background', 'remove-object', 'extend-image']);
export const HERO_PATCH = { x: 118, y: 174, w: 412, h: 46, dy: 48 };

/** The studio screenshot at `w`x`h` px (default 1728x1080); `k` = px per CSS px. Hero count line is patched out. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = K, style }) => (
  <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, overflow: 'hidden', ...style }}>
    <GuideImg studio={ID} file={file} style={{ width: 1440 * k, height: 900 * k, position: 'absolute', left: 0, top: 0, maxWidth: 'none' }} />
    {HERO_FILES.has(file) ? (
      <div style={{ position: 'absolute', left: HERO_PATCH.x * k, top: HERO_PATCH.y * k, width: HERO_PATCH.w * k, height: HERO_PATCH.h * k, overflow: 'hidden', WebkitMaskImage: 'linear-gradient(to right, transparent, #000 14px, #000 calc(100% - 14px), transparent), linear-gradient(to bottom, transparent, #000 10px, #000 calc(100% - 10px), transparent)', WebkitMaskComposite: 'source-in', maskComposite: 'intersect' } as React.CSSProperties}>
        <GuideImg studio={ID} file={file} style={{ width: 1440 * k, height: 900 * k, position: 'absolute', left: -HERO_PATCH.x * k, top: -(HERO_PATCH.y + HERO_PATCH.dy) * k, maxWidth: 'none' }} />
      </div>
    ) : null}
  </div>
);

/** Region (x,y,w,h in screenshot CSS px) cut from a screenshot and drawn at scale k. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 0, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, background: BRAND.bg, ...style }}>
    <div style={{ position: 'absolute', left: -x * k, top: -y * k }}><Shot file={file} k={k} /></div>
  </div>
);

/** Step pill, top centre over the (empty) app header band (clear of the logo at left and the title). */
export const Pill: React.FC<{ n: number; op?: number; y?: number }> = ({ n, op = 1, y = 0 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: 6, display: 'flex', justifyContent: 'center', opacity: op, transform: `translateY(${y}px)`, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={STEPS[n - 1].label} style={{ transform: 'scale(0.78)', transformOrigin: 'center top' }} />
  </div>
);

/** Card rects in screenshot CSS px (1440x900). Overview-type layout (hero on): row tops 296 / 559; scrolled layout: row tops 104/359/615/870(px css). */
export const LIME_EDGE = `0 0 0 2px ${BRAND.lime}, 0 0 26px ${BRAND.lime}88`;
