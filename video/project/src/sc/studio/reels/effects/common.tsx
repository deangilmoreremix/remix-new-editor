// Shared surface for the Effects Studio reel: dark stage, masked guide screenshot (`Shot`) with extra patches, title pill.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { studioById } from '../../data';

export const STU = studioById('effects');
export const SHOT_L = 240;
export const SHOT_T = 130;
const NEAR = '#050505';

// Leftover text the earlier masking pass missed (tab-row counts, a "Video FX v2" caption, the result meta line).
// Rects are CSS px on the 1440x900 screenshot: [left, top, width, height]. Fill is near-black sampled from the same frames.
type R = [number, number, number, number];
export const patchRects = (file: string): R[] => {
  const r: R[] = [
    file === 'video-effects-tab' ? [198, 355, 32, 23] : [184, 355, 32, 23], // Image Effects count
    file === 'video-effects-tab' ? [633, 355, 31, 23] : [624, 355, 36, 23], // Video Effects count
    [786, 355, 30, 23], // Motion Controls count
    [924, 355, 30, 23], // Video FX v2 count
    [808, 449, 146, 20], // "Controls and Video FX v2." caption
  ];
  if (file === 'compare') r.push([102, 621, 100, 17]); // half-masked smear in the search field
  if (file === 'result-actions') r.push([962, 799, 208, 19]); // "Blow Kiss / 1280x720 / 0:05 / Video FX v2"
  return r;
};

export const Shot: React.FC<{ file: string; style?: React.CSSProperties; ghost?: boolean }> = ({ file, style, ghost }) => (
  <div style={{ position: 'relative', width: 1440, height: 900, borderRadius: 18, overflow: 'hidden', background: NEAR, boxShadow: ghost ? undefined : `0 0 0 2px ${BRAND.lime}40, 0 0 60px ${BRAND.lime}22`, ...style }}>
    <GuideImg studio="effects" file={file} />
    {patchRects(file).map(([l, t, w, h], i) => (
      <div key={i} style={{ position: 'absolute', left: l, top: t, width: w, height: h, background: t === 449 || t === 799 ? '#090909' : t === 622 ? '#0c0c0c' : NEAR, boxShadow: t === 449 ? '0 0 8px 4px #090909' : undefined }} />
    ))}
  </div>
);

export const Stage: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: `radial-gradient(1300px 760px at 50% 58%, #0c1409 0%, ${BRAND.bg} 72%)`, overflow: 'hidden' }}>{children}</AbsoluteFill>
);

/** Positioned at the standard screenshot slot. */
export const ShotSlot: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ position: 'absolute', left: SHOT_L, top: SHOT_T, width: 1440, height: 900, ...style }}>{children}</div>
);

/** Step title pill at any size (same look as StepPill). `plate` recolors it for the riso plates. */
export const Title: React.FC<{ n: number; label: string; size?: number; color?: string; accent?: string; fill?: string; style?: React.CSSProperties }> = ({ n, label, size = 34, color = '#fff', accent = BRAND.lime, fill = 'rgba(5,7,11,0.82)', style }) => (
  <div style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.41, padding: `${size * 0.35}px ${size * 0.76}px ${size * 0.35}px ${size * 0.41}px`, borderRadius: 999, background: fill, border: `${Math.max(2, size / 17)}px solid ${accent}`, boxShadow: `0 0 ${size * 0.8}px ${accent}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: size, color, whiteSpace: 'nowrap', ...style }}>
    <span style={{ display: 'grid', placeItems: 'center', width: size * 1.3, height: size * 1.3, borderRadius: 999, background: accent, color: '#05070b', fontSize: size * 0.76 }}>{n}</span>{label}
  </div>
);

export const TITLE_POS: React.CSSProperties = { position: 'absolute', left: SHOT_L, top: 30 };
