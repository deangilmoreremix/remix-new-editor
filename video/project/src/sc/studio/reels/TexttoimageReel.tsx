// Text to Image reel. Open flying-words | process: integration-hub-map (fresh) + timeline-travel (reversed hanging-card form), 2 chapters per step |
// result scan-bracket-sweep (one per clip) | close brand-frame-snap.
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { studioById } from '../data';
import { Open, openSfx } from './texttoimage/Open';
import { Hub, hubSfx, type C3 } from './texttoimage/Hub';
import { Timeline, timelineSfx } from './texttoimage/Timeline';
import { Result, resultSfx } from './texttoimage/Result';
import { Close, closeSfx } from './texttoimage/Close';

const ST = studioById('texttoimage');
const LAST = ST.steps[ST.steps.length - 1].file;

// [front crop, 5 tile crops] and 3 timeline crops per step (x, y, w in 1440x900 CSS px)
const HUB: { front: C3; tiles: C3[] }[] = [
  { front: [242, 60, 470], tiles: [[262, 118, 260], [258, 418, 250], [762, 418, 250], [1005, 418, 250], [262, 335, 300]] },
  { front: [242, 224, 1024], tiles: [[262, 325, 300], [770, 325, 300], [262, 455, 300], [770, 455, 300], [262, 585, 300]] },
  { front: [250, 300, 528], tiles: [[262, 335, 300], [258, 418, 250], [762, 418, 250], [1005, 418, 250], [262, 118, 260]] },
];
const TL: C3[][] = [
  [[262, 335, 420], [258, 418, 500], [242, 60, 470]],
  [[262, 224, 480], [262, 455, 560], [770, 325, 480]],
  [[258, 330, 500], [762, 418, 480], [262, 118, 400]],
];

export const TEXTTOIMAGE_ITEMS: StudioItem[] = [
  { id: 'open', beats: 8, render: () => <Open />, sfx: openSfx() },
  ...[0, 1, 2].flatMap((i): StudioItem[] => [
    { id: `hub${i}`, beats: 11, render: () => <Hub i={i} front={HUB[i].front} tiles={HUB[i].tiles} />, sfx: hubSfx() },
    { id: `tl${i}`, beats: 11, render: () => <Timeline i={i} crops={TL[i]} />, sfx: timelineSfx() },
  ]),
  { id: 'res1', beats: 10, render: () => <Result clip={ST.results[0]} file={LAST} bgX={240} bgY={300} />, sfx: resultSfx() },
  { id: 'res2', beats: 10, render: () => <Result clip={ST.results[1]} file={LAST} bgX={0} bgY={300} />, sfx: resultSfx() },
  { id: 'close', beats: 8, render: () => <Close />, sfx: closeSfx() },
];
export const TEXTTOIMAGE_BEATS = TEXTTOIMAGE_ITEMS.reduce((a, b) => a + b.beats, 0);
