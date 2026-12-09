import React from 'react';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'recorder';
export const STEPS = studioById(ID).steps;
export const NAME = studioById(ID).name;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
/** Screenshot (1440x900 CSS) drawn at 1.2x = 1728x1080, centred on the 1920x1080 frame. */
export const IW = 1728, IH = 1080, OX = 96, K = 1.2;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// captions.png still carries a model name and a download size ("... (Whisper, downloaded once, about 80 MB) ...") in the right panel footnote.
// Covered in every use by a near-black patch (#060606, sampled from the same frame): css rect x1052 y394 w362 h36 (texture x2104-2828 y788-860).
export const CAPTION_PATCH = { x: 1052, y: 394, w: 362, h: 36 };

/** The studio screenshot, `k` px per CSS px (default 1.2). Leftover model-name footnote is patched out. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = K, style }) => (
  <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, overflow: 'hidden', ...style }}>
    <GuideImg studio={ID} file={file} style={{ width: 1440 * k, height: 900 * k, position: 'absolute', left: 0, top: 0, maxWidth: 'none' }} />
    {file === 'captions' ? <div style={{ position: 'absolute', left: CAPTION_PATCH.x * k, top: CAPTION_PATCH.y * k, width: CAPTION_PATCH.w * k, height: CAPTION_PATCH.h * k, background: '#060606' }} /> : null}
  </div>
);

export type Rect = { x: number; y: number; w: number; h: number };
/** Region (screenshot CSS px) cut from a screenshot and drawn at scale k. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 0, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, background: BRAND.bg, ...style }}>
    <div style={{ position: 'absolute', left: -x * k, top: -y * k }}><Shot file={file} k={k} /></div>
  </div>
);

export const Pill: React.FC<{ n: number; op?: number }> = ({ n, op = 1 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: 6, display: 'flex', justifyContent: 'center', opacity: op, pointerEvents: 'none', zIndex: 100 }}>
    <StepPill n={n} label={STEPS[n - 1].label} style={{ transform: 'scale(0.78)', transformOrigin: 'center top' }} />
  </div>
);
export const NEON = `0 0 0 3px ${BRAND.lime}, 0 0 34px ${BRAND.lime}88`;
