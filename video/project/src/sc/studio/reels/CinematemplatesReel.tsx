import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { OpenTitle, openSfx } from './cinematemplates/Open';
import { PageWaterfallWall, wallSfx } from './cinematemplates/Wall';
import { PillRows, PillSettle, pillSfx } from './cinematemplates/Pill';
import { CARD_A, CARD_B, ProductCardAssemble, resultSfx } from './cinematemplates/ResultCard';
import { MarkerClose, closeSfx } from './cinematemplates/Close';

// css rects on the 1440x900 page
const MY_TEMPLATES = { x: 1044, y: 290, w: 390, h: 50 };
const TOGGLE = { x: 1116, y: 68, w: 220, h: 54 };
const TABS = { x: 835, y: 241, w: 338, h: 79 };
const BANNER = { x: 308, y: 482, w: 432, h: 68 };

export const CINEMATEMPLATES_ITEMS: StudioItem[] = [
  { id: 'open', beats: 7, render: () => <OpenTitle />, sfx: openSfx() },
  { id: 's1', beats: 9, render: () => <PageWaterfallWall />, sfx: wallSfx() },
  { id: 's2', beats: 9, render: () => <PillSettle i={1} region={MY_TEMPLATES} />, sfx: pillSfx() },
  { id: 's3', beats: 9, render: () => <PillRows i={2} focus={{ x: 520, y: 360 }} k={1.6} rows={[{ x: 298, y: 252, w: 452, h: 61 }, { x: 298, y: 327, w: 452, h: 61 }, { x: 298, y: 402, w: 452, h: 61 }]} />, sfx: pillSfx(3) },
  { id: 's4', beats: 9, render: () => <PillSettle i={3} region={TOGGLE} />, sfx: pillSfx() },
  { id: 's5', beats: 9, render: () => <PillRows i={4} focus={{ x: 520, y: 430 }} k={1.5} rows={[{ x: 274, y: 212, w: 500, h: 50 }, { x: 284, y: 425, w: 479, h: 184 }, { x: 277, y: 652, w: 494, h: 42 }]} />, sfx: pillSfx(3) },
  { id: 's6', beats: 9, render: () => <PillSettle i={5} region={TABS} />, sfx: pillSfx() },
  { id: 's7', beats: 9, render: () => <PillRows i={6} focus={{ x: 755, y: 640 }} k={1.6} rows={[{ x: 356, y: 560, w: 792, h: 34 }, { x: 518, y: 603, w: 472, h: 50 }, { x: 370, y: 662, w: 124, h: 37 }]} />, sfx: pillSfx(3) },
  { id: 's8', beats: 9, render: () => <PillSettle i={7} region={BANNER} />, sfx: pillSfx() },
  { id: 'result-a', beats: 10, render: () => <ProductCardAssemble def={CARD_A} />, sfx: resultSfx() },
  { id: 'result-b', beats: 9, render: () => <ProductCardAssemble def={CARD_B} />, sfx: resultSfx() },
  { id: 'close', beats: 8, render: () => <MarkerClose />, sfx: closeSfx() },
];
export const CINEMATEMPLATES_BEATS = CINEMATEMPLATES_ITEMS.reduce((a, i) => a + i.beats, 0);
