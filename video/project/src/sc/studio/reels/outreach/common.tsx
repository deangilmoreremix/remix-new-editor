import React from 'react';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'outreach';
export const STU = studioById('outreach');
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const PAGE = '#040404'; // matches the screenshots' own near-black so the frame edge never shows
export { BRAND };
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const stepLabel = (i: number) => STU.steps[i].label;

/** Step pill ("3  Script and teleprompter"), shot-local fade in a..b / out c..d. */
export const Pill: React.FC<{ step: number; f: number; a?: number; b?: number; c?: number; d?: number; left?: number; top?: number; label?: string }> = ({ step, f, a = 0, b = 8, c = 1e9, d = 1e9 + 1, left = 56, top = 40, label }) => {
  const o = clamp01((f - a) / Math.max(1, b - a)) * (1 - clamp01((f - c) / Math.max(1, d - c)));
  return (
    <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 10}px)`, zIndex: 50 }}>
      <StepPill n={step + 1} label={label ?? stepLabel(step)} />
    </div>
  );
};

type Patch = [number, number, number, number, string];
const BANNER = (c: string): Patch => [206, 192, 1100, 62, c]; // "Upgrade ..." preview banner (sales copy)
const EMAIL_LIST = (c: string): Patch[] => [[272, 668, 130, 16, c], [272, 725, 130, 16, c], [272, 782, 130, 16, c], [272, 818, 135, 22, c], [272, 839, 135, 16, c]];
const LINKS_PAGE: Patch[] = [BANNER('#030303'), [254, 458, 900, 22, '#0a0a0a'] /* vendor name + "Paid" line */, ...EMAIL_LIST('#060606')];
// css px rects in the 1440x900 frame, near-black sampled from the same frame next to each rect
const PATCH: Record<string, Patch[]> = {
  overview: [BANNER('#050505')],
  contacts: [BANNER('#030303'), [938, 403, 200, 18, '#0a0a0a'], [938, 456, 210, 18, '#0a0a0a'], [938, 509, 210, 18, '#0a0a0a'], [938, 562, 210, 18, '#0a0a0a']],
  'script-and-teleprompter': [[260, 592, 235, 24, '#060606']],
  record: [BANNER('#030303'), [90, 425, 112, 22, '#030303'] /* stray masking line left of the highlight */],
  'edit-the-video': [[260, 497, 235, 24, '#060606']],
  'lip-sync-the-greeting': LINKS_PAGE,
  'customize-the-landing-page': [BANNER('#050505')],
  'generate-campaign': LINKS_PAGE,
};
// stretches of a 1-css-px source strip over a gap left by the masking pass in a highlight border
type Stretch = { axis: 'x' | 'y'; r: [number, number, number, number]; src: number };
const STRETCH: Record<string, Stretch[]> = {
  record: [{ axis: 'y', r: [195, 427.5, 34, 20], src: 423 }],
  'generate-campaign': [{ axis: 'x', r: [1011, 549.5, 99, 13.5], src: 1004 }],
};

/** A guide screenshot at 1440x900 CSS px with leftover patches applied. Transform it from the outside. */
export const Shot: React.FC<{ file: string; style?: React.CSSProperties; raw?: boolean }> = ({ file, style, raw }) => (
  <div style={{ position: 'relative', width: 1440, height: 900, ...style }}>
    <GuideImg studio={ID} file={file} />
    {raw ? null : (PATCH[file] ?? []).map(([x, y, w, h, c], i) => <div key={i} style={{ position: 'absolute', left: x, top: y, width: w, height: h, background: c }} />)}
    {raw ? null : (STRETCH[file] ?? []).map((s, i) => {
      const [x, y, w, h] = s.r;
      const inner: React.CSSProperties = s.axis === 'x'
        ? { width: 1, height: h, transformOrigin: '0 0', transform: `scaleX(${w})`, overflow: 'hidden', position: 'relative' }
        : { width: w, height: 1, transformOrigin: '0 0', transform: `scaleY(${h})`, overflow: 'hidden', position: 'relative' };
      const off = s.axis === 'x' ? { left: -s.src, top: -y } : { left: -x, top: -s.src };
      return (
        <div key={'s' + i} style={{ position: 'absolute', left: x, top: y, width: w, height: h, overflow: 'hidden' }}>
          <div style={inner}><GuideImg studio={ID} file={file} style={{ position: 'absolute', ...off }} /></div>
        </div>
      );
    })}
  </div>
);

/** Crop of a screenshot: source rect (x,y,w,h) in 1440x900 CSS px drawn at `scale`. */
export const Crop: React.FC<{ file: string; r: [number, number, number, number]; scale?: number; style?: React.CSSProperties }> = ({ file, r, scale = 1, style }) => (
  <div style={{ position: 'relative', width: r[2] * scale, height: r[3] * scale, overflow: 'hidden', borderRadius: 12, ...style }}>
    <Shot file={file} style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${-r[0] * scale}px,${-r[1] * scale}px) scale(${scale})` }} />
  </div>
);
