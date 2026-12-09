import React from 'react';
import { interpolate, Easing } from 'remotion';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';
import { BRAND } from '../../../beat';

export const ID = 'asseteditor';
export const STEPS = studioById(ID).steps;
export const stepFile = (n: number) => STEPS[n - 1].file; // 1-based
export const stepLabel = (n: number) => STEPS[n - 1].label;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const ease = (f: number, a: number, b: number, e = Easing.out(Easing.cubic)) => interpolate(f, [a, b], [0, 1], { ...clamp, easing: e });

/**
 * Patches in screenshot CSS px (1440x900) that cover leftovers of the masking pass. Filled in after the QA stills.
 */
type Patch = { x: number; y: number; w: number; h: number; sy: number };
/** overview: near-black label patch left of the headline box (css 138..190 x 376..390) -> covered with the clean canvas texture from 28px above. */
export const PATCHES: Record<string, Patch[]> = { overview: [{ x: 137, y: 375, w: 54, h: 16, sy: 347 }] };

/** Real crop of a screenshot: css rect (x,y,w,h) drawn into an output box of ow x oh px. Out-of-image area is near-black. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; ow: number; oh?: number; radius?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, ow, oh, radius = 0, style }) => {
  const s = ow / w;
  const H = oh ?? (h * s);
  return (
    <div style={{ position: 'relative', width: ow, height: H, overflow: 'hidden', borderRadius: radius, background: '#050607', flex: 'none', ...style }}>
      <div style={{ position: 'absolute', left: -x * s, top: -y * s, width: 1440 * s, height: 900 * s }}>
        <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: 0, top: 0, width: 1440 * s, height: 900 * s, maxWidth: 'none' }} />
        {(PATCHES[file] ?? []).map((p, i) => (
          <div key={i} style={{ position: 'absolute', left: p.x * s, top: p.y * s, width: p.w * s, height: p.h * s, overflow: 'hidden' }}>
            <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -p.x * s, top: -p.sy * s, width: 1440 * s, height: 900 * s, maxWidth: 'none' }} />
          </div>
        ))}
      </div>
    </div>
  );
};

export const Pill: React.FC<{ n: number; f: number; at?: number; style?: React.CSSProperties }> = ({ n, f, at = 0, style }) => {
  const a = ease(f, at, at + 10);
  return <div style={{ position: 'absolute', left: 60, top: 48, opacity: a, transform: `translateY(${(1 - a) * -14}px)`, ...style }}><StepPill n={n} label={stepLabel(n)} /></div>;
};

export const ResultPill: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14, padding: '12px 30px 12px 18px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff', ...style }}>
    <span style={{ width: 22, height: 22, borderRadius: 999, background: BRAND.lime, marginLeft: 4 }} />Result
  </div>
);
