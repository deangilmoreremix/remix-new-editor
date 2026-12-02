// document-typewriter-reveal (ui-entrance) on the real overview frame. Kept (tuned): 2-by-2 block writing, cue = 6 + g*3.5, 8f wipe with bezier(0.4,0,0.6,1),
// one lime caret riding the newest block (2px, fades 2f after), accent wash grows 4f after the wipe (8f), rails reveal top->bottom (left cue 46 / right cue 54, 10f,
// inner lime hairline grows then fades by +24f), 6 "history" entries drop in at 58 + i*5 (8f, -44px, bezier(0.2,1.15,0.3,1), air shadow),
// camera title close-up zoom 1.25 -> full page 0.997 at 64f, then 1.003 / 0.995 breathing.
// Changed: page-paper cover -> clip-path windows over the same screenshot (no cover colour to mismatch); blocks = real UI regions; @-mention wash -> lime underline
// under the "Workbench" title; history entries = 6 real crops of the left navigation rail (aligned to their baked slots).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { Key, Shot, Stage, camAt, clamp, ID } from './common';

type R = { x: number; y: number; w: number; h: number };
const BLOCKS: R[] = [
  { x: 68, y: 56, w: 1130, h: 176 }, { x: 1198, y: 56, w: 242, h: 180 },
  { x: 72, y: 238, w: 270, h: 40 }, { x: 616, y: 238, w: 240, h: 40 },
  { x: 908, y: 238, w: 400, h: 40 }, { x: 1318, y: 238, w: 122, h: 40 },
  { x: 72, y: 282, w: 222, h: 44 }, { x: 72, y: 330, w: 222, h: 130 },
  { x: 72, y: 548, w: 222, h: 82 }, { x: 296, y: 282, w: 844, h: 308 },
  { x: 296, y: 590, w: 844, h: 46 }, { x: 68, y: 638, w: 1372, h: 40 },
  { x: 68, y: 678, w: 1372, h: 30 }, { x: 68, y: 708, w: 1372, h: 56 },
  { x: 68, y: 764, w: 1372, h: 56 }, { x: 68, y: 820, w: 1372, h: 56 },
  { x: 68, y: 876, w: 1372, h: 24 }, { x: 0, y: 0, w: 68, h: 56 },
];
const RAIL_R: R = { x: 1141, y: 284, w: 299, h: 352 };
const RAIL_L: R = { x: 0, y: 56, w: 68, h: 844 };
const ITEMS = Array.from({ length: 6 }, (_, i) => ({ y: 56 + i * 140.67, h: 141 }));
const WRITE = BLOCKS.slice(0, 17);
const cueFor = (i: number) => 6 + Math.floor(i / 2) * 3.5;
const WIPE = 8;
const REVEAL = Easing.bezier(0.4, 0, 0.6, 1);
const WEEK_CUE = (i: number) => 58 + i * 5;
const DROP = Easing.bezier(0.2, 1.15, 0.3, 1);
const inset = (r: R, rightKeep = r.w, bottomKeep = r.h) => `inset(${r.y}px ${1440 - r.x - rightKeep}px ${900 - r.y - bottomKeep}px ${r.x}px)`;
const hole = (r: R) => `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}Z`;
const REST = `path(evenodd, 'M0 0H1440V900H0Z ${[...BLOCKS, RAIL_R, RAIL_L].map(hole).join(' ')}')`;

const KEYS: Key[] = [
  { f: 0, cx: 640, cy: 330, z: 1.25 }, { f: 22, cx: 650, cy: 350, z: 1.21 }, { f: 64, cx: 720, cy: 450, z: 0.997 },
  { f: 78, cx: 720, cy: 450, z: 1.003 }, { f: 102, cx: 720, cy: 450, z: 0.995 }, { f: 400, cx: 720, cy: 450, z: 1.0 },
];

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const cam = camAt(f, KEYS);
  let caret = -1;
  WRITE.forEach((_, i) => { if (f >= cueFor(i) && f <= cueFor(i) + WIPE + 2) caret = i; });
  const layer = (clip: string, k: string) => <div key={k} style={{ position: 'absolute', inset: 0, clipPath: clip }}><GuideImg studio={ID} file="overview" /></div>;
  const t = (cue: number) => interpolate(f, [cue, cue + 10], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const patched = (
    <div style={{ position: 'relative', width: 1440, height: 900 }}>
      <div style={{ position: 'absolute', inset: 0, clipPath: REST }}><Shot file="overview" /></div>
      {BLOCKS.map((b, i) => {
        const cue = i < 17 ? cueFor(i) : 0;
        const p = i < 17 ? interpolate(f, [cue, cue + WIPE], [0, 1], { ...clamp, easing: REVEAL }) : 1;
        return p > 0 ? <div key={i} style={{ position: 'absolute', inset: 0, clipPath: inset(b, b.w * p) }}><Shot file="overview" /></div> : null;
      })}
      {[{ r: RAIL_R, cue: 54 }].map(({ r, cue }) => <div key="rr" style={{ position: 'absolute', inset: 0, clipPath: inset(r, r.w, r.h * t(cue)) }}><Shot file="overview" /></div>)}
      {ITEMS.map((it, i) => {
        const cue = WEEK_CUE(i);
        if (f < cue) return null;
        const p = interpolate(f, [cue, cue + 8], [0, 1], { ...clamp, easing: DROP });
        const appear = interpolate(f, [cue, cue + 3], [0, 1], clamp);
        const air = Math.max(0, 1 - p);
        return (
          <div key={i} style={{ position: 'absolute', left: 0, top: it.y, width: 68, height: it.h, overflow: 'hidden', transform: `translateY(${-44 * air}px)`, opacity: appear, boxShadow: air > 0.02 ? `0 ${10 * air}px ${20 * air}px rgba(217,255,0,${0.25 * air})` : 'none' }}>
            <div style={{ position: 'absolute', left: 0, top: -it.y }}><Shot file="overview" /></div>
          </div>
        );
      })}
      {/* rail hairlines */}
      {[{ r: RAIL_R, cue: 54, x: RAIL_R.x }].map(({ r, cue, x }) => {
        const lf = interpolate(f, [cue + 10, cue + 24], [1, 0], clamp);
        return f >= cue && lf > 0 ? <div key="hl" style={{ position: 'absolute', left: x, top: r.y, width: 2, height: r.h * t(cue), background: BRAND.lime, opacity: lf }} /> : null;
      })}
      {(() => { const lf = interpolate(f, [46 + 10, 46 + 24], [1, 0], clamp); return f >= 46 && lf > 0 ? <div style={{ position: 'absolute', left: 66, top: 56, width: 2, height: 844 * t(46), background: BRAND.lime, opacity: lf }} /> : null; })()}
      {/* accent wash analog under the title */}
      {(() => { const g = interpolate(f, [cueFor(0) + WIPE + 4, cueFor(0) + WIPE + 12], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) }); return <div style={{ position: 'absolute', left: 108, top: 120, width: 137 * g, height: 4, borderRadius: 2, background: BRAND.lime, boxShadow: `0 0 12px ${BRAND.lime}` }} />; })()}
      {caret >= 0 ? (() => {
        const b = WRITE[caret]; const cue = cueFor(caret);
        const cover = interpolate(f, [cue, cue + WIPE], [1, 0], { ...clamp, easing: REVEAL });
        const op = cover > 0 ? 1 : interpolate(f, [cue + WIPE, cue + WIPE + 2], [1, 0], clamp);
        const h = Math.min(26, b.h - 2);
        return <div style={{ position: 'absolute', left: b.x + b.w * (1 - cover), top: b.y + Math.min(b.h / 2, 64) - h / 2, width: 3, height: h, background: BRAND.lime, boxShadow: `0 0 10px ${BRAND.lime}`, opacity: op }} />;
      })() : null}
    </div>
  );
  return (
    <AbsoluteFill>
      <Stage file="overview" cam={cam} base={1.2} sx={960} sy={540} shot={patched} />
    </AbsoluteFill>
  );
};
