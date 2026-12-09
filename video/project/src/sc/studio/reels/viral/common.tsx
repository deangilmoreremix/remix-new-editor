import React from 'react';
import { beatF } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'viral';
export const STEPS = studioById(ID).steps;
export const RESULTS = studioById(ID).results;
export const NAME = studioById(ID).name;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
/** local frame of beat `b` counted from an item that starts on beat `from` */
export const lf = (from: number, b: number) => beatF(from + b) - beatF(from);

// ---- Leftovers of the masking pass, patched here (CSS px of the 1440x900 screenshot) ----
// clone: copy of the same frame `dy` css px away (feathered), fill: near-black sampled from the same frame.
type P = { x: number; y: number; w: number; h: number; dy?: number; fill?: string };
const COL = [178, 567, 957];
const chips = (tops: number[], dy = 34, col3 = true): P[] => tops.flatMap((t) => COL.filter((_, i) => col3 || i < 2).map((c) => ({ x: c + 6, y: t + 6, w: 126, h: 24, dy })));
const COUNT = (y: number): P => ({ x: 176, y, w: 330, h: 22, fill: '#06070a' }); // "2723 prompts loaded (of 2800, 77 Chinese excluded)"
export const PATCHES: Record<string, P[]> = {
  overview: [...chips([441], 34, false), { x: 184, y: 447, w: 130, h: 26, fill: '#1f1c17' }, COUNT(407)],
  categories: chips([203, 673]),
  'filters-and-sorting': [...chips([441], 34, false), { x: 184, y: 447, w: 130, h: 26, fill: '#171512' }, COUNT(407), { x: 178, y: 538, w: 272, h: 22, dy: -28 }],
  search: [...chips([441], 34, false), COUNT(407)],
  'video-preview': [...chips([354], 34, false), ...chips([824]), { x: 184, y: 360, w: 130, h: 26, fill: '#201f1b' }, COUNT(320)],
  'source-and-view-full-prompt': [...chips([151, 621]), { x: 452, y: 118, w: 34, h: 22, fill: '#06070a' }, { x: 300, y: 292, w: 290, h: 22, dy: -26 }, { x: 858, y: 842, w: 90, h: 20, dy: -26 }],
  'create-this-style': [...chips([47, 509]), { x: 250, y: 219, w: 695, h: 22, dy: -28 }, { x: 858, y: 732, w: 90, h: 20, dy: -26 }],
};
const FEATHER = 'linear-gradient(to right, transparent, #000 6px, #000 calc(100% - 6px), transparent), linear-gradient(to bottom, transparent, #000 6px, #000 calc(100% - 6px), transparent)';

/** The masked screenshot drawn at k px per CSS px, with every leftover patched. */
export const Shot: React.FC<{ file: string; k?: number; style?: React.CSSProperties }> = ({ file, k = 1, style }) => (
  <div style={{ position: 'relative', width: 1440 * k, height: 900 * k, overflow: 'hidden', ...style }}>
    <GuideImg studio={ID} file={file} style={{ width: 1440 * k, height: 900 * k, position: 'absolute', left: 0, top: 0, maxWidth: 'none' }} />
    {(PATCHES[file] ?? []).map((p, i) => p.fill ? (
      <div key={i} style={{ position: 'absolute', left: p.x * k, top: p.y * k, width: p.w * k, height: p.h * k, background: p.fill, borderRadius: 5 * k, boxShadow: `0 0 ${8 * k}px ${4 * k}px ${p.fill}` }} />
    ) : (
      <div key={i} style={{ position: 'absolute', left: (p.x - 6) * k, top: (p.y - 6) * k, width: (p.w + 12) * k, height: (p.h + 12) * k, overflow: 'hidden', WebkitMaskImage: FEATHER, WebkitMaskComposite: 'source-in', maskComposite: 'intersect' } as React.CSSProperties}>
        <GuideImg studio={ID} file={file} style={{ width: 1440 * k, height: 900 * k, position: 'absolute', left: -(p.x - 6) * k, top: -(p.y - 6 + (p.dy ?? 0)) * k, maxWidth: 'none' }} />
      </div>
    ))}
  </div>
);

/** Region (css px of the screenshot) drawn at scale k. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; r?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, k, r = 0, style }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', borderRadius: r, background: '#05070b', ...style }}>
    <div style={{ position: 'absolute', left: -x * k, top: -y * k }}><Shot file={file} k={k} /></div>
  </div>
);
