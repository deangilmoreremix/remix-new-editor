// Edit Studio reel. Recipes: magician-card-flourish (open) / before-after-slider-scrub (steps 1-3) / mosaic-reframe (steps 4-5) / smear-multiples (steps 6-7) /
// cloner-depth-echo (result) / edit-hook-moves (close). 7 steps in order, then Result, then close.
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './edit/Open';
import { Slider } from './edit/Slider';
import { Mosaic } from './edit/Mosaic';
import { Smear } from './edit/Smear';
import { Result } from './edit/Result';
import { Close } from './edit/Close';

export const EDIT_ITEMS: StudioItem[] = [
  { id: 'e-open', beats: 8, render: () => <Open />, sfx: [{ at: 0, src: 'sparkle-touch', vol: 0.4 }, { at: 9, src: 'riser-cine', vol: 0.35, dur: 50 }, { at: 59, src: 'impact-cine-big', vol: 0.5 }, { at: 67, src: 'sparkle', vol: 0.3 }] },
  { id: 'e-s1', beats: 10, render: () => <Slider n={1} end={40} />, sfx: [{ at: 14, src: 'air-woosh-quick', vol: 0.5 }, { at: 36, src: 'hit-weak', vol: 0.35 }] },
  { id: 'e-s2', beats: 10, render: () => <Slider n={2} end={58} />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.5 }, { at: 36, src: 'hit-weak', vol: 0.35 }] },
  { id: 'e-s3', beats: 10, render: () => <Slider n={3} end={40} />, sfx: [{ at: 14, src: 'air-woosh-quick', vol: 0.5 }, { at: 36, src: 'hit-weak', vol: 0.35 }] },
  { id: 'e-s4', beats: 10, render: () => <Mosaic n={4} hi={5} />, sfx: [{ at: 14, src: 'sweep-short', vol: 0.4 }, { at: 84, src: 'sweep-fast', vol: 0.35 }] },
  { id: 'e-s5', beats: 10, render: () => <Mosaic n={5} hi={6} rev />, sfx: [{ at: 14, src: 'sweep-short', vol: 0.4 }, { at: 84, src: 'sweep-fast', vol: 0.35 }] },
  { id: 'e-s6', beats: 9, render: () => <Smear n={6} card={{ x: 754, y: 293, w: 331, h: 257 }} dir={1} />, sfx: [{ at: 12, src: 'swoosh-quick', vol: 0.4 }, { at: 49, src: 'air-woosh-quick', vol: 0.55 }, { at: 61, src: 'hit-weak', vol: 0.5 }] },
  { id: 'e-s7', beats: 9, render: () => <Smear n={7} card={{ x: 423, y: 356, w: 331, h: 257 }} dir={-1} />, sfx: [{ at: 12, src: 'swoosh-quick', vol: 0.4 }, { at: 49, src: 'air-woosh-quick', vol: 0.55 }, { at: 61, src: 'hit-weak', vol: 0.5 }] },
  { id: 'e-result', beats: 13, render: () => <Result />, sfx: [{ at: 20, src: 'click-camera', vol: 0.3 }, { at: 24, src: 'click-camera', vol: 0.3 }, { at: 72, src: 'swoosh-quick', vol: 0.45 }, { at: 80, src: 'impact-cine-big', vol: 0.4 }] },
  { id: 'e-close', beats: 10, render: () => <Close />, sfx: [{ at: 30, src: 'sparkle', vol: 0.4 }, { at: 74, src: 'transition-snap', vol: 0.5 }, { at: 86, src: 'transition-snap', vol: 0.4 }] },
];
export const EDIT_BEATS = EDIT_ITEMS.reduce((a, i) => a + i.beats, 0);
