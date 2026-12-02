// Character Studio reel. Recipes: icon-field-colorize (open), avatar-bracket-carousel (steps 1-3), avatar-grid-radial-build-colorize (4-5),
// floating-glossy-label-pills (6-7), beat-cut-moves (result, both clips), brand-frame-snap (close).
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { studioById } from '../data';
import { Open } from './character/Open';
import { Carousel } from './character/Carousel';
import { Grid } from './character/Grid';
import { Pills } from './character/Pills';
import { Beat } from './character/Beat';
import { Close } from './character/Close';

const RESULTS = studioById('character').results;
const swSfx = [{ at: 36, src: 'sparkle-touch', vol: 0.3 }, { at: 70, src: 'sparkle-touch', vol: 0.3 }, { at: 104, src: 'sparkle-touch', vol: 0.3 }];

export const CHARACTER_ITEMS: StudioItem[] = [
  { id: 'open', beats: 9, render: () => <Open />, sfx: [{ at: 62, src: 'sweep-fast', vol: 0.4 }, { at: 84, src: 'sparkle', vol: 0.35 }] },
  { id: 's1', beats: 10, render: () => <Carousel n={1} order={[0, 1, 2, 3]} />, sfx: swSfx },
  { id: 's2', beats: 10, render: () => <Carousel n={2} order={[4, 2, 0, 1]} />, sfx: swSfx },
  { id: 's3', beats: 10, render: () => <Carousel n={3} order={[3, 4, 1, 0]} />, sfx: swSfx },
  { id: 's4', beats: 11, render: () => <Grid n={4} rect={{ x: 95, y: 455, w: 1205, h: 290 }} k={1334 / 1205} />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.35 }, { at: 70, src: 'sparkle', vol: 0.3 }] },
  { id: 's5', beats: 11, render: () => <Grid n={5} rect={{ x: 100, y: 330, w: 1334, h: 320 }} k={1} />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.35 }, { at: 70, src: 'sparkle', vol: 0.3 }] },
  { id: 's6', beats: 8, render: () => <Pills steps={[3, 4, 5, 6]} />, sfx: [{ at: 24, src: 'sweep-short', vol: 0.35 }, { at: 82, src: 'click-camera', vol: 0.3 }] },
  { id: 's7', beats: 8, render: () => <Pills steps={[4, 5, 6, 7]} />, sfx: [{ at: 24, src: 'sweep-short', vol: 0.35 }, { at: 82, src: 'click-camera', vol: 0.3 }] },
  { id: 'result-a', beats: 9, render: () => <Beat clip={RESULTS[0]} flashes={[30, 52, 70]} />, sfx: [{ at: 30, src: 'click-camera', vol: 0.5 }, { at: 52, src: 'click-camera', vol: 0.5 }, { at: 70, src: 'click-camera', vol: 0.5 }] },
  { id: 'result-b', beats: 9, render: () => <Beat clip={RESULTS[1]} flashes={[24, 46, 66]} mirror />, sfx: [{ at: 24, src: 'click-camera', vol: 0.5 }, { at: 46, src: 'click-camera', vol: 0.5 }, { at: 66, src: 'click-camera', vol: 0.5 }] },
  { id: 'close', beats: 8, render: () => <Close />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.35 }, { at: 80, src: 'transition-snap', vol: 0.6 }] },
];
export const CHARACTER_BEATS = CHARACTER_ITEMS.reduce((a, i) => a + i.beats, 0);
