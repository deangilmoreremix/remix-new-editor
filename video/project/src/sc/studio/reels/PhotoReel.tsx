// Photo Studio "full process" reel. Recipes: pill-slot-cycle (open = step 1) / paper-craft-moves (fresh protagonist: A tape-slap steps 2 and 6, B popup-book steps 3) /
// light-play-moves D halation-bloom (variant not used before: crop glow, steps 4-5) / hatch-depth (result, step 7) / white-flash-logo-simplify-cut (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { studioById } from '../data';
import { Open } from './photo/Open';
import { TapeSlap } from './photo/Tape';
import { Popup } from './photo/Popup';
import { Bloom } from './photo/Bloom';
import { Hatch } from './photo/Hatch';
import { Close } from './photo/Close';

const RESULTS = studioById('photo').results;
const slap = [{ at: 52, src: 'swoosh-quick', vol: 0.3 }, { at: 58, src: 'hit-weak', vol: 0.4 }, { at: 82, src: 'hit-weak', vol: 0.5 }];

export const PHOTO_ITEMS: StudioItem[] = [
  { id: 'open', beats: 12, render: () => <Open />, sfx: [{ at: 14, src: 'transition-soft', vol: 0.4 }, { at: 35, src: 'transition-soft', vol: 0.25 }, { at: 98, src: 'sparkle', vol: 0.4 }] },
  { id: 's2', beats: 11, render: () => <TapeSlap n={2} R={{ x: 330, y: 190, w: 1340, h: 800 }} k={0.8} bgFile="product-image" dy={50} />, sfx: slap },
  { id: 's3', beats: 12, render: () => <Popup n={3} />, sfx: [{ at: 14, src: 'sweep-short', vol: 0.3 }, { at: 42, src: 'hit-weak', vol: 0.3 }, { at: 63, src: 'hit-weak', vol: 0.35 }] },
  { id: 's4', beats: 12, render: () => <Bloom n={4} R={{ x: 520, y: 415, w: 1060, h: 150 }} k={1.6} />, sfx: [{ at: 8, src: 'air-woosh-quick', vol: 0.4 }, { at: 15, src: 'impact-cine-big', vol: 0.45 }] },
  { id: 's5', beats: 10, render: () => <Bloom n={5} R={{ x: 520, y: 580, w: 250, h: 120 }} k={2.7} dy={30} />, sfx: [{ at: 8, src: 'air-woosh-quick', vol: 0.4 }, { at: 15, src: 'hit-weak', vol: 0.5 }] },
  { id: 's6', beats: 11, render: () => <TapeSlap n={6} R={{ x: 520, y: 922, w: 1060, h: 228 }} k={1.25} tw={380} dy={20} />, sfx: slap },
  { id: 'result', beats: 16, render: () => <Hatch n={7} clips={RESULTS} />, sfx: [{ at: 20, src: 'sweep-short', vol: 0.3 }, { at: 66, src: 'sparkle', vol: 0.45 }, { at: 84, src: 'click-camera', vol: 0.4 }] },
  { id: 'close', beats: 10, render: () => <Close />, sfx: [{ at: 14, src: 'riser-cine', vol: 0.4 }, { at: 37, src: 'impact-cine-big', vol: 0.55 }, { at: 62, src: 'sparkle-touch', vol: 0.3 }] },
];
export const PHOTO_BEATS = PHOTO_ITEMS.reduce((a, i) => a + i.beats, 0);
