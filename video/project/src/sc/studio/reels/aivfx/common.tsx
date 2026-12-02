import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'aivfx';
export const STEPS = studioById(ST).steps;
export const RESULTS = studioById(ST).results;
export const NAME = studioById(ST).name;

// Residual tab counts ("· 64", "· 47", "· 9") are covered with near-black patches (CSS px of the 1440x900 screenshot).
// Tab row centre y per screenshot; patch x/w are the same in every file (tabs never move horizontally).
const ROW: Record<string, number> = {
  overview: 543.6, 'image-input-upload-or-url': 543.6, 'prompt-box': 543.6,
  'ai-effects-tab': 477.4, 'vfx-tab': 477.4, 'motion-controls-tab': 477.4, 'results-grid': 646.6,
};
const PATCH_X: [number, number][] = [[239.5, 27], [417, 28], [530, 16]];
const patchColor = (file: string) => (['overview', 'image-input-upload-or-url', 'prompt-box'].includes(file) ? '#040404' : '#030303');

/** A region (x,y,w,h in the 1440x900 CSS space) of a masked screenshot at scale k (k <= ~1.9 stays sharp), with the tab-count patches applied. */
export const Shot: React.FC<{ file: string; x?: number; y?: number; w?: number; h?: number; k?: number; r?: number; style?: React.CSSProperties }> = ({ file, x = 0, y = 0, w = 1440, h = 900, k = 1, r = 0, style }) => {
  const row = ROW[file];
  return (
    <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, ...style }}>
      <GuideImg studio={ST} file={file} style={{ position: 'absolute', left: -x * k, top: -y * k, width: 1440 * k, height: 900 * k }} />
      {PATCH_X.map(([px, pw], i) => (
        <div key={i} style={{ position: 'absolute', left: (px - x) * k, top: (row - 10 - y) * k, width: pw * k, height: 20 * k, background: patchColor(file) }} />
      ))}
    </div>
  );
};

/** Step pill, bottom-left so it never touches the app logo/title. */
export const ChapterPill: React.FC<{ n: number; at?: number; left?: number; top?: number }> = ({ n, at = 6, left = 60, top = 972 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', left, top, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};

export const ResultPillBox: React.FC<{ scale?: number; rot?: number; style?: React.CSSProperties }> = ({ scale = 1, rot = 0, style }) => (
  <div style={{ display: 'inline-flex', padding: '12px 30px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff', transform: `scale(${scale}) rotate(${rot}deg)`, ...style }}>Result</div>
);

export const LIME_EDGE = `0 0 0 2px ${BRAND.lime}, 0 0 26px ${BRAND.lime}88`;
export const SHOT_L = 240, SHOT_T = 30; // full screenshot placement in the 1920x1080 stage
export const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };
