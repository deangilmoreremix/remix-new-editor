// Timeline Editor "full process" reel, 103 beats (~50.7 s). Recipes:
//  open    typewriter-moves (form A terminal-typewriter)           step 1 Open the studio
//  fresh   assemble-then-type-flyin                                 steps 2, 4, 6, 8 (crops of the real frame fly in, then the label types in 3D)
//  reused  fui-hud-moves (multi-panel line-unfold / reticle re-lock / popup line-unfold)   steps 3, 5, 7
//  result  spotlight-sweep-moves form B (slide-spotlight-pan) with both 5 s clips and the export screenshot
//  close   logo-shrink-wordmark-lockup
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './timeline/Open';
import { Assemble } from './timeline/Assemble';
import { PanelsUnfold, ReticleRelock, PopupUnfold } from './timeline/Fui';
import { Spot } from './timeline/Result';
import { Close } from './timeline/Close';
import { F } from './timeline/common';

const asm = (n: number): StudioItem => ({
  id: `tl-s${n}`, beats: 11, render: () => <Assemble n={n} file={F(n - 1)} variant={n % 4 === 0 ? 'B' : 'A'} />,
  sfx: [{ at: 6, src: 'swoosh-quick', vol: 0.28 }, { at: 56, src: 'keyboard', vol: 0.22, dur: 45 }, { at: 116, src: 'sparkle-touch', vol: 0.22 }],
});

export const TIMELINE_ITEMS: StudioItem[] = [
  { id: 'tl-open', beats: 8, render: () => <Open />, sfx: [{ at: 10, src: 'keyboard', vol: 0.3, dur: 30 }, { at: 56, src: 'impact-cine-big', vol: 0.3 }] },
  asm(2),
  { id: 'tl-s3', beats: 9, render: () => <PanelsUnfold n={3} file={F(2)} />, sfx: [{ at: 6, src: 'sweep-fast', vol: 0.3 }, { at: 26, src: 'sweep-short', vol: 0.25 }, { at: 50, src: 'sparkle-touch', vol: 0.25 }] },
  asm(4),
  { id: 'tl-s5', beats: 9, render: () => <ReticleRelock n={5} file={F(4)} t1={{ x: 498, y: 572, w: 299, h: 94 }} t2={{ x: 1156, y: 78, w: 284, h: 800 }} />, sfx: [{ at: 14, src: 'sweep-short', vol: 0.3 }, { at: 46, src: 'click-camera', vol: 0.45 }, { at: 94, src: 'click-camera', vol: 0.45 }] },
  asm(6),
  { id: 'tl-s7', beats: 9, render: () => <PopupUnfold n={7} file={F(6)} rect={[822, 583, 404, 317]} k={1.7} />, sfx: [{ at: 14, src: 'sweep-fast', vol: 0.4 }, { at: 28, src: 'hit-weak', vol: 0.3 }] },
  asm(8),
  { id: 'tl-res', beats: 14, render: () => <Spot />, sfx: [{ at: 2, src: 'transition-soft', vol: 0.35 }, { at: 60, src: 'sweep-short', vol: 0.25 }, { at: 134, src: 'sparkle', vol: 0.3 }] },
  { id: 'tl-close', beats: 10, render: () => <Close />, sfx: [{ at: 36, src: 'impact-cine-big', vol: 0.4 }, { at: 96, src: 'sparkle', vol: 0.3 }] },
];
export const TIMELINE_BEATS = TIMELINE_ITEMS.reduce((a, i) => a + i.beats, 0);
