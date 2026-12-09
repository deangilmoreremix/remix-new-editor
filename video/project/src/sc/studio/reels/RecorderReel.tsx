// Recorder reel. Recipes: vertical-word-roll-blur-cycle (open), icon-performance-moves (fresh; steps 1,2,4,5,6,7: bounce on 2/4/6, pop-burst on 1/5/7), mosaic-reframe (step 3, sliced-screenshot form),
// speed-ramp-freeze (result, freeze-annotate on the Export screenshot, no result clips), ui-strip-away-outro (close). Steps in order: 1 Open the studio, 2 Record, 3 Scenes, 4 Teleprompter,
// 5 Captions, 6 Camera effects, 7 Export, then Result, then close.
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './recorder/Open';
import { Bounce, Burst } from './recorder/Perform';
import { Mosaic } from './recorder/Mosaic';
import { Freeze } from './recorder/Freeze';
import { Close } from './recorder/Close';

const bounceSfx = [{ at: 12, src: 'hit-weak', vol: 0.4 }, { at: 30, src: 'hit-weak', vol: 0.4 }, { at: 50, src: 'hit-weak', vol: 0.45 }, { at: 72, src: 'hit-weak', vol: 0.5 }, { at: 98, src: 'sparkle-touch', vol: 0.4 }];
const burstSfx = [{ at: 27, src: 'impact-cine-big', vol: 0.35 }, { at: 40, src: 'sparkle', vol: 0.35 }];

export const RECORDER_ITEMS: StudioItem[] = [
  { id: 'r-open', beats: 10, render: () => <Open />, sfx: [{ at: 24, src: 'click-camera', vol: 0.3 }, { at: 54, src: 'click-camera', vol: 0.3 }, { at: 84, src: 'click-camera', vol: 0.3 }] },
  { id: 'r-s1', beats: 8, render: () => <Burst n={1} rect={{ x: 68, y: 55, w: 372, h: 180 }} k={1.45} />, sfx: burstSfx },
  { id: 'r-s2', beats: 10, render: () => <Bounce n={2} rect={{ x: 78, y: 186, w: 671, h: 246 }} k={0.95} pop={{ rect: { x: 76, y: 118, w: 214, h: 56 }, k: 1.7 }} />, sfx: bounceSfx },
  { id: 'r-s3', beats: 10, render: () => <Mosaic n={3} />, sfx: [{ at: 14, src: 'sweep-short', vol: 0.4 }, { at: 84, src: 'sweep-fast', vol: 0.35 }] },
  { id: 'r-s4', beats: 10, render: () => <Bounce n={4} rect={{ x: 385, y: 299, w: 321, h: 266 }} k={1.5} pop={{ rect: { x: 560, y: 240, w: 185, h: 56 }, k: 1.7 }} />, sfx: bounceSfx },
  { id: 'r-s5', beats: 8, render: () => <Burst n={5} rect={{ x: 291, y: 193, w: 530, h: 531 }} k={1.0} />, sfx: burstSfx },
  { id: 'r-s6', beats: 10, render: () => <Bounce n={6} rect={{ x: 385, y: 292, w: 288, h: 129 }} k={1.7} pop={{ rect: { x: 560, y: 240, w: 185, h: 56 }, k: 1.7 }} />, sfx: bounceSfx },
  { id: 'r-s7', beats: 8, render: () => <Burst n={7} rect={{ x: 68, y: 100, w: 372, h: 135 }} k={1.45} />, sfx: burstSfx },
  { id: 'r-result', beats: 14, render: () => <Freeze />, sfx: [{ at: 4, src: 'swoosh-quick', vol: 0.4 }, { at: 45, src: 'click-camera', vol: 0.4 }, { at: 100, src: 'air-woosh-quick', vol: 0.4 }] },
  { id: 'r-close', beats: 10, render: () => <Close />, sfx: [{ at: 34, src: 'click-camera', vol: 0.4 }, { at: 40, src: 'sweep-short', vol: 0.35 }, { at: 96, src: 'sparkle', vol: 0.4 }] },
];
export const RECORDER_BEATS = RECORDER_ITEMS.reduce((a, i) => a + i.beats, 0);
