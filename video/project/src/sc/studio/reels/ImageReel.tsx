// Image Studio reel. Recipes: brand-ink-open (open), runway-ground-skim (steps 1-2), card-stack (3-4), page-turn-transitions (5-7),
// card-flip-reveal (result), white-flash-logo-simplify-cut (close). 7 steps in order, then Result, then close.
import React from 'react';
import { beatF } from '../../beat';
import { StudioItem } from '../StudioFilm';
import { stepFile } from './image/common';
import { Open } from './image/Open';
import { Runway } from './image/Runway';
import { Stack } from './image/Stack';
import { Cube, Barn } from './image/Turn';
import { Flip } from './image/Flip';
import { Close } from './image/Close';
import { studioById } from '../data';

const RESULTS = studioById('image').results;

export const IMAGE_ITEMS: StudioItem[] = [
  { id: 'open', beats: 7, render: () => <Open />, sfx: [{ at: 12, src: 'transition-soft', vol: 0.5 }, { at: 97, src: 'sweep-fast', vol: 0.4 }] },
  { id: 's1', beats: 10, render: () => <Runway file={stepFile(1)} n={1} />, sfx: [{ at: 6, src: 'air-woosh-quick', vol: 0.5 }, { at: 24, src: 'hit-weak', vol: 0.5 }, { at: 94, src: 'sparkle', vol: 0.35 }] },
  { id: 's2', beats: 9, render: () => <Runway file={stepFile(2)} n={2} reverse seed={7} />, sfx: [{ at: 6, src: 'swoosh-quick', vol: 0.45 }, { at: 94, src: 'sparkle-touch', vol: 0.35 }] },
  { id: 's3', beats: 11, render: () => <Stack file={stepFile(3)} n={3} order={[6, 2, 4, 0, 1, 5, 3, 7]} />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.4 }, { at: 70, src: 'transition-snap', vol: 0.5 }, { at: 140, src: 'sparkle-touch', vol: 0.35 }] },
  { id: 's4', beats: 11, render: () => <Stack file={stepFile(4)} n={4} order={[0, 4, 5, 1, 2, 3, 6, 7]} />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.4 }, { at: 70, src: 'transition-snap', vol: 0.5 }, { at: 140, src: 'sparkle-touch', vol: 0.35 }] },
  { id: 's5', beats: 8, render: () => <Cube from={stepFile(4)} to={stepFile(5)} n={5} />, sfx: [{ at: 30, src: 'transition-snap', vol: 0.55 }] },
  { id: 's6', beats: 8, render: () => <Barn from={stepFile(5)} to={stepFile(6)} n={6} />, sfx: [{ at: 30, src: 'hit-weak', vol: 0.5 }] },
  { id: 's7', beats: 8, render: () => <Cube from={stepFile(6)} to={stepFile(7)} n={7} />, sfx: [{ at: 30, src: 'transition-snap', vol: 0.55 }] },
  { id: 'result', beats: 13, render: () => <Flip clips={RESULTS} />, sfx: [{ at: 36, src: 'click-camera', vol: 0.5 }, { at: 46, src: 'click-camera', vol: 0.5 }] },
  { id: 'close', beats: 8, render: () => <Close />, sfx: [{ at: 37, src: 'impact-cine-big', vol: 0.6 }, { at: 52, src: 'sparkle', vol: 0.35 }] },
];
export const IMAGE_BEATS = IMAGE_ITEMS.reduce((a, i) => a + i.beats, 0);
void beatF;
