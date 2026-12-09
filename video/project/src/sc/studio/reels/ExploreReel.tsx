// Explore reel. Open aurora-bloom-bg-flip | per step: transition-travel (fresh; A shared-element morph for steps 1,3, C letterform zoom for steps 2,4)
// then chip-grid-single-select-blackout (real-tile variant) | result card-flip-reveal on the final screenshot | close grain-dissolve.
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { Open, openSfx } from './explore/Open';
import { Morph, Letterform, morphSfx, zoomSfx } from './explore/Travel';
import { Chips, chipSfx, type Tile } from './explore/Chips';
import { Flip, flipSfx } from './explore/Flip';
import { Close, closeSfx } from './explore/Close';
import { ST } from './explore/common';

const F = (i: number) => ST.steps[i].file;
const CARDS = { tt: [100, 272, 318, 207], ig: [431, 272, 318, 207], yt: [761, 272, 318, 207], rx: [1091, 272, 318, 207], sf: [100, 492.5, 318, 207], sh: [431, 492.5, 318, 207], pp: [761, 492.5, 318, 207], bn: [1091, 492.5, 318, 207] } as const;
const t4 = (a: readonly number[]) => a as unknown as Tile;
const CATS: Tile[] = [[100, 509, 318, 161], [431, 509, 318, 161], [761, 509, 318, 161], [1091, 509, 318, 161], [100, 683, 318, 161]];
const CAPS: Tile[] = [[100, 397, 318, 83], [431, 397, 318, 83], [1091, 397, 318, 83], [100, 615, 318, 83], [1091, 615, 318, 83]];
const PROMPTS: Tile[] = [[100, 509, 428, 138], [540, 509, 428, 138], [980, 509, 428, 138], [100, 660, 428, 138], [540, 660, 428, 138]];

export const EXPLORE_ITEMS: StudioItem[] = [
  { id: 'open', beats: 11, render: () => <Open />, sfx: openSfx() },
  { id: 's1-morph', beats: 8, render: () => <Morph i={0} file={F(0)} slot={[761, 272, 318, 207]} oy={60} />, sfx: morphSfx() },
  { id: 's1-chips', beats: 10, render: () => <Chips i={0} file={F(0)} tiles={[CARDS.tt, CARDS.ig, CARDS.rx, CARDS.sh, CARDS.bn].map(t4)} sel={1} s={1.5} formula={[96, 100, 545, 95]} fs={1.5} />, sfx: chipSfx() },
  { id: 's2-zoom', beats: 8, render: () => <Letterform i={1} file={F(1)} x0={80} y0={300} />, sfx: zoomSfx() },
  { id: 's2-chips', beats: 10, render: () => <Chips i={1} file={F(1)} tiles={CATS} sel={2} s={1.5} formula={[86, 452, 1346, 54]} fs={1.3} />, sfx: chipSfx() },
  { id: 's3-morph', beats: 8, render: () => <Morph i={2} file={F(2)} slot={[761, 492.5, 318, 207]} oy={60} />, sfx: morphSfx() },
  { id: 's3-chips', beats: 10, render: () => <Chips i={2} file={F(2)} tiles={CAPS} sel={0} s={1.5} formula={[86, 216, 1346, 52]} fs={1.3} />, sfx: chipSfx() },
  { id: 's4-zoom', beats: 8, render: () => <Letterform i={3} file={F(3)} x0={80} y0={180} />, sfx: zoomSfx() },
  { id: 's4-chips', beats: 10, render: () => <Chips i={3} file={F(3)} tiles={PROMPTS} sel={3} s={1.3} formula={[86, 452, 1346, 52]} fs={1.3} />, sfx: chipSfx() },
  { id: 'result', beats: 12, render: () => <Flip />, sfx: flipSfx() },
  { id: 'close', beats: 8, render: () => <Close />, sfx: closeSfx() },
];
export const EXPLORE_BEATS = EXPLORE_ITEMS.reduce((a, b) => a + b.beats, 0);
