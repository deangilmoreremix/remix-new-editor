// Smart Video Academy reel: shared surface. Own near-black patches (css px of the 1440x900 screenshot) over everything the masking pass left:
// lesson/track counts ("0/66", "0/5", "(5)", "(7)", "(3)", "0/5 completed"), the "~45 MINUTES" duration, a model name inside a template text, a broken-image alt label.
// overview.png is the Viral studio page (banner title, prompt count line, model chip, flame counts): only its sidebar, top bar and toolbar row are ever drawn.
import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ST = 'academy';
export const STEPS = studioById(ST).steps;
export const NAME = studioById(ST).name;
export const K = 1.1, OX = 168, OY = 90; // full screenshot on stage: 1584x990 at (168, 90); the step pill lives in the 90px band above
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

type P = [number, number, number, number, string];
const counts = (rows: number[]): P[] => rows.flatMap((cy) => [535, 880, 1226].map((cx) => [cx, cy - 9, 32, 18, '#030303'] as P));
export const PATCH: Record<string, P[]> = {
  'hub-all-tracks': [[1200, 152, 50, 20, '#0a0a0a'], ...counts([410, 550, 690, 830])],
  'progress-tracking': [[1200, 152, 50, 20, '#0a0a0a'], ...counts([410, 550, 690, 830])],
  bookmarks: [[1200, 148, 50, 20, '#0a0a0a'], [320, 350, 26, 18, '#030403'], ...counts([688, 828])],
  'track-page': [[296, 250, 28, 18, '#050505'], [834, 250, 28, 18, '#050505'], [570, 211, 92, 20, '#050505'], [808, 826, 132, 17, '#060606']],
  'lesson-page-learn-tab': [[398, 129, 102, 16, '#030303']],
  'lesson-page-see-tab': [[398, 129, 102, 16, '#030303'], [306, 328, 158, 24, '#000000']],
  'lesson-page-create-tab': [[398, 129, 102, 16, '#030303']],
};
/** overview.png: only these regions are drawn (top bar, sidebar, toolbar row); the rest is black. */
const OV: [number, number, number, number][] = [[0, 0, 1440, 56], [0, 56, 70, 844], [178, 333, 1152, 44]];

export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1, style }) => {
  if (file === 'overview') {
    return (
      <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, background: '#000', ...style }}>
        {OV.map(([x, y, w, h], i) => (
          <div key={i} style={{ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k, overflow: 'hidden' }}>
            <GuideImg studio={ST} file={file} style={{ position: 'absolute', left: -x * k, top: -y * k, width: 1440 * k, height: 900 * k }} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, ...style }}>
      <GuideImg studio={ST} file={file} style={{ width: 1440 * k, height: 900 * k }} />
      {(PATCH[file] ?? []).map(([x, y, w, h, c], i) => <div key={i} style={{ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k, background: c }} />)}
    </div>
  );
};

export type Rect = { x: number; y: number; w: number; h: number; fade?: boolean };
/** Region of a screenshot re-composited at scale k; fade = right edge dissolves into the card base. */
export const Crop: React.FC<{ file: string; r: Rect; k: number; radius?: number }> = ({ file, r, k, radius = 20 }) => (
  <div style={{ position: 'relative', width: r.w * k, height: r.h * k, overflow: 'hidden', borderRadius: radius, background: '#05070b' }}>
    <div style={{ position: 'absolute', inset: 0, WebkitMaskImage: r.fade ? 'linear-gradient(90deg,#000 78%,transparent 100%)' : undefined, maskImage: r.fade ? 'linear-gradient(90deg,#000 78%,transparent 100%)' : undefined }}>
      <Shot file={file} k={k} style={{ position: 'absolute', left: -r.x * k, top: -r.y * k }} />
    </div>
  </div>
);

export const ChapterPill: React.FC<{ n: number; at?: number }> = ({ n, at = 4 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [at, at + 10], [0, 1], clamp);
  return <div style={{ position: 'absolute', left: OX, top: 10, opacity: o, transform: `translateY(${(1 - o) * 12}px)`, zIndex: 50 }}><StepPill n={n} label={STEPS[n - 1].label} /></div>;
};
