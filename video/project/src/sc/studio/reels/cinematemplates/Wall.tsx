// STEP 1 (overview): page-waterfall-wall (ui-entrance) - the fresh protagonist.
// Kept from PageWaterfallWall.tsx / VerticalTicker.tsx: 3 columns, wall tilted back rotateX(20deg) perspective(1000px) scale(1.2), each column [...items,...items]
// translated 0 -> -50% (marginBottom = gap so the period is exact), loop 12 / 9 / 14 s with the middle column reversed (differential, opposing),
// 200px top/bottom fade masks, camera push 1 -> 1.06 parasitic on the outer layer, card-level slices (no slice repeated across columns).
// Changed: the slices are REAL crops of our screenshots (template cards, panels, output tab, result frame) instead of the demo's textures; a short fade-in from black at the cut.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BRAND } from '../../../beat';
import { Crop, Pill, Rect, cl } from './common';

export const wallSfx = (): StudioSfx[] => [{ at: 0, src: 'transition-soft', vol: 0.3 }, { at: 3, src: 'sweep-short', vol: 0.22 }];

const CW = 480, GAP = 30, BG = '#05070b';
type It = { file: string; r: Rect };
const COLS: { items: It[]; loop: number; dir: -1 | 1 }[] = [
  { loop: 12, dir: -1, items: [
    { file: 'template-browser', r: { x: 92, y: 380, w: 318, h: 277 } },
    { file: 'video-intent-panel', r: { x: 288, y: 173, w: 475, h: 691 } },
    { file: 'overview', r: { x: 762, y: 380, w: 318, h: 277 } },
    { file: 'overview', r: { x: 92, y: 673, w: 318, h: 209 } },
  ] },
  { loop: 9, dir: 1, items: [
    { file: 'overview', r: { x: 427, y: 380, w: 318, h: 277 } },
    { file: 'editable-output-tabs', r: { x: 810, y: 216, w: 439, h: 601 } },
    { file: 'template-browser', r: { x: 1097, y: 380, w: 318, h: 277 } },
    { file: 'template-browser', r: { x: 762, y: 673, w: 318, h: 209 } },
  ] },
  { loop: 14, dir: -1, items: [
    { file: 'overview', r: { x: 950, y: 72, w: 470, h: 202 } },
    { file: 'result-preview', r: { x: 576, y: 56, w: 470, h: 400 } },
    { file: 'scene-timeline-and-scene-builder', r: { x: 284, y: 425, w: 479, h: 184 } },
    { file: 'result-preview', r: { x: 370, y: 755, w: 300, h: 100 } },
    { file: 'overview', r: { x: 427, y: 673, w: 318, h: 209 } },
  ] },
];

const Column: React.FC<{ col: (typeof COLS)[number] }> = ({ col }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const loopF = col.loop * fps;
  const p = (f % loopF) / loopF;
  const ty = col.dir === -1 ? p * -50 : -50 + p * 50;
  const nodes = col.items.map((it, i) => (
    <Crop key={i} file={it.file} r={it.r} k={CW / it.r.w} style={{ borderRadius: 18, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', outline: '1px solid rgba(255,255,255,0.08)' }} />
  ));
  return (
    <div style={{ width: CW, height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', flexDirection: 'column', transform: `translateY(${ty}%)` }}>
        {[...nodes, ...nodes].map((n, i) => <div key={i} style={{ marginBottom: GAP }}>{n}</div>)}
      </div>
    </div>
  );
};

export const PageWaterfallWall: React.FC = () => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const push = interpolate(f, [0, durationInFrames], [1, 1.06]);
  const fade = interpolate(f, [0, 10], [0, 1], cl);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${push})`, opacity: fade }}>
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          <div style={{ width: '100%', height: '100%', display: 'flex', justifyContent: 'center', gap: GAP, transform: 'perspective(1000px) rotateX(20deg) scale(1.2)', transformOrigin: 'center center' }}>
            {COLS.map((c, i) => <Column key={i} col={c} />)}
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 200, background: `linear-gradient(to bottom, ${BG} 0%, transparent 100%)`, zIndex: 10 }} />
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 200, background: `linear-gradient(to top, ${BG} 0%, transparent 100%)`, zIndex: 10 }} />
      <Pill i={0} from={6} />
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 0 0 ${BRAND.lime}`, pointerEvents: 'none' }} />
    </AbsoluteFill>
  );
};
